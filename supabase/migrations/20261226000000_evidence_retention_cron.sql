-- ============================================================================
-- SOP-Fast: 3-Day Staff SOP Evidence Retention Helpers & Nightly Cron Setup
-- ============================================================================
-- Deletes ONLY staff-uploaded SOP evidence (photos, videos, and signatures)
-- older than 3 days from `sop-evidence` and `sop-photos`, plus matching
-- `task_evidence` rows and evidence keys inside `completions.step_completions`.
--
-- NEVER touches:
--   - `profiles` table (`avatar_url`, `photo_url`, or any profile images)
--   - SOP Builder reference files (`*/refs/*` in `sop-evidence`)
--   - Any other bucket or non-evidence document file (`evidence_type = 'file'`)
-- ============================================================================

-- 1. Service-role-only helper: find completion rows older than cutoff that
--    still contain photo, video, or signature keys in `step_completions`.
create or replace function public.list_expired_completions_with_evidence(
  p_cutoff timestamptz,
  p_limit integer default 200
)
returns table (
  id uuid,
  step_completions jsonb
)
language sql
security definer
set search_path = public, pg_temp
as $$
  select c.id, c.step_completions
  from public.completions c
  where coalesce(c.completed_at, c.updated_at, c.created_at) < p_cutoff
    and c.step_completions is not null
    and jsonb_typeof(c.step_completions) = 'object'
    and exists (
      select 1
      from jsonb_each(c.step_completions) as s(step_key, step_val)
      where jsonb_typeof(s.step_val) = 'object'
        and (
          s.step_val ? 'photo_url'
          or s.step_val ? 'photo_path'
          or s.step_val ? 'photo_urls'
          or s.step_val ? 'photo_paths'
          or s.step_val ? 'photos'
          or s.step_val ? 'video_url'
          or s.step_val ? 'video_path'
          or s.step_val ? 'signature_data'
          or s.step_val ? 'signature_url'
          or s.step_val ? 'signature_path'
        )
    )
  order by coalesce(c.completed_at, c.updated_at, c.created_at) asc
  limit greatest(1, least(coalesce(p_limit, 200), 1000));
$$;

revoke all on function public.list_expired_completions_with_evidence(timestamptz, integer)
  from public, anon, authenticated;
grant execute on function public.list_expired_completions_with_evidence(timestamptz, integer)
  to service_role;

-- 2. Service-role-only helper: find expired staff SOP media objects in
--    `sop-evidence` and `sop-photos` (including any orphaned files).
--    Strictly excludes `refs`, `avatar`, and `profile` paths.
create or replace function public.list_expired_sop_evidence_objects(
  p_cutoff timestamptz,
  p_limit integer default 200
)
returns table (
  bucket_id text,
  name text,
  created_at timestamptz
)
language sql
security definer
set search_path = public, storage, pg_temp
as $$
  select o.bucket_id, o.name, o.created_at
  from storage.objects o
  where o.bucket_id in ('sop-evidence', 'sop-photos')
    and o.created_at < p_cutoff
    -- Never touch SOP Builder reference files or any avatar/profile path
    and o.name !~* '(^|/)(refs|avatar|avatars|profile|profiles)(/|$)'
    and (
      -- Legacy/fallback photo bucket stores only staff SOP photos
      o.bucket_id = 'sop-photos'
      or (
        -- In `sop-evidence`, delete ONLY staff photos, videos, and signatures
        o.bucket_id = 'sop-evidence'
        and (
          o.name ~* '-(photo|video|signature)\.[a-z0-9]+$'
          or coalesce(o.metadata->>'mimetype', '') ~* '^(image|video)/'
        )
      )
    )
  order by o.created_at asc
  limit greatest(1, least(coalesce(p_limit, 200), 1000));
$$;

revoke all on function public.list_expired_sop_evidence_objects(timestamptz, integer)
  from public, anon, authenticated;
grant execute on function public.list_expired_sop_evidence_objects(timestamptz, integer)
  to service_role;

-- 3. Helpful index for fast nightly cleanup queries on `task_evidence`.
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'task_evidence'
  ) then
    create index if not exists task_evidence_retention_idx
      on public.task_evidence(created_at)
      where evidence_type in ('photo', 'video', 'signature');
  end if;
end $$;

-- 4. Optional auto-schedule via pg_cron + pg_net (runs nightly at 3:00 AM IST / 21:30 UTC)
--    If pg_cron, pg_net, and Vault secrets are already configured, this schedules
--    the job automatically. Otherwise, follow the SQL snippet below after deploy.
do $$
declare
  v_url text;
  v_secret text;
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net')
     and exists (select 1 from information_schema.views where table_schema = 'vault' and table_name = 'decrypted_secrets')
  then
    select decrypted_secret into v_url
      from vault.decrypted_secrets
      where name = 'sop_fast_cleanup_evidence_url'
      limit 1;

    select decrypted_secret into v_secret
      from vault.decrypted_secrets
      where name = 'sop_fast_cron_secret'
      limit 1;

    if v_url is not null and v_secret is not null then
      perform cron.unschedule('sop-fast-cleanup-old-evidence')
        where exists (
          select 1 from cron.job where jobname = 'sop-fast-cleanup-old-evidence'
        );

      perform cron.schedule(
        'sop-fast-cleanup-old-evidence',
        '30 21 * * *', -- 21:30 UTC = 3:00 AM IST daily
        $job$
        select net.http_post(
          url := (select decrypted_secret from vault.decrypted_secrets where name = 'sop_fast_cleanup_evidence_url'),
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'sop_fast_cron_secret')
          ),
          body := '{"retentionDays":3}'::jsonb
        );
        $job$
      );
      raise notice 'Scheduled pg_cron job: sop-fast-cleanup-old-evidence (daily 21:30 UTC / 3:00 AM IST).';
    else
      raise notice 'Vault secrets sop_fast_cleanup_evidence_url / sop_fast_cron_secret not set yet; skipped cron.schedule.';
    end if;
  else
    raise notice 'pg_cron, pg_net, or vault not enabled yet; skipped automatic cron.schedule.';
  end if;
end $$;

-- ============================================================================
-- Manual Cron Setup (run once in Supabase SQL Editor after deploying the
-- `cleanup-old-evidence` Edge Function and setting CRON_SECRET):
--
--   select vault.create_secret(
--     'https://<PROJECT_REF>.supabase.co/functions/v1/cleanup-old-evidence',
--     'sop_fast_cleanup_evidence_url'
--   );
--
--   -- Reuse existing `sop_fast_cron_secret` if already created for run-notifications.
--   -- Otherwise create it once:
--   -- select vault.create_secret('<CRON_SECRET>', 'sop_fast_cron_secret');
--
--   select cron.schedule(
--     'sop-fast-cleanup-old-evidence',
--     '30 21 * * *', -- 21:30 UTC = 3:00 AM IST daily
--     $$
--     select net.http_post(
--       url := (select decrypted_secret from vault.decrypted_secrets where name = 'sop_fast_cleanup_evidence_url'),
--       headers := jsonb_build_object(
--         'Content-Type', 'application/json',
--         'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'sop_fast_cron_secret')
--       ),
--       body := '{"retentionDays":3}'::jsonb
--     );
--     $$
--   );
-- ============================================================================
