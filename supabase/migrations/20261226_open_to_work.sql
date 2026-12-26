-- Transparent Open-to-Work status on profiles (visible to both worker and their manager/owner)
alter table if exists public.profiles
  add column if not exists open_to_work boolean not null default false,
  add column if not exists open_to_work_updated_at timestamptz;
