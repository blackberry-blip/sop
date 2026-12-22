-- ============================================================================
-- Holidays: manager-posted restaurant holidays displayed to workers
-- Run this in Supabase SQL Editor to enable cross-device sync for holidays.
-- ============================================================================

create table if not exists public.holidays (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid references public.restaurants(id) on delete cascade not null,
  title text not null,
  holiday_date date not null,
  details text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz default now()
);

create index if not exists holidays_restaurant_idx on public.holidays(restaurant_id);
create index if not exists holidays_date_idx on public.holidays(holiday_date);

alter table public.holidays enable row level security;

drop policy if exists "staff can read restaurant holidays" on public.holidays;
create policy "staff can read restaurant holidays" on public.holidays
  for select using (
    restaurant_id = current_restaurant_id()
  );

drop policy if exists "managers can insert holidays" on public.holidays;
create policy "managers can insert holidays" on public.holidays
  for insert with check (
    current_user_role() = 'manager'
    and restaurant_id = current_restaurant_id()
  );

drop policy if exists "managers can delete holidays" on public.holidays;
create policy "managers can delete holidays" on public.holidays
  for delete using (
    current_user_role() = 'manager'
    and restaurant_id = current_restaurant_id()
  );

do $$
begin
  alter publication supabase_realtime add table public.holidays;
exception
  when duplicate_object then null;
end $$;

notify pgrst, 'reload schema';
