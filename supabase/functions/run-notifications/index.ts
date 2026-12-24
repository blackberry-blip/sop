// =====================================================================
// run-notifications Edge Function (Scheduled Cron Job)
// =====================================================================
// Runs every 5 minutes via pg_cron + pg_net (or any authenticated cron).
// Evaluates active SOPs with due_time and sends Web Push alerts even
// when users' phones/browsers are closed:
//   1. Upcoming task reminders (worker's reminder_minutes_before window)
//   2. Overdue alerts to assigned workers
//   3. Overdue alerts to restaurant owners/managers + inbox entry
//
// Protected by CRON_SECRET bearer header (fails closed if unset).
// =====================================================================

import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  constantTimeEqual,
  getVapidConfig,
  sendPushToSubscriptions,
  type PushSubscriptionRow,
} from "../_shared/webpush.ts";

interface LocalClock {
  dayKey: string; // YYYY-MM-DD
  minutesOfDay: number; // 0..1439
}

function getLocalClock(now: Date, timeZone: string): LocalClock {
  let tz = timeZone || "UTC";
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
  } catch {
    tz = "UTC";
  }

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);

  const pick = (type: string) => parts.find((p) => p.type === type)?.value || "00";
  const year = pick("year");
  const month = pick("month");
  const day = pick("day");
  const hour = Number(pick("hour")) % 24;
  const minute = Number(pick("minute"));

  return {
    dayKey: `${year}-${month}-${day}`,
    minutesOfDay: hour * 60 + minute,
  };
}

function parseDueMinutes(dueTime: unknown): number | null {
  if (typeof dueTime !== "string") return null;
  const m = /^(\d{2}):(\d{2})$/.exec(dueTime.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function formatDueLabel(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const cronSecret = (Deno.env.get("CRON_SECRET") || "").trim();
  if (!cronSecret) {
    return new Response(
      JSON.stringify({ error: "CRON_SECRET is not configured on the server." }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    );
  }

  const authHeader = req.headers.get("Authorization") || "";
  const provided = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!provided || !constantTimeEqual(provided, cronSecret)) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    const vapid = getVapidConfig();
    const now = new Date();

    // Load active SOPs that have a configured due_time
    const { data: sops, error: sopsErr } = await adminClient
      .from("sops")
      .select("id, restaurant_id, title, type, due_time, sop_assignments(worker_id)")
      .eq("archived", false)
      .not("due_time", "is", null);

    if (sopsErr) {
      console.error("Failed loading SOPs:", sopsErr);
      return new Response(JSON.stringify({ error: sopsErr.message }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const activeSops = (sops || []).filter((s: { due_time?: string }) => parseDueMinutes(s.due_time) !== null);
    if (activeSops.length === 0) {
      return new Response(JSON.stringify({ ok: true, reminders: 0, overdue: 0, vapidConfigured: vapid.configured }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    const restaurantIds = Array.from(
      new Set(activeSops.map((s: { restaurant_id: string }) => s.restaurant_id)),
    );

    // Load profiles, preferences, push subscriptions, and recent completions (past 36h)
    const sinceIso = new Date(now.getTime() - 36 * 60 * 60 * 1000).toISOString();
    const [
      { data: profiles },
      { data: prefsRows },
      { data: subsRows },
      { data: completions },
    ] = await Promise.all([
      adminClient
        .from("profiles")
        .select("id, restaurant_id, role, full_name")
        .in("restaurant_id", restaurantIds),
      adminClient
        .from("notification_preferences")
        .select("*")
        .in("restaurant_id", restaurantIds),
      adminClient
        .from("push_subscriptions")
        .select("id, endpoint, p256dh, auth, user_id, restaurant_id")
        .eq("enabled", true)
        .in("restaurant_id", restaurantIds),
      adminClient
        .from("completions")
        .select("sop_id, worker_id, day_key, completed_at")
        .not("completed_at", "is", null)
        .gte("completed_at", sinceIso),
    ]);

    const profileMap = new Map<string, { id: string; restaurant_id: string; role: string; full_name: string }>();
    const managersByRest = new Map<string, string[]>();
    for (const p of profiles || []) {
      profileMap.set(p.id, p);
      if (p.role === "owner" || p.role === "manager") {
        const list = managersByRest.get(p.restaurant_id) || [];
        list.push(p.id);
        managersByRest.set(p.restaurant_id, list);
      }
    }

    const prefsMap = new Map<string, {
      push_enabled?: boolean;
      task_reminders?: boolean;
      overdue_alerts?: boolean;
      overdue_repeat_minutes?: number;
      reminder_minutes_before?: number;
      timezone?: string;
    }>();
    for (const pr of prefsRows || []) {
      prefsMap.set(pr.user_id, pr);
    }

    const subsByUser = new Map<string, PushSubscriptionRow[]>();
    for (const s of subsRows || []) {
      if (!s.user_id) continue;
      const list = subsByUser.get(s.user_id) || [];
      list.push(s as PushSubscriptionRow);
      subsByUser.set(s.user_id, list);
    }

    // Track completed tasks by sopId:workerId:dayKey (and one-time completions)
    const completedDaySet = new Set<string>();
    const completedOnceSet = new Set<string>();
    for (const c of completions || []) {
      if (!c.completed_at) continue;
      completedDaySet.add(`${c.sop_id}:${c.worker_id}:${c.day_key}`);
      completedOnceSet.add(`${c.sop_id}:${c.worker_id}`);
    }

    let remindersSent = 0;
    let overdueSent = 0;
    const goneSubIds = new Set<string>();

    const claimDedupeKey = async (entry: {
      restaurant_id: string;
      user_id: string;
      sop_id: string;
      kind: "task_reminder" | "task_overdue" | "manager_overdue";
      day_key: string;
      dedupe_key: string;
      title: string;
      body: string;
    }) => {
      const { error } = await adminClient
        .from("notification_dispatch_log")
        .insert(entry);
      if (error) {
        // Unique constraint violation means this notification was already dispatched
        return false;
      }
      return true;
    };

    const updateDeliveryStats = async (dedupeKey: string, delivered: number, failed: number) => {
      await adminClient
        .from("notification_dispatch_log")
        .update({ delivered_count: delivered, failed_count: failed })
        .eq("dedupe_key", dedupeKey);
    };

    for (const sop of activeSops) {
      const dueMin = parseDueMinutes(sop.due_time);
      if (dueMin === null) continue;
      const dueLabel = formatDueLabel(sop.due_time);
      const assignments: { worker_id: string }[] = Array.isArray(sop.sop_assignments)
        ? sop.sop_assignments
        : [];
      const restaurantManagers = managersByRest.get(sop.restaurant_id) || [];

      for (const a of assignments) {
        const workerId = a.worker_id;
        const worker = profileMap.get(workerId);
        if (!worker) continue;

        const wPrefs = prefsMap.get(workerId) || {};
        const tz = wPrefs.timezone || "UTC";
        const clock = getLocalClock(now, tz);

        const isDone = sop.type === "onetime"
          ? completedOnceSet.has(`${sop.id}:${workerId}`)
          : completedDaySet.has(`${sop.id}:${workerId}:${clock.dayKey}`);
        if (isDone) continue;

        const remindBefore = Math.max(5, Math.min(180, Number(wPrefs.reminder_minutes_before) || 15));
        const inReminderWindow =
          clock.minutesOfDay >= dueMin - remindBefore && clock.minutesOfDay < dueMin;
        const isOverdueWindow =
          clock.minutesOfDay >= dueMin && clock.minutesOfDay < Math.min(1440, dueMin + 360);

        // 1. Upcoming task reminder
        if (
          inReminderWindow &&
          wPrefs.push_enabled !== false &&
          wPrefs.task_reminders !== false
        ) {
          const workerSubs = subsByUser.get(workerId) || [];
          const dedupeKey = `reminder:${clock.dayKey}:${sop.id}:${workerId}`;
          const title = `Task due soon: ${sop.title}`;
          const body = `Due by ${dueLabel}. Open Churmuri Task to complete your checklist.`;

          if (workerSubs.length > 0 && vapid.configured) {
            const claimed = await claimDedupeKey({
              restaurant_id: sop.restaurant_id,
              user_id: workerId,
              sop_id: sop.id,
              kind: "task_reminder",
              day_key: clock.dayKey,
              dedupe_key: dedupeKey,
              title,
              body,
            });
            if (claimed) {
              const res = await sendPushToSubscriptions(workerSubs, {
                title,
                body,
                url: "/",
                tag: dedupeKey,
                renotify: true,
              });
              res.goneIds.forEach((id) => goneSubIds.add(id));
              await updateDeliveryStats(dedupeKey, res.delivered, res.failed);
              if (res.delivered > 0) remindersSent += 1;
            }
          }
        }

        // 2. Delayed task repeating alerts (worker + managers + deduplicated inbox entry)
        if (isOverdueWindow) {
          const minutesLate = Math.max(0, clock.minutesOfDay - dueMin);
          const lateH = Math.floor(minutesLate / 60);
          const lateM = minutesLate % 60;
          const lateLabel =
            minutesLate === 0
              ? "now overdue"
              : lateH === 0
              ? `${lateM}m late`
              : lateM === 0
              ? `${lateH}h late`
              : `${lateH}h ${lateM}m late`;

          const workerRepeatEvery = Math.max(
            10,
            Math.min(120, Number(wPrefs.overdue_repeat_minutes) || 30),
          );
          const workerBucket = Math.floor(minutesLate / workerRepeatEvery);
          const workerOverdueKey = `overdue:${clock.dayKey}:${sop.id}:${workerId}:r${workerBucket}`;
          const workerTitle = `Delayed work: ${sop.title}`;
          const workerBody = `Due at ${dueLabel} (${lateLabel}). Please complete this task.`;

          if (
            wPrefs.push_enabled !== false &&
            wPrefs.overdue_alerts !== false &&
            (subsByUser.get(workerId) || []).length > 0 &&
            vapid.configured
          ) {
            const claimed = await claimDedupeKey({
              restaurant_id: sop.restaurant_id,
              user_id: workerId,
              sop_id: sop.id,
              kind: "task_overdue",
              day_key: clock.dayKey,
              dedupe_key: workerOverdueKey,
              title: workerTitle,
              body: workerBody,
            });
            if (claimed) {
              const res = await sendPushToSubscriptions(subsByUser.get(workerId) || [], {
                title: workerTitle,
                body: workerBody,
                url: `/?tab=tasks&sop=${encodeURIComponent(sop.id)}`,
                tag: `delayed-${clock.dayKey}-${sop.id}-${workerId}`,
                renotify: true,
              });
              res.goneIds.forEach((id) => goneSubIds.add(id));
              await updateDeliveryStats(workerOverdueKey, res.delivered, res.failed);
              if (res.delivered > 0) overdueSent += 1;
            }
          }

          // Alert each manager/owner in the same restaurant at their repeat interval
          for (const mgrId of restaurantManagers) {
            const mPrefs = prefsMap.get(mgrId) || {};
            if (mPrefs.push_enabled === false || mPrefs.overdue_alerts === false) continue;
            const mgrSubs = subsByUser.get(mgrId) || [];
            if (mgrSubs.length === 0 || !vapid.configured) continue;

            const mgrRepeatEvery = Math.max(
              15,
              Math.min(120, Number(mPrefs.overdue_repeat_minutes) || 30),
            );
            const mgrBucket = Math.floor(minutesLate / mgrRepeatEvery);
            const mgrKey = `mgr-overdue:${clock.dayKey}:${sop.id}:${workerId}:${mgrId}:r${mgrBucket}`;
            const mgrTitle = `Delayed work: ${sop.title}`;
            const mgrBody = `${worker.full_name || "Staff"} hasn't finished yet (due ${dueLabel} · ${lateLabel}).`;

            const claimed = await claimDedupeKey({
              restaurant_id: sop.restaurant_id,
              user_id: mgrId,
              sop_id: sop.id,
              kind: "manager_overdue",
              day_key: clock.dayKey,
              dedupe_key: mgrKey,
              title: mgrTitle,
              body: mgrBody,
            });
            if (claimed) {
              const res = await sendPushToSubscriptions(mgrSubs, {
                title: mgrTitle,
                body: mgrBody,
                url: "/?tab=inbox",
                tag: `mgr-delayed-${clock.dayKey}-${sop.id}-${workerId}`,
                renotify: true,
              });
              res.goneIds.forEach((id) => goneSubIds.add(id));
              await updateDeliveryStats(mgrKey, res.delivered, res.failed);
              if (res.delivered > 0) overdueSent += 1;
            }
          }

          // Ensure a deduplicated overdue report also lands in the manager Inbox
          const inboxDedupe = `inbox-overdue:${clock.dayKey}:${sop.id}:${workerId}`;
          const inboxClaimed = await claimDedupeKey({
            restaurant_id: sop.restaurant_id,
            user_id: workerId,
            sop_id: sop.id,
            kind: "manager_overdue",
            day_key: clock.dayKey,
            dedupe_key: inboxDedupe,
            title: `Overdue inbox alert: ${sop.title}`,
            body: `Auto-logged for ${worker.full_name || "staff"} (${clock.dayKey})`,
          });
          if (inboxClaimed) {
            const message = `Overdue task: "${sop.title}" was due by ${dueLabel} (${clock.dayKey}) and has not been completed yet.`;
            await adminClient.from("queries").insert({
              restaurant_id: sop.restaurant_id,
              worker_id: workerId,
              category: "issue",
              message,
              status: "open",
            });
          }
        }
      }
    }

    if (goneSubIds.size > 0) {
      await adminClient
        .from("push_subscriptions")
        .delete()
        .in("id", Array.from(goneSubIds));
    }

    return new Response(
      JSON.stringify({
        ok: true,
        vapidConfigured: vapid.configured,
        remindersSent,
        overdueSent,
        cleanedSubscriptions: goneSubIds.size,
      }),
      { headers: { "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("run-notifications error:", err);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
