#!/usr/bin/env bash
set -euo pipefail

# Deploy the 3-day staff SOP evidence cleanup migration + Edge Function.
# Prerequisites:
#   - Supabase CLI installed and logged in (`supabase login`)
#   - Project linked (`supabase link --project-ref <PROJECT_REF>`)
#   - CRON_SECRET set in Supabase Edge Function secrets:
#       supabase secrets set CRON_SECRET="<strong-random-secret>"

echo "1/2 Applying database migrations (includes retention helper RPCs & optional pg_cron schedule)..."
supabase db push

echo "2/2 Deploying cleanup-old-evidence Edge Function..."
supabase functions deploy cleanup-old-evidence --no-verify-jwt

echo ""
echo "Done! Next steps:"
echo "  1. Ensure CRON_SECRET is set: supabase secrets set CRON_SECRET=\"<strong-random-secret>\""
echo "  2. Dry-run preview (deletes nothing):"
echo "     curl -X POST \"https://<PROJECT_REF>.supabase.co/functions/v1/cleanup-old-evidence\" \\"
echo "       -H \"Authorization: Bearer <CRON_SECRET>\" \\"
echo "       -H \"Content-Type: application/json\" \\"
echo "       -d '{\"dryRun\":true,\"retentionDays\":3}'"
echo "  3. Add Vault secrets (if not already added) so pg_cron runs every night at 3:00 AM IST (21:30 UTC)."
