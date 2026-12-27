-- dumpster's database. Every row belongs to one person, and the database itself lets nobody else at it:
-- row level security, checked again after worker/api.ts has already checked. tests/db.test.mjs tries to
-- break in. (../old holds the database of the first version of the app; it has nothing to do with this one.)

-- ---- the tables

create table public.profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  avatar text check (avatar ~ ('^users/' || user_id || '/avatar/[A-Za-z0-9._-]{1,200}$')),
  theme text check (
    theme in ('in the light', 'daylight', 'prints', 'daylight prints', 'spotlight', 'lights on', 'wax', 'landfill')
  )
);

create table public.folders (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  name text not null check (char_length(name) between 1 and 32),
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

/** At most five, each in this dump's own place. */
create function public.are_photos(photos jsonb, owner uuid, dump text) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(photos) = 'array'
    and jsonb_array_length(photos) <= 5
    and not exists (
      select from jsonb_array_elements(photos) as photo
      where not coalesce(
        photo->>'path' ~ ('^users/' || owner || '/dumps/' || dump || '/[A-Za-z0-9._-]{1,200}$')
          and photo->>'type' in ('image/jpeg', 'image/png', 'image/webp')
          and jsonb_typeof(photo->'size') = 'number'
          and (select count(*) from jsonb_object_keys(photo)) = 3,
        false
      )
    )
$$;

create table public.dumps (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  body text not null check (char_length(body) between 1 and 100000),
  /** The day it belongs to, which is up to whoever wrote it. */
  day date not null,
  fav boolean not null default false,
  folder_id text,
  photos jsonb not null default '[]',
  /** When it was written, which can be long before it got here. */
  created_at timestamptz not null default now(),
  arrived_at timestamptz not null default now(),
  changed_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  foreign key (user_id, folder_id) references public.folders on delete set null (folder_id),
  check (public.are_photos(photos, user_id, id))
);
create index on public.dumps (user_id, changed_at);
create index on public.dumps (user_id, folder_id);

/** Dumps that were deleted, so other devices hear about it, and a late copy doesn't bring one back. */
create table public.gone (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null,
  gone_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

/** Every photo and face in Cloudflare's R2. `new` until a dump or a profile uses it, `free` once none does. */
create table public.files (
  path text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  size integer not null check (size between 1 and 8388608),
  state text not null default 'new' check (state in ('new', 'used', 'free')),
  created_at timestamptz not null default now(),
  check (path ~ ('^users/' || user_id || '/(dumps/[A-Za-z0-9_-]{1,64}|avatar)/[A-Za-z0-9._-]{1,200}$'))
);
create index on public.files (user_id);

-- ---- who may do what: your own rows, and nothing without signing in

alter table public.profiles enable row level security;
alter table public.folders enable row level security;
alter table public.dumps enable row level security;
alter table public.gone enable row level security;
alter table public.files enable row level security;

create policy "only your own" on public.profiles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "only your own" on public.folders for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "only your own" on public.dumps for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "only your own" on public.gone for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "only your own" on public.files for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.profiles, public.folders, public.dumps, public.gone, public.files from anon, authenticated;
grant select, insert, update, delete on public.profiles, public.folders, public.dumps, public.gone, public.files
  to authenticated;

-- ---- what happens by itself

/** Notes the change, stops floods, and keeps track of which photos are in use. */
create function public.on_dump() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  before_paths text[] := '{}';
  after_paths text[] := '{}';
  known integer;
begin
  if tg_op <> 'INSERT' then
    select coalesce(array_agg(photo->>'path'), '{}') into before_paths from jsonb_array_elements(old.photos) as photo;
  end if;
  if tg_op <> 'DELETE' then
    select coalesce(array_agg(photo->>'path'), '{}') into after_paths from jsonb_array_elements(new.photos) as photo;
    new.changed_at := clock_timestamp();
  end if;

  if tg_op = 'INSERT' and auth.uid() is not null and (
    select count(*) from public.dumps where user_id = new.user_id and arrived_at > now() - interval '1 day'
  ) >= 200 then
    raise exception 'too-many' using errcode = 'P0001';
  end if;

  update public.files set state = 'free'
    where user_id = coalesce(new.user_id, old.user_id) and path = any (before_paths) and not path = any (after_paths);
  if after_paths <> before_paths then
    update public.files set state = 'used' where user_id = new.user_id and path = any (after_paths) and state <> 'free';
    get diagnostics known = row_count;
    -- one of them never got here, or was cleared away while the dump waited on a phone: send it again
    if known < cardinality(after_paths) then
      raise exception 'photos-missing' using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end
$$;
create trigger on_dump before insert or update or delete on public.dumps
  for each row execute function public.on_dump();

create function public.on_profile() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.avatar is distinct from new.avatar then
    update public.files set state = 'free' where user_id = new.user_id and path = old.avatar;
  end if;
  if new.avatar is not null then
    update public.files set state = 'used' where user_id = new.user_id and path = new.avatar and state <> 'free';
    if not found then
      raise exception 'photos-missing' using errcode = 'P0001';
    end if;
  end if;
  return new;
end
$$;
create trigger on_profile before insert or update on public.profiles
  for each row execute function public.on_profile();

-- ---- what the server asks for

/** Does one thing. Every one of them can safely be asked twice: phones lose answers. */
create function public.save(op jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  me uuid := auth.uid();
  target text := op->>'id';
begin
  if me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;

  case op->>'do'
  when 'add' then
    if exists (select from public.gone where user_id = me and id = target) then
      return;
    end if;
    -- already here: only the answer got lost
    if exists (select from public.dumps where user_id = me and id = target) then
      return;
    end if;
    insert into public.dumps (id, body, day, fav, folder_id, photos, created_at)
    values (
      target,
      op->>'body',
      (op->>'date')::date,
      (op->>'fav')::boolean,
      (select id from public.folders where user_id = me and id = op->>'folderId'),
      op->'photos',
      least(now(), to_timestamp((op->>'createdAt')::double precision / 1000))
    )
    on conflict do nothing;

  when 'edit' then
    update public.dumps set
      body = coalesce(op->>'body', body),
      day = coalesce((op->>'date')::date, day),
      fav = coalesce((op->>'fav')::boolean, fav),
      folder_id = case
        when op ? 'folderId' then (select id from public.folders where user_id = me and id = op->>'folderId')
        else folder_id
      end
    where user_id = me and id = target;

  when 'addPhotos' then
    update public.dumps set photos = coalesce((
        select jsonb_agg(photo order by place) from jsonb_array_elements(photos) with ordinality as had (photo, place)
        where not op->'photos' @> jsonb_build_array(jsonb_build_object('path', photo->'path'))
      ), '[]') || (op->'photos')
    where user_id = me and id = target;

  when 'dropPhoto' then
    update public.dumps set photos = coalesce((
        select jsonb_agg(photo order by place) from jsonb_array_elements(photos) with ordinality as had (photo, place)
        where photo->>'path' <> op->>'path'
      ), '[]')
    where user_id = me and id = target;

  when 'delete' then
    insert into public.gone (id) select jsonb_array_elements_text(op->'ids')
      on conflict (user_id, id) do nothing;
    delete from public.dumps where user_id = me and id in (select jsonb_array_elements_text(op->'ids'));

  when 'addFolder' then
    insert into public.folders (id, name) values (target, op->>'name') on conflict do nothing;

  when 'dropFolder' then
    delete from public.folders where user_id = me and id = target;

  when 'theme' then
    insert into public.profiles (name, theme) values (op->>'name', op->>'theme')
      on conflict (user_id) do update set theme = excluded.theme;

  when 'profile' then
    insert into public.profiles (name, avatar) values (op->>'name', op->>'avatar')
      on conflict (user_id) do update set name = excluded.name, avatar = excluded.avatar;

  else
    raise exception 'no such thing' using errcode = '22023';
  end case;
end
$$;

/**
 * Everything that is new since `since`, or everything there is. It looks ten seconds further back than asked:
 * something saved at the same moment may not have been visible the last time. `total` is how many dumps there
 * are, so a device that somehow missed one notices and asks for everything.
 */
create function public.news(since timestamptz default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'now', now(),
    'total', (select count(*) from public.dumps where user_id = (select auth.uid())),
    'profile', (
      select jsonb_build_object('displayName', name, 'avatarPath', avatar, 'theme', theme)
      from public.profiles where user_id = (select auth.uid())
    ),
    'folders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'createdAt', floor(extract(epoch from created_at) * 1000)
      )) from public.folders where user_id = (select auth.uid())
    ), '[]'),
    'dumps', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'body', body, 'date', day, 'createdAt', floor(extract(epoch from created_at) * 1000),
        'fav', fav, 'folderId', folder_id, 'photos', photos
      )) from public.dumps
      where user_id = (select auth.uid()) and (since is null or changed_at > since - interval '10 seconds')
    ), '[]'),
    'gone', coalesce((
      select jsonb_agg(id) from public.gone
      where user_id = (select auth.uid()) and gone_at > since - interval '10 seconds'
    ), '[]')
  )
$$;

/**
 * What a phone asks for each time: does `op` if there is one, and tells what is new. `free` is for our server
 * only: photos nothing uses, because they were thrown away or their dump never came. It deletes them from R2
 * and then calls freed().
 */
create function public.sync(op jsonb default null, since timestamptz default null) returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if op is not null then
    perform public.save(op);
  end if;
  -- marked before they are deleted, so a dump arriving right now is asked to send its photos again
  update public.files set state = 'free'
    where user_id = auth.uid() and state = 'new' and created_at < now() - interval '2 days';
  return public.news(since) || jsonb_build_object('free', coalesce((
    select jsonb_agg(path) from public.files where user_id = auth.uid() and state = 'free'
  ), '[]'));
end
$$;

/** Asks for room for one photo, before it is stored. */
create function public.claim(path text, size integer) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  known text := (select f.state from public.files as f where f.path = claim.path and f.user_id = auth.uid());
begin
  if known = 'free' then
    raise exception 'busy' using errcode = 'P0001'; -- on its way out: a moment later the place is empty again
  end if;
  if known is not null then
    return;
  end if;
  if (select coalesce(sum(f.size), 0) from public.files as f where f.user_id = auth.uid()) + claim.size > 209715200 then
    raise exception 'storage-full' using errcode = 'P0001';
  end if;
  if (
    select count(*) from public.files as f where f.user_id = auth.uid() and f.created_at > now() - interval '1 day'
  ) >= 100 then
    raise exception 'too-many' using errcode = 'P0001';
  end if;
  insert into public.files (path, size) values (claim.path, claim.size);
end
$$;

/** These are really gone from R2 now. */
create function public.freed(paths text[]) returns void
language sql security invoker set search_path = '' as $$
  delete from public.files where user_id = auth.uid() and path = any (paths) and state <> 'used'
$$;

revoke execute on function
  public.are_photos(jsonb, uuid, text), public.on_dump(), public.on_profile(),
  public.save(jsonb), public.news(timestamptz), public.sync(jsonb, timestamptz), public.claim(text, integer),
  public.freed(text[])
  from public, anon, authenticated;
grant execute on function
  public.are_photos(jsonb, uuid, text), public.save(jsonb), public.news(timestamptz),
  public.sync(jsonb, timestamptz), public.claim(text, integer), public.freed(text[])
  to authenticated;
