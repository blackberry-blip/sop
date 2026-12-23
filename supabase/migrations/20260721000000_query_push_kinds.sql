-- ============================================================================
-- SOP-Fast: Add query push notification kinds & allow managers/owners to log
-- delayed-task queries inside their own restaurant.
-- Safe, idempotent migration.
-- ============================================================================

alter table public.notification_dispatch_log
  drop constraint if exists notification_dispatch_log_kind_check;

alter table public.notification_dispatch_log
  add constraint notification_dispatch_log_kind_check
  check (
    kind in (
      'task_reminder',
      'task_overdue',
      'manager_overdue',
      'task_assigned',
      'task_completed',
      'task_rejected',
      'task_approved',
      'attendance_checkin',
      'attendance_checkout',
      'query_created',
      'query_replied',
      'holiday',
      'notice',
      'test'
    )
  );

-- Allow managers & owners to insert delayed-task alert queries for workers in their restaurant
drop policy if exists "managers can insert queries in their restaurant" on public.queries;
create policy "managers can insert queries in their restaurant" on public.queries
  for insert with check (
    public.current_user_role() in ('manager', 'owner')
    and restaurant_id = public.current_restaurant_id()
    and exists (
      select 1 from public.profiles p
      where p.id = queries.worker_id
        and p.restaurant_id = public.current_restaurant_id()
    )
  );

notify pgrst, 'reload schema';
