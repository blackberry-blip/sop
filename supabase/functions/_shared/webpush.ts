// Shared Web Push helpers for Supabase Edge Functions (Deno runtime)
// Private VAPID keys remain strictly on the server in Deno.env.

import webpush from "npm:web-push@3.6.7";

export interface PushSubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_id?: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  renotify?: boolean;
  data?: Record<string, unknown>;
}

const ALLOWED_PUSH_HOST_SUFFIXES = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "push.apple.com",
  "push.services.mozilla.com",
  "notify.windows.com",
  "push.samsung.com",
  "push.opera.com",
  "mtalk.google.com",
];

/**
 * Validates that a browser push endpoint is HTTPS and targets a recognized
 * Web Push delivery service (blocks loopback, private IPs, and arbitrary hosts).
 */
export function isValidPushEndpoint(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== "string" || rawUrl.length < 16 || rawUrl.length > 2048) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":")) {
    return false;
  }
  return ALLOWED_PUSH_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`),
  );
}

/** Ensures notification click URLs stay strictly on the app's own origin. */
export function sanitizeRelativeUrl(raw: unknown): string {
  if (typeof raw !== "string") return "/";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return "/";
  return trimmed;
}

export function getVapidConfig() {
  const publicKey = (Deno.env.get("VAPID_PUBLIC_KEY") || "").trim();
  const privateKey = (Deno.env.get("VAPID_PRIVATE_KEY") || "").trim();
  const subject = (Deno.env.get("VAPID_SUBJECT") || "mailto:support@sopfast.app").trim();
  const configured = Boolean(publicKey && privateKey);
  return { publicKey, privateKey, subject, configured };
}

export function configureWebPush() {
  const cfg = getVapidConfig();
  if (!cfg.configured) return null;
  webpush.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
  return cfg;
}

export async function sendPushToSubscriptions(
  subscriptions: PushSubscriptionRow[],
  payload: PushPayload,
): Promise<{ delivered: number; failed: number; goneIds: string[] }> {
  const cfg = configureWebPush();
  if (!cfg) {
    return { delivered: 0, failed: subscriptions.length, goneIds: [] };
  }

  const safePayload = JSON.stringify({
    title: String(payload.title || "SOP-Fast").slice(0, 120),
    body: String(payload.body || "").slice(0, 320),
    url: sanitizeRelativeUrl(payload.url || "/"),
    tag: String(payload.tag || "sop-fast").slice(0, 80),
    renotify: Boolean(payload.renotify),
    data: payload.data || {},
  });

  let delivered = 0;
  let failed = 0;
  const goneIds: string[] = [];

  await Promise.all(
    subscriptions.map(async (sub) => {
      if (!isValidPushEndpoint(sub.endpoint) || !sub.p256dh || !sub.auth) {
        failed += 1;
        goneIds.push(sub.id);
        return;
      }
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          safePayload,
          { TTL: 3600 },
        );
        delivered += 1;
      } catch (err: unknown) {
        failed += 1;
        const statusCode = Number((err as { statusCode?: number })?.statusCode || 0);
        if (statusCode === 404 || statusCode === 410) {
          goneIds.push(sub.id);
        }
      }
    }),
  );

  return { delivered, failed, goneIds };
}

/** Constant-time string comparison for cron secret checks. */
export function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const ab = encoder.encode(a);
  const bb = encoder.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i += 1) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}
