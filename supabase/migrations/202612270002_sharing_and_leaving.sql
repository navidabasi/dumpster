-- Sharing, and deleting an account. The rule of the first migration still stands: through a table, everybody only
-- gets at their own rows. What others may see comes out of the few functions in here that are `security definer`,
-- which look past that rule. Each checks who is asking and hands over chosen columns, never a whole row.
-- tests/db.test.mjs tries to break in here too.

-- ---- the tables

/**
 * One dump, for whoever has the link. The code is as good as a password: 160 random bits, made by our server. It is
 * kept as it is, because the owner can copy it again later, and whoever could read this could read the dump itself.
 */
create table public.links (
  user_id uuid not null,
  dump_id text not null,
  code text not null unique check (code ~ '^[A-Za-z0-9_-]{27}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, dump_id),
  foreign key (user_id, dump_id) references public.dumps on delete cascade
);

/** Who else is in a folder. Whoever made it is not in here. */
create table public.members (
  owner uuid not null,
  folder_id text not null,
  user_id uuid not null references auth.users on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (owner, folder_id, user_id),
  foreign key (owner, folder_id) references public.folders on delete cascade,
  check (owner <> user_id)
);
create index on public.members (user_id);

/** Lets one person into a folder, once, within a day. Only a fingerprint of the code is kept. */
create table public.invites (
  hash text primary key check (hash ~ '^[0-9a-f]{64}$'),
  owner uuid not null,
  folder_id text not null,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  foreign key (owner, folder_id) references public.folders on delete cascade
);
create index on public.invites (owner, folder_id);

/** Set once it is no longer shared: until then everybody can still read along. `ends` when the folder itself goes too. */
alter table public.folders add column closes_at timestamptz, add column ends boolean not null default false;
create index on public.folders (closes_at) where closes_at is not null;

/** A dump in somebody else's folder. It comes back out by itself when its writer is no longer in there. */
alter table public.dumps
  add column in_owner uuid,
  add column in_folder text,
  add foreign key (in_owner, in_folder, user_id) references public.members (owner, folder_id, user_id)
    on delete set null (in_owner, in_folder),
  add check ((in_owner is null) = (in_folder is null)),
  add check (in_owner is null or folder_id is null);
create index on public.dumps (in_owner, in_folder) where in_owner is not null;

-- nobody gets at these three directly, not even at their own rows
alter table public.links enable row level security;
alter table public.members enable row level security;
alter table public.invites enable row level security;
revoke all on public.links, public.members, public.invites from anon, authenticated;

-- ---- for the functions below only

create function public.me() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  return auth.uid();
end
$$;

/** What the phone calls a folder: its id, with the owner in front when it is somebody else's. */
create function public.folder_name(owner uuid, folder text, reader uuid) returns text
language sql immutable set search_path = '' as $$
  select case when owner = reader then folder else owner || '/' || folder end
$$;

/** The folders someone shares with others, made by them or not. */
create function public.together(someone uuid) returns table (owner uuid, folder_id text)
language sql stable security definer set search_path = '' as $$
  select distinct m.owner, m.folder_id
  from public.members as m join public.folders as f on f.user_id = m.owner and f.id = m.folder_id
  where someone in (m.user_id, m.owner) and (f.closes_at is null or f.closes_at > now())
$$;

/** Folders whose last hours are over. Whoever asks for anything first clears them away. */
create function public.close_due() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select from public.folders where closes_at is not null) then
    return;
  end if;
  delete from public.members as m using public.folders as f
    where f.user_id = m.owner and f.id = m.folder_id and f.closes_at <= now();
  -- also when the last one has left by themselves
  delete from public.folders as f where f.ends
    and not exists (select from public.members as m where m.owner = f.user_id and m.folder_id = f.id);
  update public.folders as f set closes_at = null where closes_at is not null
    and not exists (select from public.members as m where m.owner = f.user_id and m.folder_id = f.id);
end
$$;

-- ---- what people do with a shared folder. All of it goes through save().

create function public.share(op jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.me();
  target text := op->>'id';
  people boolean := exists (select from public.members where owner = me and folder_id = target);
begin
  case op->>'do'
  -- nobody is thrown out from one moment to the next: everybody gets two days to copy what they want to keep
  when 'closeFolder' then
    delete from public.invites where owner = me and folder_id = target;
    update public.folders set closes_at = coalesce(closes_at, now() + interval '48 hours')
      where user_id = me and id = target and people;

  when 'openFolder' then
    update public.folders set closes_at = null, ends = false where user_id = me and id = target;

  when 'dropFolder' then
    if people then
      delete from public.invites where owner = me and folder_id = target;
      update public.folders set closes_at = coalesce(closes_at, now() + interval '48 hours'), ends = true
        where user_id = me and id = target;
    else
      delete from public.folders where user_id = me and id = target;
    end if;

  when 'takeOut' then
    delete from public.members where owner = me and folder_id = target and user_id = (op->>'who')::uuid;

  when 'leaveFolder' then
    delete from public.members where user_id = me and owner || '/' || folder_id = target;
  end case;
end
$$;

/** Makes an invite, after counting them. */
create function public.invite(folder text, hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.me();
begin
  perform public.close_due();
  perform from public.folders where user_id = me and id = folder and closes_at is null for update;
  if not found then
    raise exception 'refused' using errcode = 'P0001';
  end if;
  if (select count(*) from public.members where owner = me and folder_id = folder) >= 10 then
    raise exception 'folder-full' using errcode = 'P0001';
  end if;
  if (select count(*) from public.invites as i where i.owner = me and i.created_at > now() - interval '1 day') >= 20 then
    raise exception 'too-many' using errcode = 'P0001';
  end if;
  delete from public.invites as i where i.owner = me and i.created_at < now() - interval '1 day';
  insert into public.invites (hash, owner, folder_id) values (invite.hash, me, folder);
end
$$;

/** What it says on an invite. Nothing at all if it is used, too old or was never one: those look the same. */
create function public.invited(hash text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('folder', f.name, 'by', p.name)
  from public.invites as i
  join public.folders as f on f.user_id = i.owner and f.id = i.folder_id
  left join public.profiles as p on p.user_id = i.owner
  where i.hash = invited.hash and i.used_at is null and i.created_at > now() - interval '24 hours'
    and f.closes_at is null
$$;

/** Uses the invite up. Says which folder it was. */
create function public.join_folder(hash text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.me();
  found public.invites;
begin
  perform public.close_due();
  select i.* into found from public.invites as i
    join public.folders as f on f.user_id = i.owner and f.id = i.folder_id and f.closes_at is null
    where i.hash = join_folder.hash and i.created_at > now() - interval '24 hours'
    for update;
  if found.hash is null then
    raise exception 'old-invite' using errcode = 'P0001';
  end if;
  if found.owner = me then
    raise exception 'own-invite' using errcode = 'P0001';
  end if;
  -- asked twice, because the first answer got lost
  if exists (select from public.members where owner = found.owner and folder_id = found.folder_id and user_id = me) then
    return found.owner || '/' || found.folder_id;
  end if;
  if found.used_at is not null then
    raise exception 'old-invite' using errcode = 'P0001';
  end if;
  if (select count(*) from public.members where owner = found.owner and folder_id = found.folder_id) >= 10
    or (select count(*) from public.members where user_id = me) >= 50 then
    raise exception 'folder-full' using errcode = 'P0001';
  end if;
  insert into public.members (owner, folder_id, user_id) values (found.owner, found.folder_id, me);
  update public.invites as i set used_at = now() where i.hash = found.hash;
  return found.owner || '/' || found.folder_id;
end
$$;

/** Turns the link to a dump on (with the code our server made; an older one stays) or off (without one). */
create function public.link(dump text, code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.me();
begin
  if link.code is null then
    delete from public.links as l where l.user_id = me and l.dump_id = dump;
  else
    if not exists (select from public.dumps where user_id = me and id = dump) then
      raise exception 'refused' using errcode = 'P0001';
    end if;
    insert into public.links (user_id, dump_id, code) values (me, dump, link.code) on conflict (user_id, dump_id) do nothing;
  end if;
  -- so their other devices hear about it
  update public.dumps set changed_at = now() where user_id = me and id = dump;
  return (select l.code from public.links as l where l.user_id = me and l.dump_id = dump);
end
$$;

/** What someone with the link sees: this dump and the theme, not who wrote it. `photos` are for our server only. */
create function public.seen(code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('body', d.body, 'date', d.day, 'photos', d.photos, 'theme', p.theme)
  from public.links as l
  join public.dumps as d on d.user_id = l.user_id and d.id = l.dump_id
  left join public.profiles as p on p.user_id = l.user_id
  where l.code = seen.code
$$;

/** Whether the one asking may look at this photo or face of somebody else. */
create function public.may_see(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.together(auth.uid()) as t
    join public.dumps as d
      on (d.in_owner = t.owner and d.in_folder = t.folder_id) or (d.user_id = t.owner and d.folder_id = t.folder_id)
    where d.photos @> jsonb_build_array(jsonb_build_object('path', may_see.path))
  ) or exists (
    select from public.together(auth.uid()) as t
    join public.members as m on m.owner = t.owner and m.folder_id = t.folder_id
    join public.profiles as p on p.user_id in (m.user_id, m.owner)
    where p.avatar = may_see.path
  )
$$;

/**
 * The folders the one asking is in with others: who is there, and what those others put in. All of it each time,
 * unless the phone has exactly this already, which it says with `known`.
 */
create function public.shared(known text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public.me();
  found jsonb;
  mark text;
begin
  with mine as (
    select t.owner, t.folder_id, f.name, f.closes_at, f.created_at
    from public.together(me) as t join public.folders as f on f.user_id = t.owner and f.id = t.folder_id
  ), dumps as (
    select mine.owner, mine.folder_id, d.user_id, d.id, d.body, d.day, d.created_at, d.photos
    from mine join public.dumps as d on d.user_id = mine.owner and d.folder_id = mine.folder_id
    union all
    select mine.owner, mine.folder_id, d.user_id, d.id, d.body, d.day, d.created_at, d.photos
    from mine join public.dumps as d on d.in_owner = mine.owner and d.in_folder = mine.folder_id
  ), people as (
    select owner, folder_id, owner as user_id, null::timestamptz as joined_at from mine
    union all
    select m.owner, m.folder_id, m.user_id, m.joined_at from mine join public.members as m using (owner, folder_id)
  )
  select jsonb_build_object(
    'folders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', public.folder_name(mine.owner, mine.folder_id, me),
        'name', mine.name,
        'createdAt', floor(extract(epoch from mine.created_at) * 1000),
        'closes', floor(extract(epoch from mine.closes_at) * 1000),
        'people', (
          select jsonb_agg(jsonb_build_object(
            'uid', people.user_id, 'name', p.name, 'avatarPath', p.avatar
          ) order by people.joined_at nulls first)
          from people left join public.profiles as p on p.user_id = people.user_id
          where people.owner = mine.owner and people.folder_id = mine.folder_id
        )
      ) order by mine.created_at, mine.folder_id) from mine
    ), '[]'),
    'dumps', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', dumps.user_id || '~' || dumps.id, 'by', dumps.user_id, 'body', dumps.body, 'date', dumps.day,
        'createdAt', floor(extract(epoch from dumps.created_at) * 1000),
        'folderId', public.folder_name(dumps.owner, dumps.folder_id, me), 'photos', dumps.photos
      ) order by dumps.day, dumps.id) from dumps where dumps.user_id <> me
    ), '[]')
  ) into found;
  mark := md5(found::text);
  return case when mark = known then null else found || jsonb_build_object('mark', mark) end;
end
$$;

-- ---- deleting an account

/**
 * Everything goes with it, see `on delete cascade`. Only right after signing in: a phone left open on a table is not
 * enough. Our server does that sign-in with the password they type; the time in the token is Supabase's word for it.
 */
create function public.delete_me() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.me();
  signed_in double precision := (
    select max((way->>'timestamp')::double precision) from jsonb_array_elements(auth.jwt()->'amr') as way
  );
begin
  if signed_in is null or to_timestamp(signed_in) < now() - interval '10 minutes' then
    raise exception 'sign-in-again' using errcode = 'P0001';
  end if;
  delete from auth.users where id = me;
end
$$;

-- ---- the functions that were there already, with all of this in them

drop function public.sync(jsonb, timestamptz);

create or replace function public.save(op jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  me uuid := public.me();
  target text := op->>'id';
  -- "owner/folder" when it is somebody else's. The database refuses one they are not in
  other text[] := case when op->>'folderId' like '%/%' then string_to_array(op->>'folderId', '/') end;
begin
  if other is not null and op->>'do' in ('add', 'edit') and not public.may_add(other[1]::uuid, other[2]) then
    -- closed or left while this waited on a phone: the dump itself still counts
    other := null;
    op := op || '{"folderId": null}';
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
    insert into public.dumps (id, body, day, fav, folder_id, in_owner, in_folder, photos, created_at)
    values (
      target,
      op->>'body',
      (op->>'date')::date,
      (op->>'fav')::boolean,
      (select id from public.folders where user_id = me and id = op->>'folderId'),
      other[1]::uuid,
      other[2],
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
      end,
      in_owner = case when op ? 'folderId' then other[1]::uuid else in_owner end,
      in_folder = case when op ? 'folderId' then other[2] else in_folder end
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

  when 'theme' then
    insert into public.profiles (name, theme) values (op->>'name', op->>'theme')
      on conflict (user_id) do update set theme = excluded.theme;

  when 'profile' then
    insert into public.profiles (name, avatar) values (op->>'name', op->>'avatar')
      on conflict (user_id) do update set name = excluded.name, avatar = excluded.avatar;

  else
    if op->>'do' in ('dropFolder', 'closeFolder', 'openFolder', 'takeOut', 'leaveFolder') then
      perform public.share(op);
    else
      raise exception 'no such thing' using errcode = '22023';
    end if;
  end case;
end
$$;

/** Whether the one asking can put something new in this folder of somebody else. */
create function public.may_add(folder_owner uuid, folder text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.members as m join public.folders as f on f.user_id = m.owner and f.id = m.folder_id
    where m.owner = folder_owner and m.folder_id = folder and m.user_id = auth.uid() and f.closes_at is null
  )
$$;

/** The codes of the links they have turned on, by dump. */
create function public.my_links() returns table (dump_id text, code text, made timestamptz)
language sql stable security definer set search_path = '' as $$
  select l.dump_id, l.code, l.created_at from public.links as l where l.user_id = auth.uid()
$$;

create or replace function public.news(since timestamptz default null) returns jsonb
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
        'id', d.id, 'body', d.body, 'date', d.day, 'createdAt', floor(extract(epoch from d.created_at) * 1000),
        'fav', d.fav, 'folderId', coalesce(d.folder_id, d.in_owner || '/' || d.in_folder), 'photos', d.photos
      ) || case when l.code is null then '{}' else jsonb_build_object(
        'link', jsonb_build_object('code', l.code, 'since', floor(extract(epoch from l.made) * 1000))
      ) end) from public.dumps as d left join public.my_links() as l on l.dump_id = d.id
      where d.user_id = (select auth.uid()) and (since is null or d.changed_at > since - interval '10 seconds')
    ), '[]'),
    'gone', coalesce((
      select jsonb_agg(id) from public.gone
      where user_id = (select auth.uid()) and gone_at > since - interval '10 seconds'
    ), '[]')
  )
$$;

/** As before, and `shared`: what others share with them, or null if that is what the phone has already. */
create function public.sync(op jsonb default null, since timestamptz default null, known text default null)
returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
  perform public.me();
  perform public.close_due();
  if op is not null then
    perform public.save(op);
  end if;
  -- marked before they are deleted, so a dump arriving right now is asked to send its photos again
  update public.files set state = 'free'
    where user_id = auth.uid() and state = 'new' and created_at < now() - interval '2 days';
  return public.news(since) || jsonb_build_object('shared', public.shared(known), 'free', coalesce((
    select jsonb_agg(path) from public.files where user_id = auth.uid() and state = 'free'
  ), '[]'));
end
$$;

-- ---- who may call what: nobody, unless it says so here

revoke execute on function
  public.me(), public.folder_name(uuid, text, uuid), public.together(uuid), public.close_due(), public.share(jsonb),
  public.invite(text, text), public.invited(text), public.join_folder(text), public.link(text, text),
  public.seen(text), public.may_see(text), public.shared(text), public.delete_me(), public.may_add(uuid, text),
  public.my_links(), public.sync(jsonb, timestamptz, text)
  from public, anon, authenticated;
grant execute on function
  public.me(), public.close_due(), public.share(jsonb), public.invite(text, text), public.invited(text),
  public.join_folder(text), public.link(text, text), public.seen(text), public.may_see(text), public.shared(text),
  public.delete_me(), public.may_add(uuid, text), public.my_links(), public.sync(jsonb, timestamptz, text)
  to authenticated;
-- without signing in: only what a link or an invite opens
grant execute on function public.seen(text), public.invited(text) to anon;
