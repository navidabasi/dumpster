-- =============================================================
-- Full Dumpster schema — Supabase-compatible, idempotent
-- =============================================================

-- ── Extensions & helpers ─────────────────────────────────────

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ── Tables ───────────────────────────────────────────────────

create table if not exists public.folders (
  id          uuid        primary key default gen_random_uuid(),
  user_id     uuid        not null references auth.users(id) on delete cascade,
  name        text        not null,
  is_default  boolean     not null default false,
  created_at  timestamptz not null default timezone('utc', now()),
  constraint folders_name_not_blank           check (char_length(trim(name)) > 0),
  constraint folders_unique_name_per_user     unique (user_id, name)
);

create table if not exists public.entries (
  id          uuid        primary key default gen_random_uuid(),
  user_id     uuid        not null references auth.users(id) on delete cascade,
  folder_id   uuid        not null references public.folders(id) on delete cascade,
  body        text        not null,
  created_at  timestamptz not null default timezone('utc', now()),
  updated_at  timestamptz not null default timezone('utc', now()),
  constraint entries_body_not_blank check (char_length(trim(body)) > 0)
);

create table if not exists public.entry_photos (
  id             uuid    primary key default gen_random_uuid(),
  entry_id       uuid    not null references public.entries(id) on delete cascade,
  user_id        uuid    not null references auth.users(id) on delete cascade,
  storage_path   text    not null,
  mime_type      text    not null,
  size_bytes     bigint  not null,
  display_order  integer not null default 0,
  created_at     timestamptz not null default timezone('utc', now()),
  constraint entry_photos_size_bytes_positive    check (size_bytes > 0),
  constraint entry_photos_path_not_blank         check (char_length(trim(storage_path)) > 0),
  constraint entry_photos_unique_order           unique (entry_id, display_order)
);

create table if not exists public.profiles (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_path  text,
  created_at   timestamptz not null default timezone('utc', now()),
  updated_at   timestamptz not null default timezone('utc', now()),
  constraint profiles_display_name_trimmed check (display_name is null or char_length(trim(display_name)) > 0),
  constraint profiles_avatar_path_trimmed  check (avatar_path  is null or char_length(trim(avatar_path))  > 0)
);

-- ── Indexes ───────────────────────────────────────────────────

create index if not exists folders_user_idx       on public.folders(user_id, created_at desc);
create index if not exists entries_user_idx       on public.entries(user_id, created_at desc);
create index if not exists entries_folder_idx     on public.entries(folder_id, created_at desc);
create index if not exists entry_photos_entry_idx on public.entry_photos(entry_id, display_order);

-- ── Triggers ─────────────────────────────────────────────────

drop trigger if exists entries_set_updated_at  on public.entries;
drop trigger if exists profiles_set_updated_at on public.profiles;

create trigger entries_set_updated_at
  before update on public.entries
  for each row execute function public.set_updated_at();

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ── Row Level Security ────────────────────────────────────────

alter table public.folders      enable row level security;
alter table public.entries      enable row level security;
alter table public.entry_photos enable row level security;
alter table public.profiles     enable row level security;

-- folders
drop policy if exists "Folders are visible to owner"     on public.folders;
drop policy if exists "Folders can be inserted by owner" on public.folders;
drop policy if exists "Folders can be updated by owner"  on public.folders;
drop policy if exists "Folders can be deleted by owner"  on public.folders;

create policy "Folders are visible to owner"
  on public.folders for select using (auth.uid() = user_id);

create policy "Folders can be inserted by owner"
  on public.folders for insert with check (auth.uid() = user_id);

create policy "Folders can be updated by owner"
  on public.folders for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Folders can be deleted by owner"
  on public.folders for delete using (auth.uid() = user_id);

-- entries
drop policy if exists "Entries are visible to owner"     on public.entries;
drop policy if exists "Entries can be inserted by owner" on public.entries;
drop policy if exists "Entries can be updated by owner"  on public.entries;
drop policy if exists "Entries can be deleted by owner"  on public.entries;

create policy "Entries are visible to owner"
  on public.entries for select using (auth.uid() = user_id);

create policy "Entries can be inserted by owner"
  on public.entries for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.folders f
      where f.id = folder_id and f.user_id = auth.uid()
    )
  );

create policy "Entries can be updated by owner"
  on public.entries for update
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.folders f
      where f.id = folder_id and f.user_id = auth.uid()
    )
  );

create policy "Entries can be deleted by owner"
  on public.entries for delete using (auth.uid() = user_id);

-- entry_photos
drop policy if exists "Entry photos are visible to owner"     on public.entry_photos;
drop policy if exists "Entry photos can be inserted by owner" on public.entry_photos;
drop policy if exists "Entry photos can be updated by owner"  on public.entry_photos;
drop policy if exists "Entry photos can be deleted by owner"  on public.entry_photos;

create policy "Entry photos are visible to owner"
  on public.entry_photos for select using (auth.uid() = user_id);

create policy "Entry photos can be inserted by owner"
  on public.entry_photos for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.entries e
      where e.id = entry_id and e.user_id = auth.uid()
    )
  );

create policy "Entry photos can be updated by owner"
  on public.entry_photos for update
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.entries e
      where e.id = entry_id and e.user_id = auth.uid()
    )
  );

create policy "Entry photos can be deleted by owner"
  on public.entry_photos for delete using (auth.uid() = user_id);

-- profiles
drop policy if exists "Profiles are visible to owner"     on public.profiles;
drop policy if exists "Profiles can be inserted by owner" on public.profiles;
drop policy if exists "Profiles can be updated by owner"  on public.profiles;
drop policy if exists "Profiles can be deleted by owner"  on public.profiles;

create policy "Profiles are visible to owner"
  on public.profiles for select using (auth.uid() = user_id);

create policy "Profiles can be inserted by owner"
  on public.profiles for insert with check (auth.uid() = user_id);

create policy "Profiles can be updated by owner"
  on public.profiles for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Profiles can be deleted by owner"
  on public.profiles for delete using (auth.uid() = user_id);

-- ── Storage buckets ───────────────────────────────────────────

insert into storage.buckets (id, name, public)
values ('entry-photos', 'entry-photos', false)
on conflict (id) do update set public = excluded.public;

insert into storage.buckets (id, name, public)
values ('profile-photos', 'profile-photos', false)
on conflict (id) do update set public = excluded.public;

-- drop all storage object policies that may already exist from earlier runs
drop policy if exists "Own photos can be selected"        on storage.objects;
drop policy if exists "Own photos can be inserted"        on storage.objects;
drop policy if exists "Own photos can be updated"         on storage.objects;
drop policy if exists "Own photos can be deleted"         on storage.objects;
drop policy if exists "Own entry photos can be selected"  on storage.objects;
drop policy if exists "Own entry photos can be inserted"  on storage.objects;
drop policy if exists "Own entry photos can be updated"   on storage.objects;
drop policy if exists "Own entry photos can be deleted"   on storage.objects;
drop policy if exists "Own profile photos can be selected" on storage.objects;
drop policy if exists "Own profile photos can be inserted" on storage.objects;
drop policy if exists "Own profile photos can be updated"  on storage.objects;
drop policy if exists "Own profile photos can be deleted"  on storage.objects;

-- entry-photos bucket policies
create policy "Own entry photos can be selected"
  on storage.objects for select to authenticated
  using (bucket_id = 'entry-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Own entry photos can be inserted"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'entry-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Own entry photos can be updated"
  on storage.objects for update to authenticated
  using (bucket_id = 'entry-photos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'entry-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Own entry photos can be deleted"
  on storage.objects for delete to authenticated
  using (bucket_id = 'entry-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- profile-photos bucket policies
create policy "Own profile photos can be selected"
  on storage.objects for select to authenticated
  using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Own profile photos can be inserted"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Own profile photos can be updated"
  on storage.objects for update to authenticated
  using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Own profile photos can be deleted"
  on storage.objects for delete to authenticated
  using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);
