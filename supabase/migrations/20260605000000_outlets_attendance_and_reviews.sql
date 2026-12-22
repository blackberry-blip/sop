-- Multi-outlet support, daily QR + GPS attendance logs, and completion review status
create table if not exists public.outlets (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  address text,
  lat double precision,
  lng double precision,
  radius_meters integer not null default 150,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.attendance_logs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  outlet_id uuid references public.outlets(id) on delete set null,
  worker_id uuid not null references public.profiles(id) on delete cascade,
  day_key text not null,
  checked_in_at timestamptz not null default now(),
  lat double precision,
  lng double precision,
  distance_meters integer,
  method text not null default 'qr',
  unique (worker_id, day_key)
);

alter table public.profiles add column if not exists outlet_id uuid references public.outlets(id) on delete set null;
alter table public.sops add column if not exists outlet_id uuid references public.outlets(id) on delete set null;
alter table public.notices add column if not exists outlet_id uuid references public.outlets(id) on delete set null;
alter table public.holidays add column if not exists outlet_id uuid references public.outlets(id) on delete set null;
alter table public.queries add column if not exists outlet_id uuid references public.outlets(id) on delete set null;

alter table public.completions add column if not exists review_status text;
alter table public.completions add column if not exists review_reason text;
alter table public.completions add column if not exists reviewed_by uuid references public.profiles(id) on delete set null;
alter table public.completions add column if not exists reviewed_at timestamptz;

alter table public.outlets enable row level security;
alter table public.attendance_logs enable row level security;

drop policy if exists "outlets_read_restaurant" on public.outlets;
create policy "outlets_read_restaurant" on public.outlets
  for select using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.restaurant_id = outlets.restaurant_id
    )
  );

drop policy if exists "outlets_manage_manager" on public.outlets;
create policy "outlets_manage_manager" on public.outlets
  for all using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.restaurant_id = outlets.restaurant_id and p.role = 'manager'
    )
  );

drop policy if exists "attendance_read_restaurant" on public.attendance_logs;
create policy "attendance_read_restaurant" on public.attendance_logs
  for select using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.restaurant_id = attendance_logs.restaurant_id
    )
  );

drop policy if exists "attendance_insert_self" on public.attendance_logs;
create policy "attendance_insert_self" on public.attendance_logs
  for insert with check (worker_id = auth.uid());

drop policy if exists "managers can update restaurant completions" on public.completions;
create policy "managers can update restaurant completions" on public.completions
  for update using (
    exists (
      select 1 from public.profiles manager
      join public.profiles worker on worker.id = completions.worker_id
      where manager.id = auth.uid()
        and manager.role = 'manager'
        and manager.restaurant_id = worker.restaurant_id
    )
  )
  with check (
    exists (
      select 1 from public.profiles manager
      join public.profiles worker on worker.id = completions.worker_id
      where manager.id = auth.uid()
        and manager.role = 'manager'
        and manager.restaurant_id = worker.restaurant_id
    )
  );

notify pgrst, 'reload schema';
