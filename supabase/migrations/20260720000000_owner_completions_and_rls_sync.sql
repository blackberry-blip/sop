-- ============================================================================
-- SOP-Fast: Grant 'owner' role read/manage parity with 'manager' on completions
-- and operational tables, plus ensure realtime publication for completions.
-- Safe, idempotent migration. All access remains strictly scoped to the
-- caller's own restaurant_id.
-- ============================================================================

-- 1. completions: allow BOTH managers and owners to read all completions in their restaurant
drop policy if exists "workers can read their completions" on public.completions;
create policy "workers can read their completions" on public.completions
  for select using (
    worker_id = auth.uid()
    or (
      public.current_user_role() in ('manager', 'owner')
      and exists (
        select 1 from public.profiles
        where profiles.id = completions.worker_id
          and profiles.restaurant_id = public.current_restaurant_id()
      )
    )
  );

-- Ensure owner update policy includes a matching with check clause
drop policy if exists "owners can update restaurant completions" on public.completions;
create policy "owners can update restaurant completions" on public.completions
  for update using (
    exists (
      select 1 from public.profiles owner_p
      join public.profiles worker on worker.id = completions.worker_id
      where owner_p.id = auth.uid()
        and owner_p.role = 'owner'
        and owner_p.restaurant_id = worker.restaurant_id
    )
  )
  with check (
    exists (
      select 1 from public.profiles owner_p
      join public.profiles worker on worker.id = completions.worker_id
      where owner_p.id = auth.uid()
        and owner_p.role = 'owner'
        and owner_p.restaurant_id = worker.restaurant_id
    )
  );

-- 2. queries: allow owners to read and reply to staff queries & overdue alerts
drop policy if exists "workers can read own queries" on public.queries;
create policy "workers can read own queries" on public.queries
  for select using (
    worker_id = auth.uid()
    or (
      public.current_user_role() in ('manager', 'owner')
      and restaurant_id = public.current_restaurant_id()
    )
  );

drop policy if exists "managers can reply to queries" on public.queries;
create policy "managers can reply to queries" on public.queries
  for update using (
    public.current_user_role() in ('manager', 'owner')
    and restaurant_id = public.current_restaurant_id()
  )
  with check (
    public.current_user_role() in ('manager', 'owner')
    and restaurant_id = public.current_restaurant_id()
  );

-- 3. notices & notice_acknowledgements: owner parity
drop policy if exists "staff can read restaurant notices" on public.notices;
create policy "staff can read restaurant notices" on public.notices
  for select using (
    restaurant_id = public.current_restaurant_id()
    and (
      public.current_user_role() in ('manager', 'owner')
      or audience = 'all'
      or auth.uid() = any(target_worker_ids)
    )
  );

drop policy if exists "managers can create notices" on public.notices;
create policy "managers can create notices" on public.notices
  for insert with check (
    public.current_user_role() in ('manager', 'owner')
    and restaurant_id = public.current_restaurant_id()
  );

drop policy if exists "managers can delete notices" on public.notices;
create policy "managers can delete notices" on public.notices
  for delete using (
    public.current_user_role() in ('manager', 'owner')
    and restaurant_id = public.current_restaurant_id()
  );

drop policy if exists "staff can read own acks and managers read restaurant acks" on public.notice_acknowledgements;
create policy "staff can read own acks and managers read restaurant acks" on public.notice_acknowledgements
  for select using (
    worker_id = auth.uid()
    or (
      public.current_user_role() in ('manager', 'owner')
      and exists (
        select 1 from public.notices n
        where n.id = notice_id and n.restaurant_id = public.current_restaurant_id()
      )
    )
  );

-- 4. holidays: owner parity
drop policy if exists "managers can insert holidays" on public.holidays;
create policy "managers can insert holidays" on public.holidays
  for insert with check (
    public.current_user_role() in ('manager', 'owner')
    and restaurant_id = public.current_restaurant_id()
  );

drop policy if exists "managers can delete holidays" on public.holidays;
create policy "managers can delete holidays" on public.holidays
  for delete using (
    public.current_user_role() in ('manager', 'owner')
    and restaurant_id = public.current_restaurant_id()
  );

-- 5. outlets: owner parity
drop policy if exists "outlets_manage_manager" on public.outlets;
create policy "outlets_manage_manager" on public.outlets
  for all using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.restaurant_id = outlets.restaurant_id
        and p.role in ('manager', 'owner')
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.restaurant_id = outlets.restaurant_id
        and p.role in ('manager', 'owner')
    )
  );

-- 6. storage: allow owners to view proof photos from their restaurant's workers
drop policy if exists "managers can read photos from their restaurant" on storage.objects;
create policy "managers can read photos from their restaurant"
  on storage.objects for select
  using (
    bucket_id = 'sop-photos'
    and public.current_user_role() in ('manager', 'owner')
    and exists (
      select 1 from public.profiles
      where profiles.id::text = (storage.foldername(name))[1]
        and profiles.restaurant_id = public.current_restaurant_id()
    )
  );

-- 7. Ensure completions is published to Supabase Realtime
do $$
begin
  alter publication supabase_realtime add table public.completions;
exception
  when duplicate_object then null;
end $$;

notify pgrst, 'reload schema';
