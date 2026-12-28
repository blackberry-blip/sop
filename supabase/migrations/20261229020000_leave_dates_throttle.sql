begin;
-- 1. Leave: only the requester, managers and owners
drop policy if exists "leave_requests_select_same_restaurant" on public.leave_requests;
create policy "leave_requests_select_same_restaurant" on public.leave_requests for select
  using (restaurant_id = public.current_restaurant_id()
         and (worker_id = auth.uid() or public.is_manager_or_owner()));
-- leave reasons had been copied into handovers, which all staff can read
update public.task_handovers set reason = 'Leave cover' where reason like 'Leave cover:%';

-- 2. Throttle storage for staff-triggered notifications (server only)
create table if not exists public.push_attempts (user_id uuid not null, at timestamptz not null default now());
alter table public.push_attempts enable row level security;

-- 3. Dates come from the server, in the business's timezone
alter table public.restaurants alter column timezone set default 'Asia/Kolkata';
update public.restaurants set timezone = 'Asia/Kolkata'
  where timezone is null or timezone = 'UTC' or timezone not in (select name from pg_timezone_names);

create or replace function public.guard_day_key() returns trigger
language plpgsql security definer set search_path = public as $$
declare tz text; local_now timestamp;
begin
  if auth.uid() is null then return new; end if;
  select r.timezone into tz from restaurants r where r.id = public.current_restaurant_id();
  local_now := now() at time zone coalesce(tz, 'Asia/Kolkata');
  if tg_table_name = 'attendance_logs' then
    new.day_key := to_char(local_now, 'YYYY-MM-DD');
  elsif new.day_key ~ '^\d{4}-\d{2}-\d{2}$'
    and new.day_key not in (to_char(local_now - interval '10 minutes', 'YYYY-MM-DD'),
                            to_char(local_now + interval '10 minutes', 'YYYY-MM-DD'))
    -- allow upserts that only touch an existing row
    and not exists (select 1 from completions c where c.sop_id = new.sop_id
                    and c.worker_id = new.worker_id and c.day_key = new.day_key) then
    raise exception 'Your phone date is wrong. Set date and time to automatic.';
  end if;
  return new;
end $$;
drop trigger if exists guard_day_key on public.completions;
create trigger guard_day_key before insert on public.completions
  for each row execute function public.guard_day_key();
drop trigger if exists guard_day_key on public.attendance_logs;
create trigger guard_day_key before insert on public.attendance_logs
  for each row execute function public.guard_day_key();
commit;
