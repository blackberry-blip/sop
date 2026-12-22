import { supabase, isMockSupabase } from './supabase.js';

const LOCAL_PREFS_KEY = 'sop_fast_notif_prefs_v1';

export const DEFAULT_NOTIFICATION_PREFS = {
  push_enabled: true,
  task_reminders: true,
  overdue_alerts: true,
  notice_alerts: true,
  reminder_minutes_before: 15,
  timezone: detectDeviceTimezone(),
};

export function detectDeviceTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function isPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function isIosBrowserTab() {
  if (typeof window === 'undefined') return false;
  const ua = String(navigator.userAgent || '').toLowerCase();
  const isIos = /iphone|ipad|ipod/.test(ua);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
  return isIos && !isStandalone;
}

export function getNotificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function readLocalPrefs(userId) {
  try {
    const raw = localStorage.getItem(LOCAL_PREFS_KEY);
    const map = raw ? JSON.parse(raw) : {};
    return map?.[userId] ? { ...DEFAULT_NOTIFICATION_PREFS, ...map[userId] } : null;
  } catch {
    return null;
  }
}

function writeLocalPrefs(userId, prefs) {
  if (!userId) return;
  try {
    const raw = localStorage.getItem(LOCAL_PREFS_KEY);
    const map = raw ? JSON.parse(raw) : {};
    map[userId] = prefs;
    localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

async function getReadyRegistration() {
  if (!('serviceWorker' in navigator)) {
    throw new Error('Service workers are not supported on this browser.');
  }
  const existing = await navigator.serviceWorker.getRegistration('/sw.js');
  if (existing) {
    await navigator.serviceWorker.ready;
    return existing;
  }
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  return reg;
}

export async function getCurrentPushSubscription() {
  if (!isPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    if (!reg) return null;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function fetchPushServerStatus() {
  const envPublicKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim();
  if (isMockSupabase) {
    return { configured: false, publicKey: envPublicKey || null, activeDevices: 0, preferences: null, reachable: false };
  }
  try {
    const { data, error } = await supabase.functions.invoke('push-subscribe', {
      body: { action: 'status' },
    });
    if (error || !data) {
      return {
        configured: Boolean(envPublicKey),
        publicKey: envPublicKey || null,
        activeDevices: 0,
        preferences: null,
        reachable: false,
      };
    }
    return {
      configured: Boolean(data.configured),
      publicKey: data.publicKey || envPublicKey || null,
      activeDevices: Number(data.activeDevices || 0),
      preferences: data.preferences || null,
      reachable: true,
    };
  } catch {
    return {
      configured: Boolean(envPublicKey),
      publicKey: envPublicKey || null,
      activeDevices: 0,
      preferences: null,
      reachable: false,
    };
  }
}

export async function loadNotificationPreferences(userId) {
  if (!userId) return { ...DEFAULT_NOTIFICATION_PREFS };
  if (!isMockSupabase) {
    const { data, error } = await supabase
      .from('notification_preferences')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    if (!error && data) {
      const merged = { ...DEFAULT_NOTIFICATION_PREFS, ...data };
      writeLocalPrefs(userId, merged);
      return merged;
    }
  }
  return readLocalPrefs(userId) || { ...DEFAULT_NOTIFICATION_PREFS };
}

export async function saveNotificationPreferences(userId, restaurantId, updates) {
  const current = readLocalPrefs(userId) || { ...DEFAULT_NOTIFICATION_PREFS };
  const next = {
    ...current,
    ...updates,
    reminder_minutes_before: Math.max(
      5,
      Math.min(180, Number(updates.reminder_minutes_before ?? current.reminder_minutes_before) || 15)
    ),
    timezone: updates.timezone || current.timezone || detectDeviceTimezone(),
    updated_at: new Date().toISOString(),
  };

  writeLocalPrefs(userId, next);

  if (isMockSupabase) return { data: next, error: null };

  const { error } = await supabase.from('notification_preferences').upsert(
    {
      user_id: userId,
      restaurant_id: restaurantId,
      push_enabled: Boolean(next.push_enabled),
      task_reminders: Boolean(next.task_reminders),
      overdue_alerts: Boolean(next.overdue_alerts),
      notice_alerts: Boolean(next.notice_alerts),
      reminder_minutes_before: next.reminder_minutes_before,
      timezone: next.timezone,
      updated_at: next.updated_at,
    },
    { onConflict: 'user_id' }
  );

  if (error) {
    const msg = String(error.message || '');
    // Ignore missing-table error gracefully until migration is applied
    if (/schema cache|relation .*notification_preferences.* does not exist/i.test(msg) || error.code === 'PGRST205' || error.code === '42P01') {
      return { data: next, error: null, localOnly: true };
    }
    return { data: next, error };
  }
  return { data: next, error: null };
}

export async function enableDevicePush({ publicKey, timezone }) {
  if (!isPushSupported()) {
    return { ok: false, error: 'Push notifications are not supported on this browser.' };
  }
  if (!publicKey) {
    return {
      ok: false,
      error: 'Push keys are not configured on the server yet. Ask your admin to set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in Supabase Edge Function secrets.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, error: 'Notification permission was blocked. Allow notifications in browser settings.' };
  }

  const reg = await getReadyRegistration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  const payload = sub.toJSON();
  const { data, error } = await supabase.functions.invoke('push-subscribe', {
    body: {
      action: 'subscribe',
      subscription: payload,
      timezone: timezone || detectDeviceTimezone(),
      platform: navigator.platform || '',
    },
  });

  if (error || data?.error) {
    return {
      ok: false,
      error: data?.error || error?.message || 'Could not save notification subscription on the server.',
    };
  }

  return { ok: true, subscription: sub };
}

export async function disableDevicePush() {
  try {
    const sub = await getCurrentPushSubscription();
    const endpoint = sub?.endpoint || '';
    if (sub) {
      await sub.unsubscribe();
    }
    if (!isMockSupabase) {
      await supabase.functions.invoke('push-subscribe', {
        body: { action: 'unsubscribe', endpoint },
      });
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Could not disable notifications.' };
  }
}

export async function sendTestPush() {
  if (isMockSupabase) {
    return { ok: false, error: 'Connect Supabase and deploy the push functions to send test alerts.' };
  }
  const { data, error } = await supabase.functions.invoke('push-subscribe', {
    body: { action: 'test' },
  });
  if (error || data?.error) {
    return {
      ok: false,
      error: data?.error || error?.message || 'Could not send test push notification.',
    };
  }
  return { ok: true, delivered: Number(data?.delivered || 0), failed: Number(data?.failed || 0) };
}

export async function notifyNoticePush(noticeId) {
  if (!noticeId || isMockSupabase) return;
  try {
    await supabase.functions.invoke('push-subscribe', {
      body: { action: 'notify_notice', noticeId },
    });
  } catch {
    // Non-blocking best-effort broadcast
  }
}
