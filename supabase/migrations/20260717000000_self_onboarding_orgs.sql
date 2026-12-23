-- ============================================================================
-- SOP-Fast: Global Self-Onboarding & Multi-Industry Organization Support
-- Safe, idempotent migration extending existing schema without breaking data.
-- ============================================================================

-- 1. Organization metadata columns on restaurants (used as global tenant table)
alter table public.restaurants add column if not exists industry text default 'restaurant';
alter table public.restaurants add column if not exists country text;
alter table public.restaurants add column if not exists timezone text default 'UTC';
alter table public.restaurants add column if not exists currency text default 'USD';
alter table public.restaurants add column if not exists onboarding_completed boolean not null default true;

-- 2. Allow 'owner' role in profiles alongside 'manager' and 'worker'
do $$
declare
  c_name text;
begin
  select con.conname into c_name
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public'
    and rel.relname = 'profiles'
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) ilike '%role%';

  if c_name is not null then
    execute format('alter table public.profiles drop constraint %I', c_name);
  end if;
exception when others then
  null;
end $$;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('owner', 'manager', 'worker'));

-- 3. Ensure owners have full access to manage their organization's records
drop policy if exists "owners can update their restaurant" on public.restaurants;
create policy "owners can update their restaurant" on public.restaurants
  for update using (
    id = public.current_restaurant_id()
    and public.current_user_role() = 'owner'
  )
  with check (
    id = public.current_restaurant_id()
    and public.current_user_role() = 'owner'
  );

drop policy if exists "owners can create staff in their restaurant" on public.profiles;
create policy "owners can create staff in their restaurant" on public.profiles
  for insert with check (
    public.current_user_role() = 'owner'
    and restaurant_id = public.current_restaurant_id()
    and role in ('manager', 'worker')
  );

drop policy if exists "owners can update staff in their restaurant" on public.profiles;
create policy "owners can update staff in their restaurant" on public.profiles
  for update using (
    public.current_user_role() = 'owner'
    and restaurant_id = public.current_restaurant_id()
    and role in ('manager', 'worker')
  );

drop policy if exists "owners can delete staff in their restaurant" on public.profiles;
create policy "owners can delete staff in their restaurant" on public.profiles
  for delete using (
    public.current_user_role() = 'owner'
    and restaurant_id = public.current_restaurant_id()
    and role in ('manager', 'worker')
  );

drop policy if exists "owners can manage sops" on public.sops;
create policy "owners can manage sops" on public.sops
  for all using (
    public.current_user_role() = 'owner'
    and restaurant_id = public.current_restaurant_id()
  )
  with check (
    public.current_user_role() = 'owner'
    and restaurant_id = public.current_restaurant_id()
  );

drop policy if exists "owners can manage assignments" on public.sop_assignments;
create policy "owners can manage assignments" on public.sop_assignments
  for all using (
    public.current_user_role() = 'owner'
    and exists (
      select 1 from public.sops
      where sops.id = sop_assignments.sop_id
        and sops.restaurant_id = public.current_restaurant_id()
    )
  )
  with check (
    public.current_user_role() = 'owner'
    and exists (
      select 1 from public.sops
      where sops.id = sop_assignments.sop_id
        and sops.restaurant_id = public.current_restaurant_id()
    )
  );

notify pgrst, 'reload schema';
