-- Security fixes. Triggers skip trusted server calls (service role / SQL editor: auth.uid() is null).
begin;

-- 1. Completions: only a reviewer can set review fields
create or replace function public.guard_completion() returns trigger
language plpgsql security definer set search_path = public as $$
declare me profiles; w profiles; is_auto boolean; reviewer boolean;
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' then
    new.sop_id := old.sop_id; new.worker_id := old.worker_id; new.day_key := old.day_key;
  end if;
  select * into me from profiles where id = auth.uid();
  select * into w from profiles where id = new.worker_id;
  if not exists (select 1 from sops s where s.id = new.sop_id and s.restaurant_id = w.restaurant_id) then
    raise exception 'Task does not belong to this business';
  end if;
  reviewer := coalesce(me.role in ('owner','manager') and me.restaurant_id = w.restaurant_id
              and (me.id <> new.worker_id or me.role = 'owner'), false);
  select coalesce(s.verification_mode = 'auto', false) into is_auto from sops s where s.id = new.sop_id;

  if reviewer and tg_op = 'UPDATE' then
    if new.review_status is distinct from old.review_status then
      new.reviewed_by := me.id; new.reviewed_at := now();
    end if;
  else
    if new.completed_at is not null and (tg_op = 'INSERT' or old.completed_at is null) then
      new.completed_at := now();
      new.review_status := case when is_auto then 'approved' end;
      new.review_reason := case when is_auto then 'Auto-verified on submission' end;
      new.reviewed_by := null;
      new.reviewed_at := case when is_auto then now() end;
    elsif tg_op = 'INSERT' then
      new.review_status := null; new.review_reason := null; new.reviewed_by := null; new.reviewed_at := null;
    else
      new.review_status := old.review_status; new.review_reason := old.review_reason;
      new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at;
      if new.completed_at is not null then new.completed_at := old.completed_at; end if;
      -- evidence changed after approval, or task reopened: approval no longer counts
      if (old.completed_at is not null and new.completed_at is null)
         or (old.review_status = 'approved' and not is_auto
             and (new.step_completions - '_review') is distinct from (old.step_completions - '_review')) then
        new.review_status := null; new.review_reason := null; new.reviewed_by := null; new.reviewed_at := null;
      end if;
    end if;
  end if;

  -- the app also reads _review from JSON, so rebuild it from the trusted columns
  new.step_completions := coalesce(new.step_completions, '{}'::jsonb) - '_review';
  if new.review_status is not null then
    new.step_completions := new.step_completions || jsonb_build_object('_review', jsonb_build_object(
      'review_status', new.review_status, 'review_reason', new.review_reason,
      'reviewed_by', new.reviewed_by, 'reviewed_at', new.reviewed_at));
  end if;
  return new;
end $$;
drop trigger if exists guard_completion on public.completions;
create trigger guard_completion before insert or update on public.completions
  for each row execute function public.guard_completion();

-- 2. Cross-business leaks
drop policy if exists "task_responses_rw" on public.task_responses;
create policy "task_responses_rw" on public.task_responses for all using (
  (responded_by = auth.uid() or public.is_manager_or_owner()) and (
    exists (select 1 from public.completions c join public.profiles p on p.id = c.worker_id
            where c.id = completion_id and p.restaurant_id = public.current_restaurant_id())
    or exists (select 1 from public.task_instances t
            where t.id = task_instance_id and t.restaurant_id = public.current_restaurant_id())));

drop policy if exists "task_instances_write_self_or_mgr" on public.task_instances;
create policy "task_instances_write_self_or_mgr" on public.task_instances for all
  using (restaurant_id = public.current_restaurant_id() and (assignee_id = auth.uid()
         or (public.is_manager_or_owner() and public.can_manage_outlet(outlet_id))))
  with check (restaurant_id = public.current_restaurant_id() and (assignee_id = auth.uid()
         or (public.is_manager_or_owner() and public.can_manage_outlet(outlet_id))));

-- 3. Attendance: server time, no rewriting history
create or replace function public.guard_attendance() returns trigger
language plpgsql security definer set search_path = public as $$
declare out_at timestamptz;
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    new.restaurant_id := public.current_restaurant_id();
    new.checked_in_at := now(); new.checked_out_at := null;
    return new;
  end if;
  out_at := coalesce(old.checked_out_at, case when new.checked_out_at is not null then now() end);
  new := old; new.checked_out_at := out_at;
  return new;
end $$;
drop trigger if exists guard_attendance on public.attendance_logs;
create trigger guard_attendance before insert or update on public.attendance_logs
  for each row execute function public.guard_attendance();

-- 4. Owners may edit only name, city and logo of their business (no self-upgrades)
create or replace function public.guard_business() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_platform_admin() then return new; end if;
  if (to_jsonb(new) - array['name','city','logo_url','updated_at']) is distinct from (to_jsonb(old) - array['name','city','logo_url','updated_at']) then
    raise exception 'Plan and account fields can only be changed by the platform';
  end if;
  return new;
end $$;
drop trigger if exists guard_business on public.restaurants;
create trigger guard_business before update on public.restaurants
  for each row execute function public.guard_business();

-- Leave: nobody files a pre-approved request or approves their own (owner excepted)
create or replace function public.guard_leave() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.current_user_role() = 'owner' then return new; end if;
  if tg_op = 'INSERT' then
    new.status := 'pending'; new.reviewed_by := null; new.reviewed_at := null; new.manager_reason := null;
  elsif old.worker_id = auth.uid() then
    raise exception 'You cannot review your own leave request';
  else
    new.worker_id := old.worker_id; new.restaurant_id := old.restaurant_id;
  end if;
  return new;
end $$;
drop trigger if exists guard_leave on public.leave_requests;
create trigger guard_leave before insert or update on public.leave_requests
  for each row execute function public.guard_leave();

-- 5. Signup rate limit storage (no policies: server only)
create table if not exists public.signup_attempts (
  id bigint generated always as identity primary key,
  ip text not null, created_at timestamptz not null default now());
alter table public.signup_attempts enable row level security;
commit;
