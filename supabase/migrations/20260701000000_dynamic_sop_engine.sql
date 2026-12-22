-- ============================================================================
-- SOP-Fast: Additive Dynamic SOP & Operations Engine Schema
-- Non-destructive, self-contained & idempotent upgrade extending existing tables.
-- Safe to run directly even if 20260605000000_outlets_attendance_and_reviews.sql
-- has not been run yet.
-- ============================================================================

-- 0. Ensure prerequisite helper functions, outlets, attendance & review columns exist
create or replace function public.current_restaurant_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select restaurant_id from public.profiles where id = auth.uid()
$$;

create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = auth.uid()
$$;

revoke execute on function public.current_restaurant_id() from public, anon;
revoke execute on function public.current_user_role() from public, anon;
grant execute on function public.current_restaurant_id() to authenticated;
grant execute on function public.current_user_role() to authenticated;

create table if not exists public.outlets (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  address text,
  lat double precision,
  lng double precision,
  radius_meters integer not null default 150,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.attendance_logs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  outlet_id uuid references public.outlets(id) on delete set null,
  worker_id uuid not null references public.profiles(id) on delete cascade,
  day_key text not null,
  checked_in_at timestamptz not null default now(),
  checked_out_at timestamptz,
  lat double precision,
  lng double precision,
  distance_meters integer,
  method text not null default 'qr',
  unique (worker_id, day_key)
);

alter table public.attendance_logs add column if not exists checked_out_at timestamptz;

alter table public.profiles add column if not exists outlet_id uuid references public.outlets(id) on delete set null;
alter table public.profiles add column if not exists work_hours numeric;
alter table public.sops add column if not exists outlet_id uuid references public.outlets(id) on delete set null;

do $$
begin
  if to_regclass('public.notices') is not null then
    alter table public.notices add column if not exists outlet_id uuid references public.outlets(id) on delete set null;
  end if;
  if to_regclass('public.holidays') is not null then
    alter table public.holidays add column if not exists outlet_id uuid references public.outlets(id) on delete set null;
  end if;
  if to_regclass('public.queries') is not null then
    alter table public.queries add column if not exists outlet_id uuid references public.outlets(id) on delete set null;
  end if;
end $$;

alter table public.completions add column if not exists review_status text;
alter table public.completions add column if not exists review_reason text;
alter table public.completions add column if not exists reviewed_by uuid references public.profiles(id) on delete set null;
alter table public.completions add column if not exists reviewed_at timestamptz;

alter table public.outlets enable row level security;
alter table public.attendance_logs enable row level security;

drop policy if exists "outlets_read_restaurant" on public.outlets;
create policy "outlets_read_restaurant" on public.outlets
  for select using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.restaurant_id = outlets.restaurant_id
    )
  );

drop policy if exists "outlets_manage_manager" on public.outlets;
create policy "outlets_manage_manager" on public.outlets
  for all using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.restaurant_id = outlets.restaurant_id
        and p.role in ('owner', 'manager')
    )
  );

drop policy if exists "attendance_read_restaurant" on public.attendance_logs;
create policy "attendance_read_restaurant" on public.attendance_logs
  for select using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.restaurant_id = attendance_logs.restaurant_id
    )
  );

drop policy if exists "attendance_insert_self" on public.attendance_logs;
create policy "attendance_insert_self" on public.attendance_logs
  for insert with check (worker_id = auth.uid());

drop policy if exists "attendance_update_self" on public.attendance_logs;
create policy "attendance_update_self" on public.attendance_logs
  for update using (worker_id = auth.uid())
  with check (worker_id = auth.uid());

-- 1. Expand profile roles to support distinct 'owner', 'manager', and 'worker' tiers
do $$
declare
  c_rec record;
begin
  for c_rec in
    select conname
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.profiles drop constraint %I', c_rec.conname);
  end loop;
end $$;

alter table public.profiles
  add constraint profiles_role_check check (role in ('owner', 'manager', 'worker'));

-- 2. Manager-to-outlet scoping (owners see all outlets under their business)
create table if not exists public.manager_outlets (
  manager_id uuid not null references public.profiles(id) on delete cascade,
  outlet_id uuid not null references public.outlets(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key (manager_id, outlet_id)
);

-- 3. Dynamic departments, roles, and multi-role employee assignments
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  outlet_id uuid references public.outlets(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (restaurant_id, name)
);

create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  department_id uuid references public.departments(id) on delete set null,
  name text not null,
  description text,
  created_at timestamptz not null default now(),
  unique (restaurant_id, name)
);

create table if not exists public.employee_roles (
  employee_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key (employee_id, role_id)
);

-- 4. Additive metadata columns on existing sops & completions tables
alter table public.sops add column if not exists category text;
alter table public.sops add column if not exists verification_mode text not null default 'manager_approval';
alter table public.sops add column if not exists priority text not null default 'normal';
alter table public.sops add column if not exists schedule_trigger text;
alter table public.sops add column if not exists current_version integer not null default 1;
alter table public.sops add column if not exists is_template boolean not null default false;

alter table public.completions add column if not exists sop_version_id uuid;
alter table public.completions add column if not exists task_status text;
alter table public.completions add column if not exists outlet_id uuid references public.outlets(id) on delete set null;

-- 5. Reusable SOP templates & immutable versioned SOP definitions
create table if not exists public.sop_templates (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  business_type text,
  department_name text,
  category text,
  title text not null,
  description text,
  steps jsonb not null default '[]'::jsonb,
  verification_mode text not null default 'manager_approval',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sop_versions (
  id uuid primary key default gen_random_uuid(),
  sop_id uuid not null references public.sops(id) on delete cascade,
  version_number integer not null default 1,
  status text not null default 'published' check (status in ('draft', 'published', 'archived')),
  origin text not null default 'manual' check (origin in ('manual', 'template', 'ai_draft')),
  title text not null,
  description text,
  category text,
  verification_mode text not null default 'manager_approval',
  priority text not null default 'normal',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (sop_id, version_number)
);

create table if not exists public.sop_steps (
  id uuid primary key default gen_random_uuid(),
  sop_version_id uuid not null references public.sop_versions(id) on delete cascade,
  step_key text not null,
  position integer not null default 0,
  step_type text not null,
  label text not null,
  instructions text,
  expected_outcome text,
  is_required boolean not null default true,
  require_evidence boolean not null default false,
  verification_mode text,
  config jsonb not null default '{}'::jsonb,
  reference_media jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists sop_steps_version_idx on public.sop_steps(sop_version_id, position);

-- 6. Task schedules (12 trigger modes with idempotency protection) & workflow dependencies
create table if not exists public.task_schedules (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  sop_id uuid not null references public.sops(id) on delete cascade,
  outlet_id uuid references public.outlets(id) on delete cascade,
  trigger_type text not null check (trigger_type in (
    'once', 'daily', 'weekly', 'monthly',
    'on_check_in', 'on_shift_start', 'before_open',
    'interval', 'before_close', 'shift_handover',
    'event', 'manual'
  )),
  target_type text not null default 'employee' check (target_type in ('department', 'role', 'employee', 'shift', 'outlet')),
  target_id text,
  due_time time,
  window_minutes integer,
  interval_minutes integer,
  reminder_minutes integer,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  days_of_week integer[],
  day_of_month integer,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.task_dependencies (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  sop_id uuid not null references public.sops(id) on delete cascade,
  depends_on_sop_id uuid not null references public.sops(id) on delete cascade,
  depends_on_step_key text,
  require_approval boolean not null default false,
  created_at timestamptz not null default now(),
  unique (sop_id, depends_on_sop_id)
);

-- 7. Normalized execution records: task instances, step responses, evidence, approvals
create table if not exists public.task_instances (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  outlet_id uuid references public.outlets(id) on delete set null,
  sop_id uuid not null references public.sops(id) on delete cascade,
  sop_version_id uuid references public.sop_versions(id) on delete set null,
  schedule_id uuid references public.task_schedules(id) on delete set null,
  assignee_id uuid references public.profiles(id) on delete set null,
  role_id uuid references public.roles(id) on delete set null,
  department_id uuid references public.departments(id) on delete set null,
  window_key text not null,
  status text not null default 'not_started' check (status in (
    'not_started', 'in_progress', 'submitted', 'approved', 'rejected', 'overdue', 'cancelled'
  )),
  priority text not null default 'normal',
  due_at timestamptz,
  started_at timestamptz,
  submitted_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (sop_id, assignee_id, window_key)
);

create index if not exists task_instances_restaurant_idx on public.task_instances(restaurant_id, status);
create index if not exists task_instances_assignee_idx on public.task_instances(assignee_id, window_key);

create table if not exists public.task_responses (
  id uuid primary key default gen_random_uuid(),
  task_instance_id uuid references public.task_instances(id) on delete cascade,
  completion_id uuid references public.completions(id) on delete cascade,
  step_key text not null,
  step_type text not null,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'completed', 'flagged', 'awaiting_approval', 'approved', 'rejected')),
  value jsonb not null default '{}'::jsonb,
  responded_by uuid references public.profiles(id) on delete set null,
  responded_at timestamptz not null default now()
);

create table if not exists public.task_evidence (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  task_instance_id uuid references public.task_instances(id) on delete cascade,
  completion_id uuid references public.completions(id) on delete cascade,
  step_key text not null,
  evidence_type text not null check (evidence_type in ('photo', 'video', 'file', 'signature')),
  storage_bucket text not null default 'sop-evidence',
  storage_path text not null,
  file_name text,
  mime_type text,
  file_size_bytes bigint,
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.task_approvals (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  task_instance_id uuid references public.task_instances(id) on delete cascade,
  completion_id uuid references public.completions(id) on delete cascade,
  step_key text,
  action text not null check (action in ('approved', 'rejected', 'correction_requested')),
  reason text,
  comment text,
  acted_by uuid references public.profiles(id) on delete set null,
  acted_at timestamptz not null default now()
);

-- 8. Role-aware & outlet-aware notifications + immutable activity logs
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  outlet_id uuid references public.outlets(id) on delete set null,
  recipient_id uuid references public.profiles(id) on delete cascade,
  recipient_role text,
  category text not null check (category in (
    'assignment', 'deadline', 'overdue', 'rejection', 'approval_request', 'approval', 'announcement'
  )),
  title text not null,
  body text,
  entity_type text,
  entity_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_recipient_idx on public.notifications(recipient_id, read_at);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  outlet_id uuid references public.outlets(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists activity_logs_restaurant_idx on public.activity_logs(restaurant_id, created_at desc);

-- ============================================================================
-- RLS HELPER FUNCTIONS (Owner has business-wide access; Manager is outlet-scoped)
-- ============================================================================
create or replace function public.is_manager_or_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('owner', 'manager')
  );
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'owner'
  );
$$;

create or replace function public.can_manage_outlet(target_outlet_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and (
        p.role = 'owner'
        or (
          p.role = 'manager'
          and (
            target_outlet_id is null
            or not exists (select 1 from public.manager_outlets mo where mo.manager_id = p.id)
            or exists (
              select 1 from public.manager_outlets mo
              where mo.manager_id = p.id and mo.outlet_id = target_outlet_id
            )
          )
        )
      )
  );
$$;

-- Enable RLS across all new tables
alter table public.manager_outlets enable row level security;
alter table public.departments enable row level security;
alter table public.roles enable row level security;
alter table public.employee_roles enable row level security;
alter table public.sop_templates enable row level security;
alter table public.sop_versions enable row level security;
alter table public.sop_steps enable row level security;
alter table public.task_schedules enable row level security;
alter table public.task_dependencies enable row level security;
alter table public.task_instances enable row level security;
alter table public.task_responses enable row level security;
alter table public.task_evidence enable row level security;
alter table public.task_approvals enable row level security;
alter table public.notifications enable row level security;
alter table public.activity_logs enable row level security;

-- Read/manage policies scoped by business & role
drop policy if exists "manager_outlets_read" on public.manager_outlets;
create policy "manager_outlets_read" on public.manager_outlets
  for select using (manager_id = auth.uid() or public.is_owner());

drop policy if exists "manager_outlets_owner_manage" on public.manager_outlets;
create policy "manager_outlets_owner_manage" on public.manager_outlets
  for all using (public.is_owner());

drop policy if exists "departments_read_biz" on public.departments;
create policy "departments_read_biz" on public.departments
  for select using (restaurant_id = public.current_restaurant_id());

drop policy if exists "departments_manage" on public.departments;
create policy "departments_manage" on public.departments
  for all using (restaurant_id = public.current_restaurant_id() and public.is_manager_or_owner());

drop policy if exists "roles_read_biz" on public.roles;
create policy "roles_read_biz" on public.roles
  for select using (restaurant_id = public.current_restaurant_id());

drop policy if exists "roles_manage" on public.roles;
create policy "roles_manage" on public.roles
  for all using (restaurant_id = public.current_restaurant_id() and public.is_manager_or_owner());

drop policy if exists "employee_roles_read_biz" on public.employee_roles;
create policy "employee_roles_read_biz" on public.employee_roles
  for select using (
    employee_id = auth.uid()
    or (
      public.is_manager_or_owner()
      and exists (
        select 1 from public.profiles p
        where p.id = employee_roles.employee_id and p.restaurant_id = public.current_restaurant_id()
      )
    )
  );

drop policy if exists "employee_roles_manage" on public.employee_roles;
create policy "employee_roles_manage" on public.employee_roles
  for all using (public.is_manager_or_owner());

drop policy if exists "sop_templates_read_biz" on public.sop_templates;
create policy "sop_templates_read_biz" on public.sop_templates
  for select using (restaurant_id = public.current_restaurant_id());

drop policy if exists "sop_templates_manage" on public.sop_templates;
create policy "sop_templates_manage" on public.sop_templates
  for all using (restaurant_id = public.current_restaurant_id() and public.is_manager_or_owner());

drop policy if exists "sop_versions_read_biz" on public.sop_versions;
create policy "sop_versions_read_biz" on public.sop_versions
  for select using (
    exists (select 1 from public.sops s where s.id = sop_versions.sop_id and s.restaurant_id = public.current_restaurant_id())
  );

drop policy if exists "sop_versions_manage" on public.sop_versions;
create policy "sop_versions_manage" on public.sop_versions
  for all using (
    public.is_manager_or_owner()
    and exists (select 1 from public.sops s where s.id = sop_versions.sop_id and s.restaurant_id = public.current_restaurant_id() and public.can_manage_outlet(s.outlet_id))
  );

drop policy if exists "sop_steps_read_biz" on public.sop_steps;
create policy "sop_steps_read_biz" on public.sop_steps
  for select using (
    exists (
      select 1 from public.sop_versions v
      join public.sops s on s.id = v.sop_id
      where v.id = sop_steps.sop_version_id and s.restaurant_id = public.current_restaurant_id()
    )
  );

drop policy if exists "sop_steps_manage" on public.sop_steps;
create policy "sop_steps_manage" on public.sop_steps
  for all using (
    public.is_manager_or_owner()
    and exists (
      select 1 from public.sop_versions v
      join public.sops s on s.id = v.sop_id
      where v.id = sop_steps.sop_version_id and s.restaurant_id = public.current_restaurant_id()
    )
  );

drop policy if exists "task_schedules_manage" on public.task_schedules;
create policy "task_schedules_manage" on public.task_schedules
  for all using (restaurant_id = public.current_restaurant_id() and public.is_manager_or_owner() and public.can_manage_outlet(outlet_id));

drop policy if exists "task_schedules_read" on public.task_schedules;
create policy "task_schedules_read" on public.task_schedules
  for select using (restaurant_id = public.current_restaurant_id());

drop policy if exists "task_dependencies_read" on public.task_dependencies;
create policy "task_dependencies_read" on public.task_dependencies
  for select using (restaurant_id = public.current_restaurant_id());

drop policy if exists "task_dependencies_manage" on public.task_dependencies;
create policy "task_dependencies_manage" on public.task_dependencies
  for all using (restaurant_id = public.current_restaurant_id() and public.is_manager_or_owner());

drop policy if exists "task_instances_read" on public.task_instances;
create policy "task_instances_read" on public.task_instances
  for select using (
    assignee_id = auth.uid()
    or (restaurant_id = public.current_restaurant_id() and public.is_manager_or_owner() and public.can_manage_outlet(outlet_id))
  );

drop policy if exists "task_instances_write_self_or_mgr" on public.task_instances;
create policy "task_instances_write_self_or_mgr" on public.task_instances
  for all using (
    assignee_id = auth.uid()
    or (restaurant_id = public.current_restaurant_id() and public.is_manager_or_owner() and public.can_manage_outlet(outlet_id))
  );

drop policy if exists "task_responses_rw" on public.task_responses;
create policy "task_responses_rw" on public.task_responses
  for all using (responded_by = auth.uid() or public.is_manager_or_owner());

drop policy if exists "task_evidence_read" on public.task_evidence;
create policy "task_evidence_read" on public.task_evidence
  for select using (
    uploaded_by = auth.uid()
    or (restaurant_id = public.current_restaurant_id() and public.is_manager_or_owner())
  );

drop policy if exists "task_evidence_insert" on public.task_evidence;
create policy "task_evidence_insert" on public.task_evidence
  for insert with check (uploaded_by = auth.uid() and restaurant_id = public.current_restaurant_id());

drop policy if exists "task_approvals_read" on public.task_approvals;
create policy "task_approvals_read" on public.task_approvals
  for select using (restaurant_id = public.current_restaurant_id());

drop policy if exists "task_approvals_insert_mgr" on public.task_approvals;
create policy "task_approvals_insert_mgr" on public.task_approvals
  for insert with check (restaurant_id = public.current_restaurant_id() and public.is_manager_or_owner());

drop policy if exists "notifications_read_self" on public.notifications;
create policy "notifications_read_self" on public.notifications
  for select using (
    recipient_id = auth.uid()
    or (restaurant_id = public.current_restaurant_id() and recipient_role = public.current_user_role())
  );

drop policy if exists "notifications_insert_biz" on public.notifications;
create policy "notifications_insert_biz" on public.notifications
  for insert with check (restaurant_id = public.current_restaurant_id());

drop policy if exists "notifications_update_self" on public.notifications;
create policy "notifications_update_self" on public.notifications
  for update using (recipient_id = auth.uid());

drop policy if exists "activity_logs_read_mgr" on public.activity_logs;
create policy "activity_logs_read_mgr" on public.activity_logs
  for select using (restaurant_id = public.current_restaurant_id() and public.is_manager_or_owner());

drop policy if exists "activity_logs_insert_biz" on public.activity_logs;
create policy "activity_logs_insert_biz" on public.activity_logs
  for insert with check (restaurant_id = public.current_restaurant_id() and actor_id = auth.uid());

-- Private storage bucket for photos, videos, documents, signatures, and reference attachments
insert into storage.buckets (id, name, public)
values ('sop-evidence', 'sop-evidence', false)
on conflict (id) do nothing;

drop policy if exists "evidence_upload_self" on storage.objects;
create policy "evidence_upload_self"
  on storage.objects for insert
  with check (
    bucket_id = 'sop-evidence'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "evidence_read_self_or_mgr" on storage.objects;
create policy "evidence_read_self_or_mgr"
  on storage.objects for select
  using (
    bucket_id = 'sop-evidence'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or (
        public.is_manager_or_owner()
        and exists (
          select 1 from public.profiles p
          where p.id::text = (storage.foldername(name))[1]
            and p.restaurant_id = public.current_restaurant_id()
        )
      )
    )
  );

-- Allow owners full access on existing manager-gated policies for completions & sops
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
  );

notify pgrst, 'reload schema';
