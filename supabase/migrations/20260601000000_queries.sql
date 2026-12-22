-- ============================================================================
-- Queries: worker-to-manager reports, issues, supply requests, and questions
-- ============================================================================

create table if not exists queries (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid references restaurants(id) on delete cascade not null,
  worker_id uuid references profiles(id) on delete cascade not null,
  category text not null default 'question' check (category in ('issue', 'supply', 'shift', 'question')),
  message text not null,
  manager_reply text,
  replied_by uuid references profiles(id) on delete set null,
  replied_at timestamptz,
  status text not null default 'open' check (status in ('open', 'replied')),
  created_at timestamptz default now()
);

create index if not exists queries_restaurant_idx on queries(restaurant_id);
create index if not exists queries_worker_idx on queries(worker_id);
create index if not exists queries_status_idx on queries(status);

alter table queries enable row level security;

create policy "workers can read own queries" on queries
  for select using (
    worker_id = auth.uid()
    or (
      current_user_role() = 'manager'
      and restaurant_id = current_restaurant_id()
    )
  );

create policy "workers can insert own queries" on queries
  for insert with check (
    worker_id = auth.uid()
    and restaurant_id = current_restaurant_id()
  );

create policy "managers can reply to queries" on queries
  for update using (
    current_user_role() = 'manager'
    and restaurant_id = current_restaurant_id()
  );

alter publication supabase_realtime add table queries;
