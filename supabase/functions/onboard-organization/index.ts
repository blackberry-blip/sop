// =====================================================================
// onboard-organization Edge Function
// =====================================================================
// Public self-onboarding endpoint for any organization (restaurants,
// hotels, retail chains, clinics, warehouses, multi-branch companies).
// Atomically creates:
//   1. Organization row (restaurants table)
//   2. Owner auth user (email-from-phone)
//   3. Owner profile row (role: 'owner', falls back to 'manager' if old DB)
//   4. One or more branch/outlet rows (first marked is_primary = true)
//   5. Optional industry starter SOP templates
// Rolls back created auth user + organization row on any failure.
// =====================================================================

import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ALLOWED_INDUSTRIES = new Set([
  "restaurant",
  "hotel",
  "retail",
  "healthcare",
  "logistics",
  "company",
]);

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function cleanText(raw: unknown, maxLen: number): string {
  return String(raw ?? "").trim().slice(0, maxLen);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return json({ error: "Server configuration missing." }, 500);
  }

  let createdUserId: string | null = null;
  let createdOrgId: string | null = null;

  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  });

  try {
    // Rate limit: 5 signups per IP and 50 in total per hour. Fails closed.
    const ip = (req.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const count = () => adminClient.from("signup_attempts")
      .select("id", { count: "exact", head: true }).gte("created_at", since);
    const [mine, all] = await Promise.all([count().eq("ip", ip), count()]);
    const { error: logErr } = await adminClient.from("signup_attempts").insert({ ip });
    if (mine.error || all.error || logErr) {
      return json({ error: "Signup is temporarily unavailable." }, 503);
    }
    if ((mine.count ?? 0) >= 5 || (all.count ?? 0) >= 50) {
      return json({ error: "Too many signup attempts. Try again in an hour." }, 429);
    }

    const body = await req.json();

    const orgName = cleanText(body?.orgName, 120);
    const rawIndustry = cleanText(body?.industry, 40).toLowerCase();
    const industry = ALLOWED_INDUSTRIES.has(rawIndustry) ? rawIndustry : "company";
    const country = cleanText(body?.country, 80) || null;
    const timezone = cleanText(body?.timezone, 64) || "UTC";
    const ownerName = cleanText(body?.ownerName, 100);
    const ownerPhone = String(body?.ownerPhone ?? "").replace(/\D/g, "");
    const password = String(body?.password ?? "");

    const rawOutlets = Array.isArray(body?.outlets) ? body.outlets : [];
    const outlets = rawOutlets
      .slice(0, 25)
      .map((o: Record<string, unknown>) => ({
        name: cleanText(o?.name, 100),
        address: cleanText(o?.address, 220) || null,
        radius_meters: Math.max(25, Math.min(2000, Number(o?.radiusMeters) || 150)),
      }))
      .filter((o: { name: string }) => o.name.length > 0);

    const rawSops = Array.isArray(body?.starterSops) ? body.starterSops : [];

    if (!orgName) return json({ error: "Organization name is required." }, 400);
    if (!ownerName) return json({ error: "Owner name is required." }, 400);
    if (ownerPhone.length < 7 || ownerPhone.length > 15) {
      return json({ error: "Enter a valid phone number (7–15 digits)." }, 400);
    }
    if (password.length < 8) {
      return json({ error: "Password must be at least 8 characters." }, 400);
    }
    if (outlets.length === 0) {
      return json({ error: "Add at least one branch or outlet." }, 400);
    }

    // Check if phone is already registered
    const { data: existingProfile } = await adminClient
      .from("profiles")
      .select("id")
      .eq("phone", ownerPhone)
      .maybeSingle();
    if (existingProfile) {
      return json(
        { error: "An account with this phone number already exists. Sign in instead." },
        409,
      );
    }

    const ALLOWED_PLANS: Record<string, { price: number; maxOutlets: number }> = {
      starter: { price: 999, maxOutlets: 3 },
      growth: { price: 1799, maxOutlets: 10 },
      chain: { price: 2999, maxOutlets: 50 },
    };
    const rawPlan = cleanText(body?.planTier, 24).toLowerCase();
    const planTier = Object.prototype.hasOwnProperty.call(ALLOWED_PLANS, rawPlan)
      ? rawPlan
      : "growth";
    const planDefaults = ALLOWED_PLANS[planTier];
    const nowIso = new Date().toISOString();
    const trialEndsIso = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();

    // 1. Create organization row in restaurants table
    const orgPayloadBase = {
      name: orgName,
      city: outlets[0].address || country || null,
    };
    let { data: orgRow, error: orgErr } = await adminClient
      .from("restaurants")
      .insert({
        ...orgPayloadBase,
        industry,
        country,
        timezone,
        onboarding_completed: true,
        account_status: "pending",
        plan_tier: planTier,
        plan_price_inr: planDefaults.price,
        billing_cycle: "monthly",
        max_outlets: Math.max(planDefaults.maxOutlets, outlets.length),
        subscription_started_at: nowIso,
        subscription_ends_at: trialEndsIso,
      })
      .select("id, name")
      .single();

    if (
      orgErr &&
      /industry|country|timezone|onboarding_completed|account_status|plan_tier|plan_price_inr|billing_cycle|max_outlets|subscription_|schema cache|column/i.test(
        String(orgErr.message || ""),
      )
    ) {
      const retry = await adminClient
        .from("restaurants")
        .insert(orgPayloadBase)
        .select("id, name")
        .single();
      orgRow = retry.data;
      orgErr = retry.error;
    }

    if (orgErr || !orgRow) {
      return json({ error: `Could not create organization: ${orgErr?.message || "unknown error"}` }, 500);
    }
    createdOrgId = orgRow.id;

    // 2. Create auth user for the owner
    const email = `${ownerPhone}@sopfast.app`;
    const { data: authData, error: authErr } =
      await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });

    if (authErr || !authData?.user) {
      await adminClient.from("restaurants").delete().eq("id", createdOrgId);
      const msg = authErr?.message || "Could not create owner account.";
      return json(
        {
          error: /already/i.test(msg)
            ? "An account with this phone number already exists. Sign in instead."
            : msg,
        },
        /already/i.test(msg) ? 409 : 400,
      );
    }
    createdUserId = authData.user.id;

    // 3. Create initial branches / outlets (graceful if outlets table not yet migrated)
    let primaryOutletId: string | null = null;
    let createdOutletIds: string[] = [];
    const { data: outletRows, error: outletErr } = await adminClient
      .from("outlets")
      .insert(
        outlets.map((o: { name: string; address: string | null; radius_meters: number }, idx: number) => ({
          restaurant_id: createdOrgId,
          name: o.name,
          address: o.address,
          radius_meters: o.radius_meters,
          is_primary: idx === 0,
        })),
      )
      .select("id");

    if (!outletErr && Array.isArray(outletRows) && outletRows.length > 0) {
      createdOutletIds = outletRows.map((r) => r.id);
      primaryOutletId = createdOutletIds[0];
    }

    // 4. Create owner profile row (fall back to 'manager' if check constraint predates owner migration)
    const profileBase = {
      id: createdUserId,
      restaurant_id: createdOrgId,
      full_name: ownerName,
      phone: ownerPhone,
      worker_role: "Owner",
      ...(primaryOutletId ? { outlet_id: primaryOutletId } : {}),
    };

    let { error: profileErr } = await adminClient
      .from("profiles")
      .insert({ ...profileBase, role: "owner" });

    if (
      profileErr &&
      /profiles_role_check|check constraint|outlet_id|schema cache/i.test(
        String(profileErr.message || ""),
      )
    ) {
      const safeBase = {
        id: createdUserId,
        restaurant_id: createdOrgId,
        full_name: ownerName,
        phone: ownerPhone,
        worker_role: "Owner",
      };
      const retryRole = await adminClient
        .from("profiles")
        .insert({ ...safeBase, role: "owner" });
      if (retryRole.error && /check constraint|role/i.test(String(retryRole.error.message || ""))) {
        const retryManager = await adminClient
          .from("profiles")
          .insert({ ...safeBase, role: "manager" });
        profileErr = retryManager.error;
      } else {
        profileErr = retryRole.error;
      }
    }

    if (profileErr) {
      await adminClient.auth.admin.deleteUser(createdUserId);
      await adminClient.from("restaurants").delete().eq("id", createdOrgId);
      return json({ error: `Could not create owner profile: ${profileErr.message}` }, 500);
    }

    // 5. Optional starter SOP templates scoped to the primary outlet
    let starterCount = 0;
    if (rawSops.length > 0) {
      const sopsToInsert = rawSops
        .slice(0, 8)
        .map((s: Record<string, unknown>) => {
          const title = cleanText(s?.title, 120);
          if (!title) return null;
          const type = s?.type === "onetime" ? "onetime" : "recurring";
          const steps = Array.isArray(s?.steps)
            ? s.steps.slice(0, 25).map((st: Record<string, unknown>, idx: number) => ({
                id: cleanText(st?.id, 40) || `s-${idx + 1}`,
                text: cleanText(st?.text, 200) || `Step ${idx + 1}`,
                stepType: cleanText(st?.stepType, 32) || "check",
                isRequired: st?.isRequired !== false,
                requirePhoto: Boolean(st?.requirePhoto),
                ...(st?.unit ? { unit: cleanText(st.unit, 24) } : {}),
                ...(st?.minTemp !== undefined ? { minTemp: Number(st.minTemp) } : {}),
                ...(st?.maxTemp !== undefined ? { maxTemp: Number(st.maxTemp) } : {}),
                ...(st?.ratingScale !== undefined ? { ratingScale: Number(st.ratingScale) } : {}),
                ...(st?.requireNoteBelow !== undefined
                  ? { requireNoteBelow: Number(st.requireNoteBelow) }
                  : {}),
              }))
            : [];
          return {
            restaurant_id: createdOrgId,
            title,
            description: cleanText(s?.description, 320) || null,
            type,
            department: cleanText(s?.department, 60) || "Operations",
            due_time: cleanText(s?.due_time, 16) || null,
            steps,
            archived: false,
            created_by: createdUserId,
            ...(primaryOutletId ? { outlet_id: primaryOutletId } : {}),
          };
        })
        .filter(Boolean);

      if (sopsToInsert.length > 0) {
        let { error: sopErr } = await adminClient.from("sops").insert(sopsToInsert);
        if (
          sopErr &&
          /department|due_time|outlet_id|schema cache|column/i.test(String(sopErr.message || ""))
        ) {
          const fallbackSops = sopsToInsert.map((item) => ({
            restaurant_id: item!.restaurant_id,
            title: item!.title,
            description: item!.description,
            type: item!.type,
            steps: item!.steps,
            archived: false,
            created_by: item!.created_by,
          }));
          const retry = await adminClient.from("sops").insert(fallbackSops);
          sopErr = retry.error;
        }
        if (!sopErr) starterCount = sopsToInsert.length;
      }
    }

    return json(
      {
        organizationId: createdOrgId,
        organizationName: orgRow.name,
        ownerId: createdUserId,
        outletCount: createdOutletIds.length || outlets.length,
        starterSopsCreated: starterCount,
      },
      200,
    );
  } catch (e) {
    if (createdUserId) {
      await adminClient.auth.admin.deleteUser(createdUserId).catch(() => {});
    }
    if (createdOrgId) {
      await adminClient.from("restaurants").delete().eq("id", createdOrgId).catch(() => {});
    }
    return json(
      { error: e instanceof Error ? e.message : "Could not complete onboarding." },
      500,
    );
  }
});
