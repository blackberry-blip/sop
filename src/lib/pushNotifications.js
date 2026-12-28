import { supabase, isMockSupabase } from './supabase.js';

const LOCAL_PREFS_KEY = 'sop_fast_notif_prefs_v1';

export const DEFAULT_NOTIFICATION_PREFS = {
  push_enabled: true,
  task_reminders: true,
  overdue_alerts: true,
  overdue_repeat_minutes: 30,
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
  const isIos =
    /iphone|ipad|ipod/.test(ua) ||
    (/macintosh/.test(ua) && Number(navigator.maxTouchPoints || 0) > 1);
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
    const nextRaw = JSON.stringify(map);
    if (nextRaw === raw) return;
    localStorage.setItem(LOCAL_PREFS_KEY, nextRaw);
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

async function extractFunctionError(error, fallback) {
  if (!error) return fallback;
  try {
    if (error.context && typeof error.context.json === 'function') {
      const ctx = await error.context.json();
      if (ctx?.error) return String(ctx.error);
    }
  } catch {
    // ignore json parse errors
  }
  return error.message || fallback;
}

async function invokePush(body) {
  let session = null;
  try {
    const { data } = await supabase.auth.getSession();
    session = data?.session || null;
  } catch {
    session = null;
  }

  // If token is missing or expires within 30s, try refreshing once
  const expMs = session?.expires_at ? session.expires_at * 1000 : 0;
  if (!session?.access_token || (expMs && expMs - Date.now() < 30000)) {
    try {
      const { data } = await supabase.auth.refreshSession();
      if (data?.session?.access_token) session = data.session;
    } catch {
      // keep existing session if refresh fails
    }
  }

  const options = { body };
  if (session?.access_token) {
    options.headers = { Authorization: `Bearer ${session.access_token}` };
  }
  return await supabase.functions.invoke('push-subscribe', options);
}

export async function fetchPushServerStatus() {
  const envPublicKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim();
  if (isMockSupabase) {
    return { configured: false, publicKey: envPublicKey || null, activeDevices: 0, preferences: null, reachable: false, authError: false };
  }
  try {
    const { data, error } = await invokePush({ action: 'status' });
    if (error || !data) {
      const msg = String(error?.message || '');
      const status = Number(error?.context?.status || 0);
      const authError = status === 401 || /401|unauthorized|invalid.*token/i.test(msg);
      return {
        configured: Boolean(envPublicKey) && !authError,
        publicKey: envPublicKey || null,
        activeDevices: 0,
        preferences: null,
        reachable: false,
        authError,
      };
    }
    return {
      configured: Boolean(data.configured),
      publicKey: data.publicKey || envPublicKey || null,
      activeDevices: Number(data.activeDevices || 0),
      preferences: data.preferences || null,
      reachable: true,
      authError: false,
    };
  } catch {
    return {
      configured: Boolean(envPublicKey),
      publicKey: envPublicKey || null,
      activeDevices: 0,
      preferences: null,
      reachable: false,
      authError: false,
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
    overdue_repeat_minutes: Math.max(
      10,
      Math.min(120, Number(updates.overdue_repeat_minutes ?? current.overdue_repeat_minutes) || 30)
    ),
    timezone: updates.timezone || current.timezone || detectDeviceTimezone(),
    updated_at: new Date().toISOString(),
  };

  writeLocalPrefs(userId, next);

  if (isMockSupabase) return { data: next, error: null };

  const basePayload = {
    user_id: userId,
    restaurant_id: restaurantId,
    push_enabled: Boolean(next.push_enabled),
    task_reminders: Boolean(next.task_reminders),
    overdue_alerts: Boolean(next.overdue_alerts),
    notice_alerts: Boolean(next.notice_alerts),
    reminder_minutes_before: next.reminder_minutes_before,
    timezone: next.timezone,
    updated_at: next.updated_at,
  };

  let { error } = await supabase.from('notification_preferences').upsert(
    { ...basePayload, overdue_repeat_minutes: next.overdue_repeat_minutes },
    { onConflict: 'user_id' }
  );

  if (error && /overdue_repeat_minutes|PGRST204|42703/i.test(`${error.code || ''} ${error.message || ''}`)) {
    ({ error } = await supabase.from('notification_preferences').upsert(basePayload, { onConflict: 'user_id' }));
  }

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
  const { data, error } = await invokePush({
    action: 'subscribe',
    subscription: payload,
    timezone: timezone || detectDeviceTimezone(),
    platform: navigator.platform || '',
  });

  if (error || data?.error) {
    const detail = data?.error || (await extractFunctionError(error, 'Could not save notification subscription on the server.'));
    return { ok: false, error: detail };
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
      await invokePush({ action: 'unsubscribe', endpoint });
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
  const { data, error } = await invokePush({ action: 'test' });
  if (error || data?.error) {
    const detail = data?.error || (await extractFunctionError(error, 'Could not send test push notification.'));
    return { ok: false, error: detail };
  }
  return { ok: true, delivered: Number(data?.delivered || 0), failed: Number(data?.failed || 0) };
}

export async function notifyNoticePush(noticeId) {
  if (!noticeId || isMockSupabase) return;
  try {
    await invokePush({ action: 'notify_notice', noticeId });
  } catch {
    // Non-blocking best-effort broadcast
  }
}

export async function notifyTaskAssignedPush(sopId, workerIds = []) {
  if (!sopId || !Array.isArray(workerIds) || workerIds.length === 0 || isMockSupabase) return { ok: false };
  try {
    const { data, error } = await invokePush({ action: 'notify_task_assigned', sopId, workerIds });
    if (error || data?.error) {
      console.warn('[Churmuri Task] Task assigned push failed:', data?.error || error?.message || error);
      return { ok: false, error: data?.error || error?.message };
    }
    return { ok: true, ...data };
  } catch (err) {
    console.warn('[Churmuri Task] Task assigned push exception:', err);
    return { ok: false, error: err?.message };
  }
}

export async function notifyTaskCompletedPush(completionId) {
  if (!completionId || isMockSupabase) return { ok: false };
  try {
    const { data, error } = await invokePush({ action: 'notify_task_completed', completionId });
    if (error || data?.error) {
      console.warn('[Churmuri Task] Task completed push failed:', data?.error || error?.message || error);
      return { ok: false, error: data?.error || error?.message };
    }
    return { ok: true, ...data };
  } catch (err) {
    console.warn('[Churmuri Task] Task completed push exception:', err);
    return { ok: false, error: err?.message };
  }
}

export async function notifyTaskRejectedPush(completionId, reason = '') {
  if (!completionId || isMockSupabase) return { ok: false };
  try {
    const { data, error } = await invokePush({ action: 'notify_task_rejected', completionId, reason });
    if (error || data?.error) {
      console.warn('[Churmuri Task] Redo push failed:', data?.error || error?.message || error);
      return { ok: false, error: data?.error || error?.message };
    }
    return { ok: true, ...data };
  } catch (err) {
    console.warn('[Churmuri Task] Redo push exception:', err);
    return { ok: false, error: err?.message };
  }
}

export async function notifyTaskApprovedPush(completionId) {
  if (!completionId || isMockSupabase) return { ok: false };
  try {
    const { data, error } = await invokePush({ action: 'notify_task_approved', completionId });
    if (error || data?.error) {
      console.warn('[Churmuri Task] Approval push failed:', data?.error || error?.message || error);
      return { ok: false, error: data?.error || error?.message };
    }
    return { ok: true, ...data };
  } catch (err) {
    console.warn('[Churmuri Task] Approval push exception:', err);
    return { ok: false, error: err?.message };
  }
}

export async function notifyAttendancePush({ eventType, eventTime, outletId = null }) {
  if (isMockSupabase) return { ok: false };
  try {
    const { data, error } = await invokePush({
      action: 'notify_attendance',
      eventType: eventType === 'checkout' ? 'checkout' : 'checkin',
      eventTime: eventTime || new Date().toISOString(),
      timezone: detectDeviceTimezone(),
      outletId,
    });
    if (error || data?.error) {
      console.warn('[Churmuri Task] Attendance push failed:', data?.error || error?.message || error);
      return { ok: false, error: data?.error || error?.message };
    }
    return { ok: true, ...data };
  } catch (err) {
    console.warn('[Churmuri Task] Attendance push exception:', err);
    return { ok: false, error: err?.message };
  }
}

export async function notifyHolidayPush(holidayId) {
  if (!holidayId || isMockSupabase) return { ok: false };
  try {
    const { data, error } = await invokePush({ action: 'notify_holiday', holidayId });
    if (error || data?.error) {
      console.warn('[Churmuri Task] Holiday push failed:', data?.error || error?.message || error);
      return { ok: false, error: data?.error || error?.message };
    }
    return { ok: true, ...data };
  } catch (err) {
    console.warn('[Churmuri Task] Holiday push exception:', err);
    return { ok: false, error: err?.message };
  }
}

export async function notifyQueryCreatedPush(queryId) {
  if (!queryId || isMockSupabase) return { ok: false };
  try {
    const { data, error } = await invokePush({ action: 'notify_query_created', queryId });
    if (error || data?.error) {
      console.warn('[Churmuri Task] Query push failed:', data?.error || error?.message || error);
      return { ok: false, error: data?.error || error?.message };
    }
    return { ok: true, ...data };
  } catch (err) {
    console.warn('[Churmuri Task] Query push exception:', err);
    return { ok: false, error: err?.message };
  }
}

export async function notifyQueryRepliedPush(queryId) {
  if (!queryId || isMockSupabase) return { ok: false };
  try {
    const { data, error } = await invokePush({ action: 'notify_query_replied', queryId });
    if (error || data?.error) {
      console.warn('[Churmuri Task] Query reply push failed:', data?.error || error?.message || error);
      return { ok: false, error: data?.error || error?.message };
    }
    return { ok: true, ...data };
  } catch (err) {
    console.warn('[Churmuri Task] Query reply push exception:', err);
    return { ok: false, error: err?.message };
  }
}

export const IN_APP_ALERT_EVENT = 'sop-fast-in-app-alert';
const recentInAppAlerts = new Map();

export function claimInAppAlertDedupe(key, windowMs = 10000) {
  if (!key) return true;
  const now = Date.now();
  // Prune stale keys periodically
  if (recentInAppAlerts.size > 80) {
    for (const [k, ts] of recentInAppAlerts.entries()) {
      if (now - ts > windowMs) recentInAppAlerts.delete(k);
    }
  }
  const prev = recentInAppAlerts.get(key);
  if (prev && now - prev < windowMs) return false;
  recentInAppAlerts.set(key, now);
  return true;
}

export function emitInAppAlert({ title, body = '', url = '/', kind = 'default', dedupeKey = '' }) {
  if (typeof window === 'undefined') return;
  const safeKey = dedupeKey || `${kind}:${title}:${body}`;
  if (!claimInAppAlertDedupe(safeKey)) return;
  window.dispatchEvent(
    new CustomEvent(IN_APP_ALERT_EVENT, {
      detail: { title, body, url, kind, dedupeKey: safeKey },
    })
  );
}

// ============================================================================
// Custom In-App Alert Chime (Web Audio API — no external audio files needed)
// Note: Android/iOS OS settings govern background/lock-screen push sounds.
// ============================================================================
const SOUND_PREF_KEY = 'sop_fast_notif_sound_v1';

export function isAlertSoundEnabled() {
  try {
    const raw = localStorage.getItem(SOUND_PREF_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function setAlertSoundEnabled(enabled) {
  try {
    localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

let sharedAudioCtx = null;
function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  return sharedAudioCtx;
}

function withReadyAudio(cb) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const run = () => {
    try {
      cb(ctx);
    } catch {
      // ignore autoplay/audio errors
    }
  };
  if (ctx.state === 'suspended') {
    ctx.resume().then(run).catch(() => {});
  } else {
    run();
  }
}

export function playNotificationChime(kind = 'default', force = false) {
  if (!force && !isAlertSoundEnabled()) return;

  const patterns = {
    task_completed: [
      { freq: 587.33, offset: 0, dur: 0.14 },
      { freq: 783.99, offset: 0.12, dur: 0.14 },
      { freq: 1046.5, offset: 0.24, dur: 0.26 },
    ],
    task_approved: [
      { freq: 523.25, offset: 0, dur: 0.13 },
      { freq: 659.25, offset: 0.1, dur: 0.13 },
      { freq: 783.99, offset: 0.2, dur: 0.16 },
      { freq: 1046.5, offset: 0.3, dur: 0.28 },
    ],
    task_rejected: [
      { freq: 523.25, offset: 0, dur: 0.14 },
      { freq: 415.3, offset: 0.14, dur: 0.2 },
    ],
    task_assigned: [
      { freq: 523.25, offset: 0, dur: 0.15 },
      { freq: 659.25, offset: 0.13, dur: 0.24 },
    ],
    attendance_checkin: [
      { freq: 440, offset: 0, dur: 0.12 },
      { freq: 659.25, offset: 0.1, dur: 0.22 },
    ],
    attendance_checkout: [
      { freq: 659.25, offset: 0, dur: 0.12 },
      { freq: 440, offset: 0.1, dur: 0.22 },
    ],
    holiday: [
      { freq: 587.33, offset: 0, dur: 0.14 },
      { freq: 739.99, offset: 0.12, dur: 0.14 },
      { freq: 880, offset: 0.24, dur: 0.28 },
    ],
    notice: [
      { freq: 659.25, offset: 0, dur: 0.14 },
      { freq: 880, offset: 0.12, dur: 0.24 },
    ],
    task_overdue: [
      { freq: 440, offset: 0, dur: 0.14 },
      { freq: 440, offset: 0.2, dur: 0.18 },
    ],
    manager_overdue: [
      { freq: 440, offset: 0, dur: 0.14 },
      { freq: 440, offset: 0.2, dur: 0.18 },
    ],
    query_created: [
      { freq: 587.33, offset: 0, dur: 0.12 },
      { freq: 783.99, offset: 0.11, dur: 0.22 },
    ],
    query_replied: [
      { freq: 523.25, offset: 0, dur: 0.11 },
      { freq: 659.25, offset: 0.1, dur: 0.12 },
      { freq: 783.99, offset: 0.2, dur: 0.22 },
    ],
    default: [
      { freq: 659.25, offset: 0, dur: 0.14 },
      { freq: 880, offset: 0.12, dur: 0.22 },
    ],
  };

  const notes = patterns[kind] || patterns.default;
  withReadyAudio((ctx) => {
    const now = ctx.currentTime;
    notes.forEach(({ freq, offset, dur }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.18, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.03);
    });
  });
}

function playWarmTone(ctx, { freq, start, dur, volume = 0.11, overtoneGain = 0.035, type = 'sine' }) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + dur + 0.03);

  if (overtoneGain > 0) {
    const over = ctx.createOscillator();
    const oGain = ctx.createGain();
    over.type = 'triangle';
    over.frequency.setValueAtTime(freq * 2, start);
    oGain.gain.setValueAtTime(0.0001, start);
    oGain.gain.exponentialRampToValueAtTime(overtoneGain, start + 0.01);
    oGain.gain.exponentialRampToValueAtTime(0.0001, start + dur * 0.55);
    over.connect(oGain);
    oGain.connect(ctx.destination);
    over.start(start);
    over.stop(start + dur * 0.6 + 0.02);
  }
}

/** Soft, warm major-third pop for checking off a single step */
export function playStepDoneSound() {
  if (!isAlertSoundEnabled()) return;
  withReadyAudio((ctx) => {
    const now = ctx.currentTime;
    playWarmTone(ctx, { freq: 523.25, start: now, dur: 0.18, volume: 0.085, overtoneGain: 0.02 });
    playWarmTone(ctx, { freq: 659.25, start: now + 0.055, dur: 0.24, volume: 0.095, overtoneGain: 0.026 });
  });
}

/** Subtle gentle downward tap when unchecking a step */
export function playStepUndoSound() {
  if (!isAlertSoundEnabled()) return;
  withReadyAudio((ctx) => {
    const now = ctx.currentTime;
    playWarmTone(ctx, { freq: 440, start: now, dur: 0.09, volume: 0.04, overtoneGain: 0 });
    playWarmTone(ctx, { freq: 349.23, start: now + 0.035, dur: 0.1, volume: 0.03, overtoneGain: 0 });
  });
}

/** Uplifting warm major-9th celebration chime when completing an entire task */
export function playTaskCompleteSound() {
  if (!isAlertSoundEnabled()) return;
  withReadyAudio((ctx) => {
    const now = ctx.currentTime;
    // Gentle warm bass root bloom
    playWarmTone(ctx, { freq: 261.63, start: now, dur: 0.85, volume: 0.06, overtoneGain: 0 });
    // Ascending feel-good major-9th shimmer arpeggio
    const chime = [
      { freq: 523.25, offset: 0.0, dur: 0.36, vol: 0.09, ot: 0.024 },
      { freq: 659.25, offset: 0.07, dur: 0.4, vol: 0.095, ot: 0.028 },
      { freq: 783.99, offset: 0.14, dur: 0.46, vol: 0.1, ot: 0.032 },
      { freq: 987.77, offset: 0.22, dur: 0.56, vol: 0.09, ot: 0.026 },
      { freq: 1046.5, offset: 0.31, dur: 0.78, vol: 0.115, ot: 0.035 },
    ];
    chime.forEach((n) => {
      playWarmTone(ctx, {
        freq: n.freq,
        start: now + n.offset,
        dur: n.dur,
        volume: n.vol,
        overtoneGain: n.ot,
      });
    });
  });
}

