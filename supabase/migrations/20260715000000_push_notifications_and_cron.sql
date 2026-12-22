-- ============================================================================
-- SOP-Fast: Web Push Notifications, Reminder Preferences & Scheduled Job Log
-- Additive, idempotent migration. Safe to run on top of existing schema.
-- ============================================================================

-- 1. Ensure sops.due_time exists on the server so scheduled jobs can read it
alter table public.sops add column if not exists due_time text;

-- 2. Device Web Push subscriptions (one row per browser/device endpoint)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  platform text,
  user_agent text,
  enabled boolean not null default true,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_idx
  on public.push_subscriptions(user_id)
  where enabled = true;

create index if not exists push_subscriptions_restaurant_idx
  on public.push_subscriptions(restaurant_id)
  where enabled = true;

-- 3. Per-user notification preferences & timezone for accurate local reminders
create table if not exists public.notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  push_enabled boolean not null default true,
  task_reminders boolean not null default true,
  overdue_alerts boolean not null default true,
  notice_alerts boolean not null default true,
  reminder_minutes_before integer not null default 15
    check (reminder_minutes_before between 5 and 180),
  timezone text not null default 'UTC',
  updated_at timestamptz not null default now()
);

-- 4. Server-written dispatch log (prevents duplicate reminders & overdue alerts)
create table if not exists public.notification_dispatch_log (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  sop_id uuid references public.sops(id) on delete set null,
  kind text not null check (kind in ('task_reminder', 'task_overdue', 'manager_overdue', 'notice', 'test')),
  day_key text not null,
  dedupe_key text not null unique,
  title text not null,
  body text not null,
  delivered_count integer not null default 0,
  failed_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists notification_dispatch_log_rest_idx
  on public.notification_dispatch_log(restaurant_id, created_at desc);

-- 5. Enable Row Level Security
alter table public.push_subscriptions enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.notification_dispatch_log enable row level security;

-- push_subscriptions: users manage only their own devices inside their restaurant
drop policy if exists "push_subs_select_own" on public.push_subscriptions;
create policy "push_subs_select_own" on public.push_subscriptions
  for select using (auth.uid() = user_id);

drop policy if exists "push_subs_insert_own" on public.push_subscriptions;
create policy "push_subs_insert_own" on public.push_subscriptions
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.restaurant_id = push_subscriptions.restaurant_id
    )
  );

drop policy if exists "push_subs_update_own" on public.push_subscriptions;
create policy "push_subs_update_own" on public.push_subscriptions
  for update using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.restaurant_id = push_subscriptions.restaurant_id
    )
  );

drop policy if exists "push_subs_delete_own" on public.push_subscriptions;
create policy "push_subs_delete_own" on public.push_subscriptions
  for delete using (auth.uid() = user_id);

-- notification_preferences: users read/write only their own row inside their restaurant
drop policy if exists "notif_prefs_select_own" on public.notification_preferences;
create policy "notif_prefs_select_own" on public.notification_preferences
  for select using (auth.uid() = user_id);

drop policy if exists "notif_prefs_insert_own" on public.notification_preferences;
create policy "notif_prefs_insert_own" on public.notification_preferences
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.restaurant_id = notification_preferences.restaurant_id
    )
  );

drop policy if exists "notif_prefs_update_own" on public.notification_preferences;
create policy "notif_prefs_update_own" on public.notification_preferences
  for update using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.restaurant_id = notification_preferences.restaurant_id
    )
  );

-- notification_dispatch_log: read-only for owner/self; writes reserved for service role
drop policy if exists "notif_log_select_scoped" on public.notification_dispatch_log;
create policy "notif_log_select_scoped" on public.notification_dispatch_log
  for select using (
    auth.uid() = user_id
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.restaurant_id = notification_dispatch_log.restaurant_id
        and p.role in ('owner', 'manager')
    )
  );

-- ============================================================================
-- 6. Scheduled Cron Job Setup (run AFTER deploying run-notifications function
--    and adding secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT,
--    CRON_SECRET).
--
--    In Supabase Dashboard -> Database -> Extensions, enable `pg_cron` and `pg_net`.
--    Then run the SQL below once (replacing <PROJECT_REF> and <CRON_SECRET> or
--    storing them in Supabase Vault):
--
--    select vault.create_secret(
--      'https://<PROJECT_REF>.supabase.co/functions/v1/run-notifications',
--      'sop_fast_notifications_url'
--    );
--    select vault.create_secret(
--      '<CRON_SECRET>',
--      'sop_fast_cron_secret'
--    );
--
--    select cron.schedule(
--      'sop-fast-run-notifications',
--      '*/5 * * * *',
--      $$
--      select net.http_post(
--        url := (select decrypted_secret from vault.decrypted_secrets where name = 'sop_fast_notifications_url'),
--        headers := jsonb_build_object(
--          'Content-Type', 'application/json',
--          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'sop_fast_cron_secret')
--        ),
--        body := '{}'::jsonb
--      );
--      $$
--    );
-- ============================================================================
