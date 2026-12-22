// =====================================================================
// push-subscribe Edge Function
// =====================================================================
// Authenticated endpoint for managing a user's Web Push subscriptions,
// reading the public VAPID key, sending a test notification to the
// caller's own device, and dispatching instant manager notice pushes.
// =====================================================================

import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  getVapidConfig,
  isValidPushEndpoint,
  sendPushToSubscriptions,
  type PushSubscriptionRow,
} from "../_shared/webpush.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isValidTimezone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz || tz.length > 64) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return json({ error: "Missing authorization header" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) {
      return json({ error: "Invalid auth token" }, 401);
    }

    const { data: caller, error: profileErr } = await userClient
      .from("profiles")
      .select("id, restaurant_id, role, full_name")
      .eq("id", userData.user.id)
      .single();

    if (profileErr || !caller) {
      return json({ error: "Caller profile not found" }, 403);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "status");
    const vapid = getVapidConfig();

    if (action === "status") {
      const { count } = await adminClient
        .from("push_subscriptions")
        .select("id", { count: "exact", head: true })
        .eq("user_id", caller.id)
        .eq("enabled", true);

      const { data: prefs } = await adminClient
        .from("notification_preferences")
        .select("*")
        .eq("user_id", caller.id)
        .maybeSingle();

      return json({
        configured: vapid.configured,
        publicKey: vapid.configured ? vapid.publicKey : null,
        activeDevices: count || 0,
        preferences: prefs || null,
      });
    }

    if (action === "subscribe") {
      const sub = body?.subscription;
      const endpoint = sub?.endpoint;
      const p256dh = typeof sub?.keys?.p256dh === "string" ? sub.keys.p256dh.trim() : "";
      const auth = typeof sub?.keys?.auth === "string" ? sub.keys.auth.trim() : "";

      if (!isValidPushEndpoint(endpoint) || p256dh.length < 16 || auth.length < 8) {
        return json({ error: "Invalid push subscription payload" }, 400);
      }

      const platform = typeof body?.platform === "string" ? body.platform.slice(0, 64) : null;
      const userAgent = (req.headers.get("user-agent") || "").slice(0, 240) || null;

      const { error: upsertErr } = await adminClient
        .from("push_subscriptions")
        .upsert(
          {
            restaurant_id: caller.restaurant_id,
            user_id: caller.id,
            endpoint,
            p256dh,
            auth,
            platform,
            user_agent: userAgent,
            enabled: true,
            last_seen_at: new Date().toISOString(),
          },
          { onConflict: "endpoint" },
        );

      if (upsertErr) {
        return json({ error: upsertErr.message || "Could not save subscription" }, 500);
      }

      const tz = isValidTimezone(body?.timezone) ? body.timezone : "UTC";
      await adminClient.from("notification_preferences").upsert(
        {
          user_id: caller.id,
          restaurant_id: caller.restaurant_id,
          push_enabled: true,
          timezone: tz,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );

      return json({ ok: true, configured: vapid.configured });
    }

    if (action === "unsubscribe") {
      const endpoint = typeof body?.endpoint === "string" ? body.endpoint.trim() : "";
      if (endpoint) {
        await adminClient
          .from("push_subscriptions")
          .delete()
          .eq("user_id", caller.id)
          .eq("endpoint", endpoint);
      } else {
        await adminClient
          .from("push_subscriptions")
          .delete()
          .eq("user_id", caller.id);
      }
      return json({ ok: true });
    }

    if (action === "test") {
      if (!vapid.configured) {
        return json(
          { error: "Server push keys are not configured yet. Add VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in Supabase Edge Function secrets." },
          503,
        );
      }

      const { data: subs } = await adminClient
        .from("push_subscriptions")
        .select("id, endpoint, p256dh, auth")
        .eq("user_id", caller.id)
        .eq("enabled", true);

      if (!subs || subs.length === 0) {
        return json({ error: "No active device subscription found. Turn on notifications first." }, 400);
      }

      const result = await sendPushToSubscriptions(subs as PushSubscriptionRow[], {
        title: "SOP-Fast Alerts Active",
        body: `Test notification for ${caller.full_name || "your account"}. Reminders will arrive even when the app is closed.`,
        url: "/",
        tag: "sop-fast-test",
        renotify: true,
      });

      if (result.goneIds.length > 0) {
        await adminClient
          .from("push_subscriptions")
          .delete()
          .in("id", result.goneIds);
      }

      const dayKey = new Date().toISOString().slice(0, 10);
      await adminClient.from("notification_dispatch_log").insert({
        restaurant_id: caller.restaurant_id,
        user_id: caller.id,
        kind: "test",
        day_key: dayKey,
        dedupe_key: `test:${caller.id}:${Date.now()}`,
        title: "SOP-Fast Alerts Active",
        body: "Test push notification",
        delivered_count: result.delivered,
        failed_count: result.failed,
      });

      return json({ ok: true, ...result });
    }

    if (action === "notify_notice") {
      if (caller.role !== "owner" && caller.role !== "manager") {
        return json({ error: "Only managers or owners can broadcast notice alerts" }, 403);
      }
      if (!vapid.configured) {
        return json({ ok: false, reason: "vapid_not_configured", delivered: 0 });
      }

      const noticeId = typeof body?.noticeId === "string" ? body.noticeId.trim() : "";
      if (!noticeId) {
        return json({ error: "noticeId is required" }, 400);
      }

      const { data: notice } = await adminClient
        .from("notices")
        .select("id, restaurant_id, title, message, target_worker_ids")
        .eq("id", noticeId)
        .eq("restaurant_id", caller.restaurant_id)
        .maybeSingle();

      if (!notice) {
        return json({ error: "Notice not found" }, 404);
      }

      let targetIds: string[] = Array.isArray(notice.target_worker_ids)
        ? notice.target_worker_ids.filter((x: unknown) => typeof x === "string")
        : [];

      if (targetIds.length === 0) {
        const { data: workers } = await adminClient
          .from("profiles")
          .select("id")
          .eq("restaurant_id", caller.restaurant_id)
          .eq("role", "worker");
        targetIds = (workers || []).map((w: { id: string }) => w.id);
      }

      if (targetIds.length === 0) {
        return json({ ok: true, delivered: 0, failed: 0 });
      }

      const { data: prefsRows } = await adminClient
        .from("notification_preferences")
        .select("user_id, push_enabled, notice_alerts")
        .in("user_id", targetIds);

      const optedOut = new Set(
        (prefsRows || [])
          .filter((p: { push_enabled?: boolean; notice_alerts?: boolean }) => p.push_enabled === false || p.notice_alerts === false)
          .map((p: { user_id: string }) => p.user_id),
      );

      const allowedIds = targetIds.filter((id) => !optedOut.has(id));
      if (allowedIds.length === 0) {
        return json({ ok: true, delivered: 0, failed: 0 });
      }

      const { data: subs } = await adminClient
        .from("push_subscriptions")
        .select("id, endpoint, p256dh, auth, user_id")
        .eq("restaurant_id", caller.restaurant_id)
        .eq("enabled", true)
        .in("user_id", allowedIds);

      if (!subs || subs.length === 0) {
        return json({ ok: true, delivered: 0, failed: 0 });
      }

      const title = notice.title ? String(notice.title) : "New notice from manager";
      const msg = String(notice.message || "").slice(0, 180);

      const result = await sendPushToSubscriptions(subs as PushSubscriptionRow[], {
        title,
        body: msg,
        url: "/",
        tag: `notice-${notice.id}`,
        renotify: true,
      });

      if (result.goneIds.length > 0) {
        await adminClient.from("push_subscriptions").delete().in("id", result.goneIds);
      }

      const dayKey = new Date().toISOString().slice(0, 10);
      await adminClient.from("notification_dispatch_log").upsert(
        {
          restaurant_id: caller.restaurant_id,
          user_id: caller.id,
          kind: "notice",
          day_key: dayKey,
          dedupe_key: `notice:${notice.id}`,
          title,
          body: msg,
          delivered_count: result.delivered,
          failed_count: result.failed,
        },
        { onConflict: "dedupe_key", ignoreDuplicates: true },
      );

      return json({ ok: true, ...result });
    }

    return json({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    console.error("push-subscribe error:", err);
    return json({ error: "Internal server error" }, 500);
  }
});
