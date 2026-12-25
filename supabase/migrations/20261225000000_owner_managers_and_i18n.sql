-- ============================================================================
-- Migration (FIXED): Owner Dashboard, Multiple Managers, Outlet Scoping,
--            Owner->Manager Tasks, Worker Language, & Recursion-Free RLS
-- Idempotent: Safe to run multiple times in Supabase SQL Editor.
-- ============================================================================

-- 1. Ensure SECURITY DEFINER helper functions exist (prevents RLS recursion!)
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

-- 2. Add new columns safely
alter table public.profiles
  add column if not exists assigned_outlet_ids uuid[] not null default '{}',
  add column if not exists preferred_language text not null default 'en';

alter table public.sops
  add column if not exists target_role text not null default 'worker';

create index if not exists idx_profiles_restaurant_role
  on public.profiles (restaurant_id, role);

create index if not exists idx_sops_restaurant_target_role
  on public.sops (restaurant_id, target_role);

-- 3. Ensure role check constraint allows 'owner', 'manager', 'worker', 'super_admin'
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
  alter table public.profiles
    add constraint profiles_role_check
    check (role in ('super_admin', 'owner', 'manager', 'worker'));
end $$;

-- 4. DROP the previous recursive policies immediately
drop policy if exists "profiles_owner_manage_managers" on public.profiles;
drop policy if exists "profiles_self_update_lang" on public.profiles;
drop policy if exists "profiles_self_update_safe" on public.profiles;
drop policy if exists "profiles_self_read" on public.profiles;
drop policy if exists "profiles_owner_manage_all" on public.profiles;
drop policy if exists "members can read profiles in their restaurant" on public.profiles;
drop policy if exists "managers can create workers in their restaurant" on public.profiles;
drop policy if exists "managers can update workers in their restaurant" on public.profiles;
drop policy if exists "managers can delete workers in their restaurant" on public.profiles;

-- 5. Clean, RECURSION-FREE policies on public.profiles
-- Everyone can always read their own profile (even during role changes)
create policy "profiles_self_read"
  on public.profiles
  for select
  to authenticated
  using (
    id = auth.uid()
    or restaurant_id = public.current_restaurant_id()
  );

-- Users can update their own safe fields (e.g. preferred_language) without changing role/org
create policy "profiles_self_update_safe"
  on public.profiles
  for update
  to authenticated
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = public.current_user_role()
    and restaurant_id = public.current_restaurant_id()
  );

-- Managers can insert/update/delete ONLY worker profiles in their restaurant
create policy "managers can create workers in their restaurant"
  on public.profiles
  for insert
  to authenticated
  with check (
    public.current_user_role() in ('owner', 'manager')
    and restaurant_id = public.current_restaurant_id()
    and (
      role = 'worker'
      or (public.current_user_role() = 'owner' and role = 'manager')
    )
  );

create policy "managers can update workers in their restaurant"
  on public.profiles
  for update
  to authenticated
  using (
    public.current_user_role() in ('owner', 'manager')
    and restaurant_id = public.current_restaurant_id()
    and (
      role = 'worker'
      or (public.current_user_role() = 'owner' and role = 'manager')
    )
  )
  with check (
    public.current_user_role() in ('owner', 'manager')
    and restaurant_id = public.current_restaurant_id()
    and (
      role = 'worker'
      or (public.current_user_role() = 'owner' and role = 'manager')
    )
  );

create policy "managers can delete workers in their restaurant"
  on public.profiles
  for delete
  to authenticated
  using (
    public.current_user_role() in ('owner', 'manager')
    and restaurant_id = public.current_restaurant_id()
    and (
      role = 'worker'
      or (public.current_user_role() = 'owner' and role = 'manager')
    )
  );

-- 6. Grant owners full parity with managers on sops, sop_assignments, completions & leave_requests
drop policy if exists "managers can insert sops" on public.sops;
drop policy if exists "managers can update sops" on public.sops;
drop policy if exists "managers can delete sops" on public.sops;

create policy "managers can insert sops"
  on public.sops for insert to authenticated
  with check (
    public.current_user_role() in ('owner', 'manager')
    and restaurant_id = public.current_restaurant_id()
  );

create policy "managers can update sops"
  on public.sops for update to authenticated
  using (
    public.current_user_role() in ('owner', 'manager')
    and restaurant_id = public.current_restaurant_id()
  );

create policy "managers can delete sops"
  on public.sops for delete to authenticated
  using (
    public.current_user_role() in ('owner', 'manager')
    and restaurant_id = public.current_restaurant_id()
  );

drop policy if exists "managers can manage assignments" on public.sop_assignments;
create policy "managers can manage assignments"
  on public.sop_assignments for all to authenticated
  using (
    public.current_user_role() in ('owner', 'manager')
    and exists (
      select 1 from public.sops
      where sops.id = sop_assignments.sop_id
        and sops.restaurant_id = public.current_restaurant_id()
    )
  )
  with check (
    public.current_user_role() in ('owner', 'manager')
    and exists (
      select 1 from public.sops
      where sops.id = sop_assignments.sop_id
        and sops.restaurant_id = public.current_restaurant_id()
    )
  );

drop policy if exists "workers can read their completions" on public.completions;
create policy "workers can read their completions"
  on public.completions for select to authenticated
  using (
    worker_id = auth.uid()
    or (
      public.current_user_role() in ('owner', 'manager')
      and exists (
        select 1 from public.profiles
        where profiles.id = completions.worker_id
          and profiles.restaurant_id = public.current_restaurant_id()
      )
    )
  );

do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'leave_requests') then
    drop policy if exists "leave_requests_owner_all" on public.leave_requests;
    create policy "leave_requests_owner_all"
      on public.leave_requests
      for all
      to authenticated
      using (
        restaurant_id = public.current_restaurant_id()
        and public.current_user_role() in ('owner', 'manager')
      )
      with check (
        restaurant_id = public.current_restaurant_id()
        and public.current_user_role() in ('owner', 'manager')
      );
  end if;
end $$;

drop policy if exists "managers can read photos from their restaurant" on storage.objects;
create policy "managers can read photos from their restaurant"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'sop-photos'
    and public.current_user_role() in ('owner', 'manager')
    and exists (
      select 1 from public.profiles
      where profiles.id::text = (storage.foldername(name))[1]
        and profiles.restaurant_id = public.current_restaurant_id()
    )
  );

-- 7. Promote the FIRST (earliest created) manager of each organization
--    that does not yet have an 'owner' to role = 'owner'.
--    All existing staff remain role = 'worker' untouched.
--    You can add additional managers later from the Owner Dashboard -> Outlets -> Managers.
with first_managers as (
  select distinct on (p.restaurant_id)
    p.id,
    p.restaurant_id
  from public.profiles p
  where p.role = 'manager'
    and p.restaurant_id is not null
    and not exists (
      select 1 from public.profiles existing_owner
      where existing_owner.restaurant_id = p.restaurant_id
        and existing_owner.role = 'owner'
    )
  order by p.restaurant_id, p.created_at asc nulls last, p.id asc
)
update public.profiles p
set role = 'owner'
from first_managers fm
where p.id = fm.id;

-- 8. Reload PostgREST schema cache
notify pgrst, 'reload schema';
