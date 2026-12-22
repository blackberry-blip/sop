-- ============================================================================
-- SOP due times + manager notices/announcements with acknowledgements
-- Run this in Supabase SQL Editor to enable cross-device sync for both features.
-- ============================================================================

alter table public.sops
  add column if not exists due_time text;

create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid references public.restaurants(id) on delete cascade not null,
  created_by uuid references public.profiles(id) on delete set null,
  title text,
  message text not null,
  audience text not null default 'all' check (audience in ('all', 'selected')),
  target_worker_ids uuid[] not null default '{}',
  created_at timestamptz default now()
);

create index if not exists notices_restaurant_idx on public.notices(restaurant_id);

create table if not exists public.notice_acknowledgements (
  id uuid primary key default gen_random_uuid(),
  notice_id uuid references public.notices(id) on delete cascade not null,
  worker_id uuid references public.profiles(id) on delete cascade not null,
  acknowledged_at timestamptz default now(),
  unique (notice_id, worker_id)
);

create index if not exists notice_acks_notice_idx on public.notice_acknowledgements(notice_id);
create index if not exists notice_acks_worker_idx on public.notice_acknowledgements(worker_id);

alter table public.notices enable row level security;
alter table public.notice_acknowledgements enable row level security;

drop policy if exists "staff can read restaurant notices" on public.notices;
create policy "staff can read restaurant notices" on public.notices
  for select using (
    restaurant_id = current_restaurant_id()
    and (
      current_user_role() = 'manager'
      or audience = 'all'
      or auth.uid() = any(target_worker_ids)
    )
  );

drop policy if exists "managers can create notices" on public.notices;
create policy "managers can create notices" on public.notices
  for insert with check (
    current_user_role() = 'manager'
    and restaurant_id = current_restaurant_id()
  );

drop policy if exists "managers can delete notices" on public.notices;
create policy "managers can delete notices" on public.notices
  for delete using (
    current_user_role() = 'manager'
    and restaurant_id = current_restaurant_id()
  );

drop policy if exists "staff can read own acks and managers read restaurant acks" on public.notice_acknowledgements;
create policy "staff can read own acks and managers read restaurant acks" on public.notice_acknowledgements
  for select using (
    worker_id = auth.uid()
    or (
      current_user_role() = 'manager'
      and exists (
        select 1 from public.notices n
        where n.id = notice_id and n.restaurant_id = current_restaurant_id()
      )
    )
  );

drop policy if exists "workers can acknowledge notices" on public.notice_acknowledgements;
create policy "workers can acknowledge notices" on public.notice_acknowledgements
  for insert with check (
    worker_id = auth.uid()
    and exists (
      select 1 from public.notices n
      where n.id = notice_id
        and n.restaurant_id = current_restaurant_id()
        and (n.audience = 'all' or auth.uid() = any(n.target_worker_ids))
    )
  );

do $$
begin
  alter publication supabase_realtime add table public.notices;
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.notice_acknowledgements;
exception
  when duplicate_object then null;
end $$;

notify pgrst, 'reload schema';
