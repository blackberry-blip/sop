-- Task handovers, leave requests, and staff handover authority
-- Run this SQL in Supabase SQL Editor to enable cross-device sync for leave requests and task handovers.

alter table if exists profiles
  add column if not exists can_handover boolean not null default false;

create table if not exists task_handovers (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  sop_id uuid not null references sops(id) on delete cascade,
  from_worker_id uuid not null references profiles(id) on delete cascade,
  to_worker_id uuid not null references profiles(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  reason text,
  source text not null default 'manual',
  leave_request_id uuid,
  status text not null default 'active',
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_task_handovers_restaurant
  on task_handovers (restaurant_id, start_date, end_date);

create table if not exists leave_requests (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  worker_id uuid not null references profiles(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  reason text not null,
  handover_to_worker_ids uuid[] not null default '{}',
  status text not null default 'pending',
  manager_reason text,
  reviewed_by uuid references profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_leave_requests_restaurant
  on leave_requests (restaurant_id, created_at desc);

alter table task_handovers enable row level security;
alter table leave_requests enable row level security;

-- Read/write policies scoped to the user's restaurant
drop policy if exists "task_handovers_select_same_restaurant" on task_handovers;
create policy "task_handovers_select_same_restaurant"
  on task_handovers for select
  using (
    exists (
      select 1 from profiles p
      where p.id = auth.uid() and p.restaurant_id = task_handovers.restaurant_id
    )
  );

drop policy if exists "task_handovers_insert_same_restaurant" on task_handovers;
create policy "task_handovers_insert_same_restaurant"
  on task_handovers for insert
  with check (
    exists (
      select 1 from profiles p
      where p.id = auth.uid() and p.restaurant_id = task_handovers.restaurant_id
    )
  );

drop policy if exists "task_handovers_update_same_restaurant" on task_handovers;
create policy "task_handovers_update_same_restaurant"
  on task_handovers for update
  using (
    exists (
      select 1 from profiles p
      where p.id = auth.uid() and p.restaurant_id = task_handovers.restaurant_id
    )
  );

drop policy if exists "leave_requests_select_same_restaurant" on leave_requests;
create policy "leave_requests_select_same_restaurant"
  on leave_requests for select
  using (
    exists (
      select 1 from profiles p
      where p.id = auth.uid() and p.restaurant_id = leave_requests.restaurant_id
    )
  );

drop policy if exists "leave_requests_insert_same_restaurant" on leave_requests;
create policy "leave_requests_insert_same_restaurant"
  on leave_requests for insert
  with check (
    exists (
      select 1 from profiles p
      where p.id = auth.uid()
        and p.restaurant_id = leave_requests.restaurant_id
        and p.id = leave_requests.worker_id
    )
  );

drop policy if exists "leave_requests_update_same_restaurant" on leave_requests;
create policy "leave_requests_update_same_restaurant"
  on leave_requests for update
  using (
    exists (
      select 1 from profiles p
      where p.id = auth.uid()
        and p.restaurant_id = leave_requests.restaurant_id
        and p.role in ('manager', 'owner', 'admin')
    )
  );

-- Enable realtime sync for instant Manager/Staff updates
do $$
begin
  alter publication supabase_realtime add table task_handovers;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table leave_requests;
exception when duplicate_object then null;
end $$;
