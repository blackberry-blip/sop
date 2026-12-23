// =====================================================================
// platform-admin Edge Function
// =====================================================================
// Server-authorized SaaS Supervisor / Super-Admin API.
// Strictly verifies the caller's JWT and confirms they exist in
// public.platform_admins OR have profiles.role = 'super_admin'.
// Service role key never leaves the server.
// =====================================================================

import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ALLOWED_STATUSES = new Set([
  "pending",
  "trial",
  "active",
  "suspended",
  "expired",
]);

const ALLOWED_PLANS = new Set(["starter", "growth", "chain", "custom"]);
const ALLOWED_CYCLES = new Set(["monthly", "quarterly", "yearly"]);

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

  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return json({ error: "Missing authorization token." }, 401);
  }

  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  });

  // Verify JWT explicitly using service role admin client
  const { data: userData, error: userErr } = await adminClient.auth.getUser(token);
  if (userErr || !userData?.user) {
    return json({ error: "Invalid or expired session." }, 401);
  }
  const callerId = userData.user.id;

  // Check platform_admins table OR profiles.role = 'super_admin'
  const [{ data: adminRow }, { data: callerProfile }] = await Promise.all([
    adminClient
      .from("platform_admins")
      .select("user_id")
      .eq("user_id", callerId)
      .maybeSingle(),
    adminClient
      .from("profiles")
      .select("id, role, full_name, phone")
      .eq("id", callerId)
      .maybeSingle(),
  ]);

  const isSuperAdmin = Boolean(adminRow) || callerProfile?.role === "super_admin";
  if (!isSuperAdmin) {
    return json({ error: "Super-admin access required." }, 403);
  }

  try {
    const body = await req.json();
    const action = cleanText(body?.action, 40);

    if (action === "me") {
      return json(
        {
          isSuperAdmin: true,
          admin: {
            id: callerId,
            name: callerProfile?.full_name || userData.user.email || "Super Admin",
            phone: callerProfile?.phone || "",
          },
        },
        200,
      );
    }

    if (action === "list_organizations") {
      const [orgsRes, profilesRes, outletsRes, sopsRes, completionsRes] =
        await Promise.all([
          adminClient
            .from("restaurants")
            .select("*")
            .order("created_at", { ascending: false }),
          adminClient
            .from("profiles")
            .select("id, restaurant_id, role, full_name, phone, worker_role, created_at"),
          adminClient
            .from("outlets")
            .select("id, restaurant_id, name, address, is_primary, created_at"),
          adminClient
            .from("sops")
            .select("id, restaurant_id, title, type, archived, created_at"),
          adminClient
            .from("completions")
            .select("id, sop_id, worker_id, completed_at, updated_at")
            .order("updated_at", { ascending: false })
            .limit(2000),
        ]);

      if (orgsRes.error) {
        return json({ error: orgsRes.error.message }, 500);
      }

      const profiles = profilesRes.data || [];
      const outlets = outletsRes.error ? [] : outletsRes.data || [];
      const sops = sopsRes.data || [];
      const completions = completionsRes.data || [];

      const sopToOrg = new Map<string, string>();
      sops.forEach((s) => sopToOrg.set(s.id, s.restaurant_id));

      const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;

      const organizations = (orgsRes.data || []).map((org) => {
        const orgProfiles = profiles.filter((p) => p.restaurant_id === org.id);
        const owner =
          orgProfiles.find((p) => p.role === "owner") ||
          orgProfiles.find((p) => p.role === "manager") ||
          null;
        const orgOutlets = outlets.filter((o) => o.restaurant_id === org.id);
        const orgSops = sops.filter((s) => s.restaurant_id === org.id && !s.archived);
        const orgCompletions = completions.filter(
          (c) => sopToOrg.get(c.sop_id) === org.id,
        );
        const recentCompletions = orgCompletions.filter((c) => {
          const ts = new Date(c.updated_at || c.completed_at || 0).getTime();
          return ts >= thirtyDaysAgo;
        });

        const lastActivity =
          orgCompletions[0]?.updated_at || org.created_at || null;

        return {
          ...org,
          account_status: org.account_status || "active",
          plan_tier: org.plan_tier || "growth",
          plan_price_inr: Number(org.plan_price_inr ?? 1799),
          billing_cycle: org.billing_cycle || "monthly",
          max_outlets: Number(org.max_outlets ?? Math.max(1, orgOutlets.length || 1)),
          owner_name: owner?.full_name || "Unassigned",
          owner_phone: owner?.phone || "",
          outlet_count: orgOutlets.length || 1,
          staff_count: orgProfiles.length,
          manager_count: orgProfiles.filter(
            (p) => p.role === "owner" || p.role === "manager",
          ).length,
          worker_count: orgProfiles.filter((p) => p.role === "worker").length,
          sop_count: orgSops.length,
          completions_30d: recentCompletions.length,
          last_activity_at: lastActivity,
        };
      });

      return json({ organizations }, 200);
    }

    if (action === "get_organization_detail") {
      const orgId = cleanText(body?.organizationId, 80);
      if (!orgId) return json({ error: "organizationId is required." }, 400);

      const [outletsRes, profilesRes, sopsRes] = await Promise.all([
        adminClient
          .from("outlets")
          .select("*")
          .eq("restaurant_id", orgId)
          .order("created_at", { ascending: true }),
        adminClient
          .from("profiles")
          .select("id, full_name, phone, role, worker_role, outlet_id, created_at")
          .eq("restaurant_id", orgId)
          .order("created_at", { ascending: true }),
        adminClient
          .from("sops")
          .select("id, title, type, department, due_time, archived, steps, created_at")
          .eq("restaurant_id", orgId)
          .order("created_at", { ascending: false }),
      ]);

      return json(
        {
          outlets: outletsRes.error ? [] : outletsRes.data || [],
          members: profilesRes.data || [],
          sops: sopsRes.data || [],
        },
        200,
      );
    }

    if (action === "update_organization") {
      const orgId = cleanText(body?.organizationId, 80);
      if (!orgId) return json({ error: "organizationId is required." }, 400);

      const patch: Record<string, unknown> = {};
      if (body?.name !== undefined) {
        const cleanName = cleanText(body.name, 120);
        if (!cleanName) return json({ error: "Organization name cannot be empty." }, 400);
        patch.name = cleanName;
      }
      if (body?.account_status !== undefined) {
        const status = cleanText(body.account_status, 24).toLowerCase();
        if (!ALLOWED_STATUSES.has(status)) {
          return json({ error: "Invalid account status." }, 400);
        }
        patch.account_status = status;
        if (status === "active" || status === "trial") {
          patch.approved_at = new Date().toISOString();
          patch.approved_by = callerProfile?.id ?? null;
        }
      }
      if (body?.plan_tier !== undefined) {
        const tier = cleanText(body.plan_tier, 24).toLowerCase();
        if (!ALLOWED_PLANS.has(tier)) {
          return json({ error: "Invalid plan tier." }, 400);
        }
        patch.plan_tier = tier;
      }
      if (body?.billing_cycle !== undefined) {
        const cycle = cleanText(body.billing_cycle, 24).toLowerCase();
        if (!ALLOWED_CYCLES.has(cycle)) {
          return json({ error: "Invalid billing cycle." }, 400);
        }
        patch.billing_cycle = cycle;
      }
      if (body?.plan_price_inr !== undefined) {
        const price = Math.round(Number(body.plan_price_inr));
        if (!Number.isFinite(price) || price < 0 || price > 500000) {
          return json({ error: "Enter a valid monthly price in INR." }, 400);
        }
        patch.plan_price_inr = price;
      }
      if (body?.max_outlets !== undefined) {
        const limit = Math.round(Number(body.max_outlets));
        if (!Number.isFinite(limit) || limit < 1 || limit > 500) {
          return json({ error: "Max outlets must be between 1 and 500." }, 400);
        }
        patch.max_outlets = limit;
      }
      if (body?.subscription_started_at !== undefined) {
        patch.subscription_started_at = body.subscription_started_at || null;
      }
      if (body?.subscription_ends_at !== undefined) {
        patch.subscription_ends_at = body.subscription_ends_at || null;
      }
      if (body?.admin_notes !== undefined) {
        patch.admin_notes = cleanText(body.admin_notes, 1000) || null;
      }

      if (Object.keys(patch).length === 0) {
        return json({ error: "No updates provided." }, 400);
      }

      const { data, error } = await adminClient
        .from("restaurants")
        .update(patch)
        .eq("id", orgId)
        .select("*")
        .single();

      if (error) return json({ error: error.message }, 500);
      return json({ organization: data }, 200);
    }

    if (action === "delete_organization") {
      const orgId = cleanText(body?.organizationId, 80);
      if (!orgId) return json({ error: "organizationId is required." }, 400);

      // Protect caller's own restaurant from accidental self-delete if linked
      const { data: members } = await adminClient
        .from("profiles")
        .select("id")
        .eq("restaurant_id", orgId);

      if ((members || []).some((m) => m.id === callerId)) {
        return json(
          { error: "Cannot delete the organization linked to your own admin account." },
          400,
        );
      }

      // Delete organization (cascades profiles, outlets, sops, completions)
      const { error: delOrgErr } = await adminClient
        .from("restaurants")
        .delete()
        .eq("id", orgId);
      if (delOrgErr) return json({ error: delOrgErr.message }, 500);

      // Remove auth users associated with the deleted org
      for (const m of members || []) {
        await adminClient.auth.admin.deleteUser(m.id).catch(() => {});
      }

      return json({ deletedId: orgId }, 200);
    }

    return json({ error: `Unknown action: ${action}` }, 400);
  } catch (e) {
    return json(
      { error: e instanceof Error ? e.message : "Unknown server error" },
      500,
    );
  }
});
