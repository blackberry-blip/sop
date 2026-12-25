-- ============================================================================
-- Migration: Owner Dashboard, Multiple Managers, Outlet Scoping,
--            Owner->Manager Tasks, and Worker Preferred Language
-- Idempotent: Safe to run multiple times in Supabase SQL Editor.
-- ============================================================================

-- 1. Add assigned outlet IDs (for multiple managers scoped to specific outlets)
--    and preferred_language (for Worker app multi-language UI) on profiles.
alter table public.profiles
  add column if not exists assigned_outlet_ids uuid[] not null default '{}',
  add column if not exists preferred_language text not null default 'en';

-- 2. Add target_role on sops so Owner->Manager checklists stay cleanly separated
--    from staff SOPs (existing rows default to 'worker').
alter table public.sops
  add column if not exists target_role text not null default 'worker';

-- 3. Helpful indexes for multi-outlet & role filtering.
create index if not exists idx_profiles_restaurant_role
  on public.profiles (restaurant_id, role);

create index if not exists idx_sops_restaurant_target_role
  on public.sops (restaurant_id, target_role);

-- 4. Ensure owners have full parity to read/manage profiles (including managers)
--    in their own restaurant without loosening cross-tenant isolation.
do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'profiles') then
    drop policy if exists "profiles_owner_manage_managers" on public.profiles;
    create policy "profiles_owner_manage_managers"
      on public.profiles
      for all
      to authenticated
      using (
        restaurant_id = (select restaurant_id from public.profiles where id = auth.uid())
        and (
          (select role from public.profiles where id = auth.uid()) = 'owner'
          or id = auth.uid()
        )
      )
      with check (
        restaurant_id = (select restaurant_id from public.profiles where id = auth.uid())
        and (
          (select role from public.profiles where id = auth.uid()) = 'owner'
          or id = auth.uid()
        )
      );
  end if;
end $$;

-- 5. Allow workers to persist their own preferred_language cleanly.
do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'profiles') then
    drop policy if exists "profiles_self_update_lang" on public.profiles;
    create policy "profiles_self_update_lang"
      on public.profiles
      for update
      to authenticated
      using (id = auth.uid())
      with check (id = auth.uid());
  end if;
end $$;

-- 6. Optional: ensure leave_requests allows manager leave requests to be reviewed
--    by the owner of the same restaurant.
do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'leave_requests') then
    drop policy if exists "leave_requests_owner_all" on public.leave_requests;
    create policy "leave_requests_owner_all"
      on public.leave_requests
      for all
      to authenticated
      using (
        restaurant_id = (select restaurant_id from public.profiles where id = auth.uid())
        and (select role from public.profiles where id = auth.uid()) in ('owner', 'manager')
      )
      with check (
        restaurant_id = (select restaurant_id from public.profiles where id = auth.uid())
        and (select role from public.profiles where id = auth.uid()) in ('owner', 'manager')
      );
  end if;
end $$;

notify pgrst, 'reload schema';
