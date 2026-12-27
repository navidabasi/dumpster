create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  constraint folders_name_not_blank check (char_length(trim(name)) > 0),
  constraint folders_unique_name_per_user unique (user_id, name)
);

create table if not exists public.entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  folder_id uuid not null references public.folders(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint entries_body_not_blank check (char_length(trim(body)) > 0)
);

create table if not exists public.entry_photos (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.entries(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  storage_path text not null,
  mime_type text not null,
  size_bytes bigint not null,
  display_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  constraint entry_photos_size_bytes_positive check (size_bytes > 0),
  constraint entry_photos_storage_path_not_blank check (char_length(trim(storage_path)) > 0),
  constraint entry_photos_unique_order unique (entry_id, display_order)
);

create table if not exists public.voice_memos (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.entries(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  storage_path text not null,
  duration_ms integer,
  transcript text,
  created_at timestamptz not null default timezone('utc', now()),
  constraint voice_memos_path_not_blank check (char_length(trim(storage_path)) > 0)
);

create table if not exists public.entry_sketches (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.entries(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  storage_path text not null,
  created_at timestamptz not null default timezone('utc', now()),
  constraint entry_sketches_path_not_blank check (char_length(trim(storage_path)) > 0)
);

create index if not exists folders_user_idx on public.folders(user_id, created_at desc);
create index if not exists entries_user_idx on public.entries(user_id, created_at desc);
create index if not exists entries_folder_idx on public.entries(folder_id, created_at desc);
create index if not exists entry_photos_entry_idx on public.entry_photos(entry_id, display_order);
create index if not exists voice_memos_entry_idx on public.voice_memos(entry_id, created_at desc);
create index if not exists entry_sketches_entry_idx on public.entry_sketches(entry_id, created_at desc);

create trigger entries_set_updated_at
before update on public.entries
for each row
execute function public.set_updated_at();

alter table public.folders enable row level security;
alter table public.entries enable row level security;
alter table public.entry_photos enable row level security;
alter table public.voice_memos enable row level security;
alter table public.entry_sketches enable row level security;

create policy "Folders are visible to owner"
on public.folders
for select
using (auth.uid() = user_id);

create policy "Folders can be inserted by owner"
on public.folders
for insert
with check (auth.uid() = user_id);

create policy "Folders can be updated by owner"
on public.folders
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Folders can be deleted by owner"
on public.folders
for delete
using (auth.uid() = user_id);

create policy "Entries are visible to owner"
on public.entries
for select
using (auth.uid() = user_id);

create policy "Entries can be inserted by owner"
on public.entries
for insert
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.folders folders
    where folders.id = folder_id
      and folders.user_id = auth.uid()
  )
);

create policy "Entries can be updated by owner"
on public.entries
for update
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.folders folders
    where folders.id = folder_id
      and folders.user_id = auth.uid()
  )
);

create policy "Entries can be deleted by owner"
on public.entries
for delete
using (auth.uid() = user_id);

create policy "Entry photos are visible to owner"
on public.entry_photos
for select
using (auth.uid() = user_id);

create policy "Entry photos can be inserted by owner"
on public.entry_photos
for insert
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.entries entries
    where entries.id = entry_id
      and entries.user_id = auth.uid()
  )
);

create policy "Entry photos can be updated by owner"
on public.entry_photos
for update
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.entries entries
    where entries.id = entry_id
      and entries.user_id = auth.uid()
  )
);

create policy "Entry photos can be deleted by owner"
on public.entry_photos
for delete
using (auth.uid() = user_id);

create policy "Voice memos are visible to owner"
on public.voice_memos
for select
using (auth.uid() = user_id);

create policy "Voice memos can be inserted by owner"
on public.voice_memos
for insert
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.entries entries
    where entries.id = entry_id
      and entries.user_id = auth.uid()
  )
);

create policy "Voice memos can be updated by owner"
on public.voice_memos
for update
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.entries entries
    where entries.id = entry_id
      and entries.user_id = auth.uid()
  )
);

create policy "Voice memos can be deleted by owner"
on public.voice_memos
for delete
using (auth.uid() = user_id);

create policy "Entry sketches are visible to owner"
on public.entry_sketches
for select
using (auth.uid() = user_id);

create policy "Entry sketches can be inserted by owner"
on public.entry_sketches
for insert
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.entries entries
    where entries.id = entry_id
      and entries.user_id = auth.uid()
  )
);

create policy "Entry sketches can be updated by owner"
on public.entry_sketches
for update
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.entries entries
    where entries.id = entry_id
      and entries.user_id = auth.uid()
  )
);

create policy "Entry sketches can be deleted by owner"
on public.entry_sketches
for delete
using (auth.uid() = user_id);

insert into storage.buckets (id, name, public)
values ('entry-photos', 'entry-photos', false)
on conflict (id) do update set public = excluded.public;

create policy "Own photos can be selected"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'entry-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "Own photos can be inserted"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'entry-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "Own photos can be updated"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'entry-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'entry-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "Own photos can be deleted"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'entry-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);
