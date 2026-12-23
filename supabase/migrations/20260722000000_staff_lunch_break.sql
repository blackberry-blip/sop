-- ============================================================================
-- SOP-Fast: Per-staff lunch break schedule & QR return tracking
-- Safe, idempotent migration.
-- ============================================================================

alter table public.profiles
  add column if not exists lunch_start_time text,
  add column if not exists lunch_end_time text,
  add column if not exists lunch_duration_minutes integer;

alter table public.attendance_logs
  add column if not exists lunch_returned_at timestamptz;

do $$
begin
  alter publication supabase_realtime add table public.profiles;
exception
  when duplicate_object then null;
end $$;

notify pgrst, 'reload schema';
