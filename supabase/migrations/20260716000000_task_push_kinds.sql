-- ============================================================================
-- SOP-Fast: Expand notification_dispatch_log kinds for all push notifications
-- Additive & idempotent. Safe to run on top of 20260715000000 migration.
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
      'holiday',
      'notice',
      'test'
    )
  );
