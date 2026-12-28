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
    const authHeader = req.headers.get("Authorization") || req.headers.get("authorization");
    if (!authHeader) {
      return json({ error: "Missing authorization header" }, 401);
    }

    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return json({ error: "Empty authorization token" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    const { data: userData, error: userErr } = await adminClient.auth.getUser(token);
    if (userErr || !userData?.user) {
      console.warn("push-subscribe auth failed:", userErr?.message || "no user");
      return json({ error: userErr?.message || "Invalid auth token" }, 401);
    }

    const { data: caller, error: profileErr } = await adminClient
      .from("profiles")
      .select("id, restaurant_id, role, full_name")
      .eq("id", userData.user.id)
      .single();

    if (profileErr || !caller) {
      return json({ error: "Caller profile not found" }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "status");
    const vapid = getVapidConfig();

    // Staff can trigger at most 10 notifications a minute. Fails closed.
    if (caller.role === "worker" && action.startsWith("notify_")) {
      const since = new Date(Date.now() - 60_000).toISOString();
      const { count, error: countErr } = await adminClient.from("push_attempts")
        .select("user_id", { count: "exact", head: true }).eq("user_id", caller.id).gte("at", since);
      const { error: logErr } = await adminClient.from("push_attempts").insert({ user_id: caller.id });
      if (countErr || logErr || (count ?? 0) >= 10) {
        return json({ error: "Too many notifications. Try again shortly." }, 429);
      }
    }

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
        title: "Churmuri Task Alerts Active",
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
        title: "Churmuri Task Alerts Active",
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
        url: "/?tab=tasks",
        tag: `notice-${notice.id}`,
        renotify: true,
        data: { kind: "notice", noticeId: notice.id },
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

    if (action === "notify_task_assigned") {
      if (caller.role !== "owner" && caller.role !== "manager") {
        return json({ error: "Only managers or owners can send task assignment alerts" }, 403);
      }
      if (!vapid.configured) {
        return json({ ok: false, reason: "vapid_not_configured", delivered: 0 });
      }

      const sopId = typeof body?.sopId === "string" ? body.sopId.trim() : "";
      if (!sopId) {
        return json({ error: "sopId is required" }, 400);
      }

      const { data: sop } = await adminClient
        .from("sops")
        .select("id, restaurant_id, title, due_time")
        .eq("id", sopId)
        .eq("restaurant_id", caller.restaurant_id)
        .maybeSingle();

      if (!sop) {
        return json({ error: "Task not found" }, 404);
      }

      let requestedIds: string[] = Array.isArray(body?.workerIds)
        ? body.workerIds.filter((x: unknown): x is string => typeof x === "string" && x.length > 0)
        : [];

      if (requestedIds.length === 0) {
        const { data: assignments } = await adminClient
          .from("sop_assignments")
          .select("worker_id")
          .eq("sop_id", sop.id);
        requestedIds = (assignments || []).map((a: { worker_id: string }) => a.worker_id);
      }

      if (requestedIds.length === 0) {
        return json({ ok: true, delivered: 0, failed: 0 });
      }

      const { data: validWorkers } = await adminClient
        .from("profiles")
        .select("id")
        .eq("restaurant_id", caller.restaurant_id)
        .eq("role", "worker")
        .in("id", requestedIds);

      const targetIds = (validWorkers || []).map((w: { id: string }) => w.id);
      if (targetIds.length === 0) {
        return json({ ok: true, delivered: 0, failed: 0 });
      }

      const { data: prefsRows } = await adminClient
        .from("notification_preferences")
        .select("user_id, push_enabled, task_reminders")
        .in("user_id", targetIds);

      const optedOut = new Set(
        (prefsRows || [])
          .filter(
            (p: { push_enabled?: boolean; task_reminders?: boolean }) =>
              p.push_enabled === false || p.task_reminders === false,
          )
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

      const dueSuffix = sop.due_time ? ` (due ${sop.due_time})` : "";
      const title = "New task assigned";
      const msg = `${sop.title || "New checklist"}${dueSuffix}`;
      const deepLink = `/?tab=tasks&sop=${encodeURIComponent(sop.id)}`;

      const result = await sendPushToSubscriptions(subs as PushSubscriptionRow[], {
        title,
        body: msg,
        url: deepLink,
        tag: `task-assigned-${sop.id}`,
        renotify: true,
        data: { kind: "task_assigned", sopId: sop.id },
      });

      if (result.goneIds.length > 0) {
        await adminClient.from("push_subscriptions").delete().in("id", result.goneIds);
      }

      const dayKey = new Date().toISOString().slice(0, 10);
      await adminClient
        .from("notification_dispatch_log")
        .insert({
          restaurant_id: caller.restaurant_id,
          user_id: caller.id,
          sop_id: sop.id,
          kind: "task_assigned",
          day_key: dayKey,
          dedupe_key: `task_assigned:${sop.id}:${Date.now()}`,
          title,
          body: msg,
          delivered_count: result.delivered,
          failed_count: result.failed,
        })
        .then(() => undefined, () => undefined);

      return json({ ok: true, ...result });
    }

    if (action === "notify_task_completed") {
      if (!vapid.configured) {
        return json({ ok: false, reason: "vapid_not_configured", delivered: 0 });
      }

      const completionId = typeof body?.completionId === "string" ? body.completionId.trim() : "";
      if (!completionId) {
        return json({ error: "completionId is required" }, 400);
      }

      let completion: {
        id: string;
        sop_id: string;
        worker_id: string;
        day_key?: string;
        completed_at?: string | null;
        updated_at?: string | null;
        review_status?: string | null;
        step_completions?: Record<string, unknown> | null;
      } | null = null;

      const compRes = await adminClient
        .from("completions")
        .select("id, sop_id, worker_id, day_key, completed_at, updated_at, review_status, step_completions")
        .eq("id", completionId)
        .maybeSingle();

      if (compRes.error && /review_status|column/i.test(String(compRes.error.message || ""))) {
        const retryRes = await adminClient
          .from("completions")
          .select("id, sop_id, worker_id, day_key, completed_at, updated_at, step_completions")
          .eq("id", completionId)
          .maybeSingle();
        completion = retryRes.data;
      } else {
        completion = compRes.data;
      }

      if (!completion || completion.worker_id !== caller.id || !completion.completed_at) {
        return json({ error: "Completed task not found for caller" }, 404);
      }

      const { data: sop } = await adminClient
        .from("sops")
        .select("id, restaurant_id, title")
        .eq("id", completion.sop_id)
        .eq("restaurant_id", caller.restaurant_id)
        .maybeSingle();

      if (!sop) {
        return json({ error: "Task not found" }, 404);
      }

      const { data: managers } = await adminClient
        .from("profiles")
        .select("id")
        .eq("restaurant_id", caller.restaurant_id)
        .in("role", ["owner", "manager"]);

      const managerIds = (managers || []).map((m: { id: string }) => m.id);
      if (managerIds.length === 0) {
        return json({ ok: true, delivered: 0, failed: 0 });
      }

      const { data: prefsRows } = await adminClient
        .from("notification_preferences")
        .select("user_id, push_enabled")
        .in("user_id", managerIds);

      const optedOut = new Set(
        (prefsRows || [])
          .filter((p: { push_enabled?: boolean }) => p.push_enabled === false)
          .map((p: { user_id: string }) => p.user_id),
      );

      const allowedIds = managerIds.filter((id) => !optedOut.has(id));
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

      const workerName = String(caller.full_name || "A team member").trim();
      const sopTitle = String(sop.title || "a task").trim();
      const embeddedReview = (completion.step_completions?._review as { review_status?: string } | undefined)?.review_status;
      const isAutoVerified = completion.review_status === "approved" || embeddedReview === "approved";
      const title = isAutoVerified ? "Task completed" : "Ready for review";
      const msg = isAutoVerified
        ? `${workerName} completed ${sopTitle}.`
        : `${workerName} completed ${sopTitle}. Tap to review.`;
      const deepLink = `/?tab=today&reviewCompletion=${encodeURIComponent(completion.id)}&sop=${encodeURIComponent(sop.id)}&worker=${encodeURIComponent(caller.id)}`;

      const result = await sendPushToSubscriptions(subs as PushSubscriptionRow[], {
        title,
        body: msg,
        url: deepLink,
        tag: `task-review-${completion.id}`,
        renotify: true,
        data: { kind: "task_completed", completionId: completion.id, sopId: sop.id, workerId: caller.id },
      });

      if (result.goneIds.length > 0) {
        await adminClient.from("push_subscriptions").delete().in("id", result.goneIds);
      }

      const dayKey = String(completion.day_key || new Date().toISOString().slice(0, 10));
      await adminClient
        .from("notification_dispatch_log")
        .upsert(
          {
            restaurant_id: caller.restaurant_id,
            user_id: caller.id,
            sop_id: sop.id,
            kind: "task_completed",
            day_key: dayKey,
            dedupe_key: `task_completed:${completion.id}:${completion.updated_at || completion.completed_at}`,
            title,
            body: msg,
            delivered_count: result.delivered,
            failed_count: result.failed,
          },
          { onConflict: "dedupe_key", ignoreDuplicates: true },
        )
        .then(() => undefined, () => undefined);

      return json({ ok: true, ...result });
    }

    if (action === "notify_task_rejected" || action === "notify_task_approved") {
      if (caller.role !== "owner" && caller.role !== "manager") {
        return json({ error: "Only managers or owners can send task review alerts" }, 403);
      }
      if (!vapid.configured) {
        return json({ ok: false, reason: "vapid_not_configured", delivered: 0 });
      }

      const completionId = typeof body?.completionId === "string" ? body.completionId.trim() : "";
      if (!completionId) {
        return json({ error: "completionId is required" }, 400);
      }

      const { data: completion } = await adminClient
        .from("completions")
        .select("id, sop_id, worker_id, day_key")
        .eq("id", completionId)
        .maybeSingle();

      if (!completion) {
        return json({ error: "Completion not found" }, 404);
      }

      const { data: sop } = await adminClient
        .from("sops")
        .select("id, restaurant_id, title")
        .eq("id", completion.sop_id)
        .eq("restaurant_id", caller.restaurant_id)
        .maybeSingle();

      if (!sop) {
        return json({ error: "Task not found" }, 404);
      }

      const { data: workerProfile } = await adminClient
        .from("profiles")
        .select("id")
        .eq("id", completion.worker_id)
        .eq("restaurant_id", caller.restaurant_id)
        .maybeSingle();

      if (!workerProfile) {
        return json({ error: "Worker not found" }, 404);
      }

      const { data: pref } = await adminClient
        .from("notification_preferences")
        .select("push_enabled")
        .eq("user_id", completion.worker_id)
        .maybeSingle();

      if (pref?.push_enabled === false) {
        return json({ ok: true, delivered: 0, failed: 0 });
      }

      const { data: subs } = await adminClient
        .from("push_subscriptions")
        .select("id, endpoint, p256dh, auth, user_id")
        .eq("restaurant_id", caller.restaurant_id)
        .eq("enabled", true)
        .eq("user_id", completion.worker_id);

      if (!subs || subs.length === 0) {
        return json({ ok: true, delivered: 0, failed: 0 });
      }

      const isReject = action === "notify_task_rejected";
      const sopTitle = String(sop.title || "your task").trim();
      const managerName = String(caller.full_name || "Manager").trim();
      const cleanReason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 180) : "";

      const title = isReject ? `Redo requested: ${sopTitle}` : `Approved: ${sopTitle}`;
      const msg = isReject
        ? cleanReason
          ? `${managerName}: ${cleanReason}`
          : `${managerName} asked you to redo this task.`
        : `Great work! ${managerName} approved your submission.`;
      const kind = isReject ? "task_rejected" : "task_approved";
      const deepLink = `/?tab=tasks&sop=${encodeURIComponent(sop.id)}`;

      const result = await sendPushToSubscriptions(subs as PushSubscriptionRow[], {
        title: title.slice(0, 120),
        body: msg,
        url: deepLink,
        tag: `task-review-${kind}-${completion.id}`,
        renotify: true,
        data: { kind, sopId: sop.id, completionId: completion.id },
      });

      if (result.goneIds.length > 0) {
        await adminClient.from("push_subscriptions").delete().in("id", result.goneIds);
      }

      await adminClient
        .from("notification_dispatch_log")
        .insert({
          restaurant_id: caller.restaurant_id,
          user_id: completion.worker_id,
          sop_id: sop.id,
          kind,
          day_key: String(completion.day_key || new Date().toISOString().slice(0, 10)),
          dedupe_key: `${kind}:${completion.id}:${Date.now()}`,
          title: title.slice(0, 120),
          body: msg,
          delivered_count: result.delivered,
          failed_count: result.failed,
        })
        .then(() => undefined, () => undefined);

      return json({ ok: true, ...result });
    }

    if (action === "notify_attendance") {
      if (!vapid.configured) {
        return json({ ok: false, reason: "vapid_not_configured", delivered: 0 });
      }

      const eventType = body?.eventType === "checkout" ? "checkout" : "checkin";
      // Only announce an attendance event that really happened in the last 5 minutes
      const timeColumn = eventType === "checkout" ? "checked_out_at" : "checked_in_at";
      const { data: log } = await adminClient.from("attendance_logs")
        .select("checked_in_at, checked_out_at").eq("worker_id", caller.id)
        .gte(timeColumn, new Date(Date.now() - 5 * 60_000).toISOString())
        .limit(1).maybeSingle();
      // a repeat check-in keeps the first check-in time, so accept a recently reopened shift
      const reopened = !log && eventType === "checkin" && (await adminClient.from("attendance_logs")
        .select("id").eq("worker_id", caller.id).is("checked_out_at", null)
        .gte("checked_in_at", new Date(Date.now() - 24 * 3600_000).toISOString()).limit(1)).data?.length;
      if (!log && !reopened) return json({ error: "No matching attendance record" }, 404);
      const eventDate = log ? new Date((log as Record<string, string>)[timeColumn]) : new Date();
      const fallbackTz = isValidTimezone(body?.timezone) ? body.timezone : "UTC";
      const outletId = typeof body?.outletId === "string" ? body.outletId.trim() : "";

      let outletName = "";
      if (outletId) {
        const { data: outlet } = await adminClient
          .from("outlets")
          .select("name")
          .eq("id", outletId)
          .eq("restaurant_id", caller.restaurant_id)
          .maybeSingle();
        if (outlet?.name) outletName = String(outlet.name).trim();
      }

      const { data: managers } = await adminClient
        .from("profiles")
        .select("id")
        .eq("restaurant_id", caller.restaurant_id)
        .in("role", ["owner", "manager"]);

      const managerIds = (managers || []).map((m: { id: string }) => m.id);
      if (managerIds.length === 0) {
        return json({ ok: true, delivered: 0, failed: 0 });
      }

      const { data: prefsRows } = await adminClient
        .from("notification_preferences")
        .select("user_id, push_enabled, timezone")
        .in("user_id", managerIds);

      const prefByUser = new Map<string, { push_enabled?: boolean; timezone?: string }>();
      (prefsRows || []).forEach((p: { user_id: string; push_enabled?: boolean; timezone?: string }) => {
        prefByUser.set(p.user_id, p);
      });

      const allowedIds = managerIds.filter((id) => prefByUser.get(id)?.push_enabled !== false);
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

      const formatExactTime = (tz: string) => {
        try {
          return new Intl.DateTimeFormat("en-US", {
            timeZone: tz,
            hour: "numeric",
            minute: "2-digit",
            hour12: true,
          }).format(eventDate);
        } catch {
          return new Intl.DateTimeFormat("en-US", {
            timeZone: "UTC",
            hour: "numeric",
            minute: "2-digit",
            hour12: true,
          }).format(eventDate);
        }
      };

      const getLocalMinutes = (tz: string) => {
        try {
          const parts = new Intl.DateTimeFormat("en-CA", {
            timeZone: tz,
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
          }).formatToParts(eventDate);
          const h = Number(parts.find((p) => p.type === "hour")?.value || 0) % 24;
          const m = Number(parts.find((p) => p.type === "minute")?.value || 0);
          return h * 60 + m;
        } catch {
          return eventDate.getUTCHours() * 60 + eventDate.getUTCMinutes();
        }
      };

      const parseShiftMin = (hhmm: unknown): number | null => {
        if (typeof hhmm !== "string") return null;
        const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
        if (!m) return null;
        return Number(m[1]) * 60 + Number(m[2]);
      };

      const formatShift12h = (hhmm: string): string => {
        const [hS, mS] = hhmm.split(":");
        const h = Number(hS);
        const m = Number(mS);
        const suf = h >= 12 ? "PM" : "AM";
        const h12 = h % 12 === 0 ? 12 : h % 12;
        return `${h12}:${String(m).padStart(2, "0")} ${suf}`;
      };

      const formatDur = (mins: number): string => {
        const safe = Math.max(0, Math.round(mins));
        const h = Math.floor(safe / 60);
        const m = safe % 60;
        if (h === 0) return `${m}m`;
        if (m === 0) return `${h}h`;
        return `${h}h ${m}m`;
      };

      // Read optional shift times safely (works even if columns are not yet migrated)
      let shiftStartTime: string | null = null;
      let shiftEndTime: string | null = null;
      const shiftRes = await adminClient
        .from("profiles")
        .select("shift_start_time, shift_end_time")
        .eq("id", caller.id)
        .maybeSingle();
      if (!shiftRes.error && shiftRes.data) {
        if (parseShiftMin(shiftRes.data.shift_start_time) !== null) {
          shiftStartTime = String(shiftRes.data.shift_start_time).trim();
        }
        if (parseShiftMin(shiftRes.data.shift_end_time) !== null) {
          shiftEndTime = String(shiftRes.data.shift_end_time).trim();
        }
      }

      const workerName = String(caller.full_name || "A team member").trim();
      const kind = eventType === "checkout" ? "attendance_checkout" : "attendance_checkin";
      const placeSuffix = outletName ? ` · ${outletName}` : "";

      const buildCopyForTz = (tz: string) => {
        const timeText = formatExactTime(tz);
        const eventMin = getLocalMinutes(tz);
        const startMin = parseShiftMin(shiftStartTime);
        const endMin = parseShiftMin(shiftEndTime);

        if (eventType !== "checkout") {
          if (startMin !== null && shiftStartTime) {
            const lateMins = eventMin - startMin;
            if (lateMins >= 1 && lateMins < 720) {
              return {
                title: "Late check-in",
                msg: `${workerName} checked in at ${timeText} (shift ${formatShift12h(shiftStartTime)} · ${formatDur(lateMins)} late)${placeSuffix}`,
              };
            }
          }
          return {
            title: "Staff checked in",
            msg: `${workerName} checked in at ${timeText}${placeSuffix}`,
          };
        }

        if (endMin !== null && shiftEndTime) {
          let diff = eventMin - endMin;
          if (diff < -720) diff += 1440;
          if (diff > 720) diff -= 1440;
          if (diff <= -1) {
            return {
              title: "Early check-out",
              msg: `${workerName} checked out at ${timeText} (shift ends ${formatShift12h(shiftEndTime)} · ${formatDur(Math.abs(diff))} early)${placeSuffix}`,
            };
          }
          if (diff >= 1) {
            return {
              title: "Overtime check-out",
              msg: `${workerName} checked out at ${timeText} (shift ends ${formatShift12h(shiftEndTime)} · +${formatDur(diff)} OT)${placeSuffix}`,
            };
          }
        }
        return {
          title: "Staff checked out",
          msg: `${workerName} checked out at ${timeText}${placeSuffix}`,
        };
      };

      let delivered = 0;
      let failed = 0;
      const goneIds: string[] = [];

      // Group subscriptions by each manager's local timezone so the timestamp matches their clock
      const byTz = new Map<string, PushSubscriptionRow[]>();
      (subs as PushSubscriptionRow[]).forEach((s) => {
        const userTz = s.user_id ? prefByUser.get(s.user_id)?.timezone : undefined;
        const tz = isValidTimezone(userTz) ? userTz : fallbackTz;
        const arr = byTz.get(tz) || [];
        arr.push(s);
        byTz.set(tz, arr);
      });

      for (const [tz, group] of byTz.entries()) {
        const { title, msg } = buildCopyForTz(tz);
        const res = await sendPushToSubscriptions(group, {
          title,
          body: msg,
          url: "/?tab=team",
          tag: `attendance-${kind}-${caller.id}-${eventDate.toISOString().slice(0, 10)}`,
          renotify: true,
          data: { kind, workerId: caller.id, eventType },
        });
        delivered += res.delivered;
        failed += res.failed;
        goneIds.push(...res.goneIds);
      }

      if (goneIds.length > 0) {
        await adminClient.from("push_subscriptions").delete().in("id", goneIds);
      }

      const fallbackCopy = buildCopyForTz(fallbackTz);
      await adminClient
        .from("notification_dispatch_log")
        .insert({
          restaurant_id: caller.restaurant_id,
          user_id: caller.id,
          kind,
          day_key: eventDate.toISOString().slice(0, 10),
          dedupe_key: `${kind}:${caller.id}:${eventDate.toISOString().slice(0, 10)}`,
          title: fallbackCopy.title,
          body: fallbackCopy.msg,
          delivered_count: delivered,
          failed_count: failed,
        })
        .then(() => undefined, () => undefined);

      return json({ ok: true, delivered, failed });
    }

    if (action === "notify_holiday") {
      if (caller.role !== "owner" && caller.role !== "manager") {
        return json({ error: "Only managers or owners can announce holidays" }, 403);
      }
      if (!vapid.configured) {
        return json({ ok: false, reason: "vapid_not_configured", delivered: 0 });
      }

      const holidayId = typeof body?.holidayId === "string" ? body.holidayId.trim() : "";
      if (!holidayId) {
        return json({ error: "holidayId is required" }, 400);
      }

      const { data: holiday } = await adminClient
        .from("holidays")
        .select("id, restaurant_id, title, holiday_date, details")
        .eq("id", holidayId)
        .eq("restaurant_id", caller.restaurant_id)
        .maybeSingle();

      if (!holiday) {
        return json({ error: "Holiday not found" }, 404);
      }

      const { data: workers } = await adminClient
        .from("profiles")
        .select("id")
        .eq("restaurant_id", caller.restaurant_id)
        .eq("role", "worker");

      const targetIds = (workers || []).map((w: { id: string }) => w.id);
      if (targetIds.length === 0) {
        return json({ ok: true, delivered: 0, failed: 0 });
      }

      const { data: prefsRows } = await adminClient
        .from("notification_preferences")
        .select("user_id, push_enabled, notice_alerts")
        .in("user_id", targetIds);

      const optedOut = new Set(
        (prefsRows || [])
          .filter(
            (p: { push_enabled?: boolean; notice_alerts?: boolean }) =>
              p.push_enabled === false || p.notice_alerts === false,
          )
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

      let dateText = String(holiday.holiday_date || "");
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateText)) {
        const [y, m, d] = dateText.split("-").map(Number);
        dateText = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
          timeZone: "UTC",
          weekday: "short",
          month: "short",
          day: "numeric",
        });
      }

      const title = `Holiday: ${holiday.title || "Upcoming holiday"}`;
      const detailSuffix = holiday.details ? ` — ${String(holiday.details).trim()}` : "";
      const msg = `${dateText}${detailSuffix}`.slice(0, 200);

      const result = await sendPushToSubscriptions(subs as PushSubscriptionRow[], {
        title: title.slice(0, 120),
        body: msg,
        url: "/?tab=tasks",
        tag: `holiday-${holiday.id}`,
        renotify: true,
        data: { kind: "holiday", holidayId: holiday.id },
      });

      if (result.goneIds.length > 0) {
        await adminClient.from("push_subscriptions").delete().in("id", result.goneIds);
      }

      await adminClient
        .from("notification_dispatch_log")
        .upsert(
          {
            restaurant_id: caller.restaurant_id,
            user_id: caller.id,
            kind: "holiday",
            day_key: String(holiday.holiday_date || new Date().toISOString().slice(0, 10)),
            dedupe_key: `holiday:${holiday.id}`,
            title: title.slice(0, 120),
            body: msg,
            delivered_count: result.delivered,
            failed_count: result.failed,
          },
          { onConflict: "dedupe_key", ignoreDuplicates: true },
        )
        .then(() => undefined, () => undefined);

      return json({ ok: true, ...result });
    }

    if (action === "notify_query_created") {
      if (!vapid.configured) {
        return json({ ok: false, reason: "vapid_not_configured", delivered: 0 });
      }

      const queryId = typeof body?.queryId === "string" ? body.queryId.trim() : "";
      if (!queryId) {
        return json({ error: "queryId is required" }, 400);
      }

      const { data: queryRow } = await adminClient
        .from("queries")
        .select("id, restaurant_id, worker_id, category, message, created_at")
        .eq("id", queryId)
        .eq("restaurant_id", caller.restaurant_id)
        .maybeSingle();

      if (!queryRow) {
        return json({ error: "Query not found" }, 404);
      }

      const isManagerOrOwner = caller.role === "owner" || caller.role === "manager";
      if (!isManagerOrOwner && queryRow.worker_id !== caller.id) {
        return json({ error: "Not authorized for this query" }, 403);
      }

      const isOverdueAlert = String(queryRow.message || "").startsWith("Overdue task:");

      const { data: managers } = await adminClient
        .from("profiles")
        .select("id")
        .eq("restaurant_id", caller.restaurant_id)
        .in("role", ["owner", "manager"]);

      const managerIds = (managers || [])
        .map((m: { id: string }) => m.id)
        // Avoid notifying the exact manager/owner who triggered the overdue auto-log on their own screen
        .filter((id: string) => !(isManagerOrOwner && isOverdueAlert && id === caller.id));

      if (managerIds.length === 0) {
        return json({ ok: true, delivered: 0, failed: 0 });
      }

      const { data: prefsRows } = await adminClient
        .from("notification_preferences")
        .select("user_id, push_enabled, overdue_alerts")
        .in("user_id", managerIds);

      const optedOut = new Set(
        (prefsRows || [])
          .filter((p: { push_enabled?: boolean; overdue_alerts?: boolean }) =>
            p.push_enabled === false || (isOverdueAlert && p.overdue_alerts === false),
          )
          .map((p: { user_id: string }) => p.user_id),
      );

      const allowedIds = managerIds.filter((id: string) => !optedOut.has(id));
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

      const { data: workerProfile } = await adminClient
        .from("profiles")
        .select("full_name")
        .eq("id", queryRow.worker_id)
        .maybeSingle();

      const workerName = String(workerProfile?.full_name || caller.full_name || "Staff member").trim();
      const kind = isOverdueAlert ? "manager_overdue" : "query_created";
      const catLabel = queryRow.category === "supply"
        ? "Supply request"
        : queryRow.category === "shift"
        ? "Shift request"
        : queryRow.category === "issue"
        ? "Issue report"
        : "Staff query";
      const title = isOverdueAlert ? "Delayed task alert" : `${catLabel} from ${workerName}`;
      const msg = String(queryRow.message || "").slice(0, 200);

      const result = await sendPushToSubscriptions(subs as PushSubscriptionRow[], {
        title: title.slice(0, 120),
        body: msg,
        url: "/?tab=inbox",
        tag: `query-${queryRow.id}`,
        renotify: true,
        data: { kind, queryId: queryRow.id, workerId: queryRow.worker_id },
      });

      if (result.goneIds.length > 0) {
        await adminClient.from("push_subscriptions").delete().in("id", result.goneIds);
      }

      await adminClient
        .from("notification_dispatch_log")
        .upsert(
          {
            restaurant_id: caller.restaurant_id,
            user_id: queryRow.worker_id,
            kind,
            day_key: new Date().toISOString().slice(0, 10),
            dedupe_key: `query_created:${queryRow.id}`,
            title: title.slice(0, 120),
            body: msg,
            delivered_count: result.delivered,
            failed_count: result.failed,
          },
          { onConflict: "dedupe_key", ignoreDuplicates: true },
        )
        .then(() => undefined, () => undefined);

      return json({ ok: true, ...result });
    }

    if (action === "notify_query_replied") {
      if (caller.role !== "owner" && caller.role !== "manager") {
        return json({ error: "Only managers or owners can send query replies" }, 403);
      }
      if (!vapid.configured) {
        return json({ ok: false, reason: "vapid_not_configured", delivered: 0 });
      }

      const queryId = typeof body?.queryId === "string" ? body.queryId.trim() : "";
      if (!queryId) {
        return json({ error: "queryId is required" }, 400);
      }

      const { data: queryRow } = await adminClient
        .from("queries")
        .select("id, restaurant_id, worker_id, message, manager_reply, replied_at")
        .eq("id", queryId)
        .eq("restaurant_id", caller.restaurant_id)
        .maybeSingle();

      if (!queryRow || !queryRow.manager_reply) {
        return json({ error: "Replied query not found" }, 404);
      }

      const { data: pref } = await adminClient
        .from("notification_preferences")
        .select("push_enabled")
        .eq("user_id", queryRow.worker_id)
        .maybeSingle();

      if (pref?.push_enabled === false) {
        return json({ ok: true, delivered: 0, failed: 0 });
      }

      const { data: subs } = await adminClient
        .from("push_subscriptions")
        .select("id, endpoint, p256dh, auth, user_id")
        .eq("restaurant_id", caller.restaurant_id)
        .eq("enabled", true)
        .eq("user_id", queryRow.worker_id);

      if (!subs || subs.length === 0) {
        return json({ ok: true, delivered: 0, failed: 0 });
      }

      const senderName = String(caller.full_name || "Manager").trim();
      const title = `Reply from ${senderName}`;
      const msg = String(queryRow.manager_reply || "").trim().slice(0, 200);

      const result = await sendPushToSubscriptions(subs as PushSubscriptionRow[], {
        title: title.slice(0, 120),
        body: msg,
        url: "/?tab=query",
        tag: `query-reply-${queryRow.id}`,
        renotify: true,
        data: { kind: "query_replied", queryId: queryRow.id },
      });

      if (result.goneIds.length > 0) {
        await adminClient.from("push_subscriptions").delete().in("id", result.goneIds);
      }

      await adminClient
        .from("notification_dispatch_log")
        .insert({
          restaurant_id: caller.restaurant_id,
          user_id: queryRow.worker_id,
          kind: "query_replied",
          day_key: new Date().toISOString().slice(0, 10),
          dedupe_key: `query_replied:${queryRow.id}:${queryRow.replied_at || Date.now()}`,
          title: title.slice(0, 120),
          body: msg,
          delivered_count: result.delivered,
          failed_count: result.failed,
        })
        .then(() => undefined, () => undefined);

      return json({ ok: true, ...result });
    }

    return json({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    console.error("push-subscribe error:", err);
    return json({ error: "Internal server error" }, 500);
  }
});
