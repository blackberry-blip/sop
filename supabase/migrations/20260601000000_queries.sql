-- ============================================================================
-- Queries: worker-to-manager reports, issues, supply requests, and questions
-- Run this in Supabase SQL Editor to enable cross-device live queries.
-- ============================================================================

create table if not exists public.queries (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid references public.restaurants(id) on delete cascade not null,
  worker_id uuid references public.profiles(id) on delete cascade not null,
  category text not null default 'question' check (category in ('issue', 'supply', 'shift', 'question')),
  message text not null,
  manager_reply text,
  replied_by uuid references public.profiles(id) on delete set null,
  replied_at timestamptz,
  status text not null default 'open' check (status in ('open', 'replied')),
  created_at timestamptz default now()
);

create index if not exists queries_restaurant_idx on public.queries(restaurant_id);
create index if not exists queries_worker_idx on public.queries(worker_id);
create index if not exists queries_status_idx on public.queries(status);

alter table public.queries enable row level security;

drop policy if exists "workers can read own queries" on public.queries;
create policy "workers can read own queries" on public.queries
  for select using (
    worker_id = auth.uid()
    or (
      current_user_role() = 'manager'
      and restaurant_id = current_restaurant_id()
    )
  );

drop policy if exists "workers can insert own queries" on public.queries;
create policy "workers can insert own queries" on public.queries
  for insert with check (
    worker_id = auth.uid()
    and restaurant_id = current_restaurant_id()
  );

drop policy if exists "managers can reply to queries" on public.queries;
create policy "managers can reply to queries" on public.queries
  for update using (
    current_user_role() = 'manager'
    and restaurant_id = current_restaurant_id()
  );

do $$
begin
  alter publication supabase_realtime add table public.queries;
exception
  when duplicate_object then null;
end $$;

notify pgrst, 'reload schema';
