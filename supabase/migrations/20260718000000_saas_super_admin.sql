-- ============================================================================
-- SOP-Fast: SaaS Super-Admin Console, Plans & Client Duration Management
-- Safe, idempotent migration. Existing organizations default to 'active' so
-- nobody currently using the app is disrupted.
-- ============================================================================

-- 1. SaaS subscription & approval columns on public.restaurants
alter table public.restaurants add column if not exists account_status text default 'active';
alter table public.restaurants add column if not exists plan_tier text default 'growth';
alter table public.restaurants add column if not exists plan_price_inr integer default 1799;
alter table public.restaurants add column if not exists billing_cycle text default 'monthly';
alter table public.restaurants add column if not exists max_outlets integer default 5;
alter table public.restaurants add column if not exists subscription_started_at timestamptz default now();
alter table public.restaurants add column if not exists subscription_ends_at timestamptz;
alter table public.restaurants add column if not exists admin_notes text;
alter table public.restaurants add column if not exists approved_at timestamptz;
alter table public.restaurants add column if not exists approved_by uuid references public.profiles(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'restaurants_account_status_check'
      and conrelid = 'public.restaurants'::regclass
  ) then
    alter table public.restaurants
      add constraint restaurants_account_status_check
      check (account_status in ('pending', 'trial', 'active', 'suspended', 'expired'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'restaurants_plan_tier_check'
      and conrelid = 'public.restaurants'::regclass
  ) then
    alter table public.restaurants
      add constraint restaurants_plan_tier_check
      check (plan_tier in ('starter', 'growth', 'chain', 'custom'));
  end if;
exception when others then
  null;
end $$;

-- 2. Allow 'super_admin' role in profiles alongside owner, manager, worker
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
  check (role in ('super_admin', 'owner', 'manager', 'worker'));

-- 3. Dedicated server-managed platform_admins table
create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  note text,
  created_at timestamptz not null default now()
);

alter table public.platform_admins enable row level security;

drop policy if exists "platform_admins_self_read" on public.platform_admins;
create policy "platform_admins_self_read" on public.platform_admins
  for select using (user_id = auth.uid());

-- Helper to check super-admin safely
create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.platform_admins where user_id = auth.uid()
  ) or exists (
    select 1 from public.profiles where id = auth.uid() and role = 'super_admin'
  );
$$;

revoke execute on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

-- 4. Backfill existing restaurants as active so current clients keep full access
update public.restaurants
set account_status = coalesce(account_status, 'active'),
    plan_tier = coalesce(plan_tier, 'growth'),
    plan_price_inr = coalesce(plan_price_inr, 1799),
    billing_cycle = coalesce(billing_cycle, 'monthly'),
    max_outlets = coalesce(max_outlets, 5),
    subscription_started_at = coalesce(subscription_started_at, created_at, now())
where account_status is null;

-- ============================================================================
-- HOW TO GRANT YOURSELF SUPER-ADMIN ON LIVE SUPABASE (run once in SQL Editor):
-- Replace 9000000005 with your own phone number in profiles:
--
--   insert into public.platform_admins (user_id, note)
--   select id, 'Founder super-admin' from public.profiles where phone = 'YOUR_PHONE'
--   on conflict (user_id) do nothing;
--
-- (Or set role = 'super_admin' on your profile row if you only want /admin.)
-- ============================================================================

notify pgrst, 'reload schema';
