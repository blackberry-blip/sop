import { supabase } from './supabase.js';
import { todayKey } from './api.js';
import { notifyAttendancePush } from './pushNotifications.js';

const ATTENDANCE_LOCAL_KEY = 'sop_fast_attendance_logs_v1';
const CHECKOUT_LOCAL_KEY = 'sop_fast_attendance_checkouts_v1';
const WORK_HOURS_LOCAL_KEY = 'sop_fast_staff_work_hours_v1';
export const ATTENDANCE_CHANGED_EVENT = 'sop-fast-attendance-changed';

const makeId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });

function isMissingAttendanceTableError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    /schema cache|could not find the table|relation .*attendance_logs.* does not exist/i.test(msg)
  );
}

function isMissingCheckOutColumnError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    /checked_out_at|schema cache|column .* does not exist/i.test(msg)
  );
}

function readCheckOutMap() {
  try {
    const raw = localStorage.getItem(CHECKOUT_LOCAL_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveCheckOutFallback(workerId, dayKey, checkedOutAt, logId = null) {
  if (!workerId && !logId) return;
  try {
    const map = readCheckOutMap();
    if (logId) {
      map[`id:${logId}`] = checkedOutAt;
    } else if (workerId && dayKey) {
      map[`${workerId}:${dayKey}`] = checkedOutAt;
    }
    localStorage.setItem(CHECKOUT_LOCAL_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ATTENDANCE_CHANGED_EVENT));
  }
}

function clearCheckOutFallback(workerId, dayKey, logId = null) {
  try {
    const map = readCheckOutMap();
    let changed = false;
    if (logId && map[`id:${logId}`]) {
      delete map[`id:${logId}`];
      changed = true;
    }
    const legacyKey = workerId && dayKey ? `${workerId}:${dayKey}` : null;
    if (legacyKey && map[legacyKey]) {
      delete map[legacyKey];
      changed = true;
    }
    if (changed) {
      localStorage.setItem(CHECKOUT_LOCAL_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore storage errors
  }
}

function mergeCheckOuts(rows = []) {
  const map = readCheckOutMap();
  return rows.map((row) => {
    if (row.checked_out_at) return row;
    const byId = row.id ? map[`id:${row.id}`] : null;
    if (byId) return { ...row, checked_out_at: byId };
    const localOut = map[`${row.worker_id}:${row.day_key}`];
    if (localOut) {
      const inMs = row.checked_in_at ? new Date(row.checked_in_at).getTime() : 0;
      const outMs = new Date(localOut).getTime();
      if (!Number.isFinite(inMs) || !Number.isFinite(outMs) || outMs >= inMs) {
        return { ...row, checked_out_at: localOut };
      }
    }
    return row;
  });
}

function readLocal() {
  try {
    const raw = localStorage.getItem(ATTENDANCE_LOCAL_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal(rows) {
  try {
    localStorage.setItem(ATTENDANCE_LOCAL_KEY, JSON.stringify(rows));
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ATTENDANCE_CHANGED_EVENT));
  }
}

export const QR_ROTATION_SECONDS = 10;

export function getRotationSlot(nowMs = Date.now()) {
  return Math.floor(nowMs / (QR_ROTATION_SECONDS * 1000));
}

export function getSecondsUntilNextRotation(nowMs = Date.now()) {
  const periodMs = QR_ROTATION_SECONDS * 1000;
  const remainingMs = periodMs - (nowMs % periodMs);
  return Math.max(1, Math.min(QR_ROTATION_SECONDS, Math.ceil(remainingMs / 1000)));
}

/** Deterministic 6-digit code rotating every 10 seconds per outlet + day */
export function getDailyCode6(outletId = 'main', dayKey = todayKey(), slot = getRotationSlot()) {
  const seed = `${outletId}|${dayKey}|${slot}|SOP_FAST_ATT_V2`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = (Math.abs(hash) % 900000) + 100000;
  return String(num);
}

export function getDailyQrPayload(outletId, dayKey = todayKey(), slot = getRotationSlot()) {
  const code = getDailyCode6(outletId, dayKey, slot);
  return `SOPQR|${outletId}|${dayKey}|${slot}|${code}`;
}

export function verifyDailyQrInput(
  rawInput,
  validOutlets = [],
  dayKey = todayKey(),
  nowMs = Date.now()
) {
  const input = String(rawInput || '').trim();
  if (!input) return { ok: false, error: 'Scan the live QR code or enter the 6-digit backup code.' };

  const currentSlot = getRotationSlot(nowMs);
  const acceptedSlots = [currentSlot, currentSlot - 1, currentSlot + 1];

  if (input.startsWith('SOPQR|')) {
    const parts = input.split('|');
    if (parts.length !== 5) {
      return { ok: false, error: 'QR code expired. Please scan the latest QR code on screen.' };
    }
    const [, qrOutletId, qrDay, qrSlotRaw, qrCode] = parts;
    const qrSlot = Number(qrSlotRaw);
    if (qrDay !== dayKey || !Number.isFinite(qrSlot) || !acceptedSlots.includes(qrSlot)) {
      return { ok: false, error: 'This QR code expired. Scan the new code showing on screen.' };
    }
    const expected = getDailyCode6(qrOutletId, dayKey, qrSlot);
    if (qrCode !== expected) {
      return { ok: false, error: 'QR code does not match the current rotation.' };
    }
    const outlet = validOutlets.find((o) => o.id === qrOutletId) || validOutlets[0] || { id: qrOutletId };
    return { ok: true, outlet, method: 'qr' };
  }

  // Fallback: 6-digit manual rotating backup code (accept current + adjacent slot for boundary safety)
  const digits = input.replace(/\D/g, '');
  if (digits.length === 6) {
    for (const o of validOutlets) {
      for (const slot of acceptedSlots) {
        if (getDailyCode6(o.id, dayKey, slot) === digits) {
          return { ok: true, outlet: o, method: 'code' };
        }
      }
    }
    return { ok: false, error: 'Code expired or incorrect. Enter the live 6-digit backup code from screen.' };
  }

  return { ok: false, error: 'Invalid QR code or 6-digit backup code.' };
}

/** Haversine distance in meters between two GPS coordinates */
export function calculateDistanceMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function getCurrentPositionPromise() {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('GPS is not supported on this device/browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
      },
      (err) => {
        if (err.code === 1) reject(new Error('Location permission denied. Allow location access to verify attendance.'));
        else if (err.code === 2) reject(new Error('Could not detect GPS location. Try stepping near a window.'));
        else reject(new Error('GPS timed out. Please try again.'));
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 }
    );
  });
}

export async function listAttendanceLogs({ restaurantId, workerId, dayKey } = {}) {
  let query = supabase.from('attendance_logs').select('*').order('checked_in_at', { ascending: false });
  if (restaurantId) query = query.eq('restaurant_id', restaurantId);
  if (workerId) query = query.eq('worker_id', workerId);
  if (dayKey) query = query.eq('day_key', dayKey);

  const { data, error } = await query;
  if (!error) {
    const merged = mergeCheckOuts(data || []);
    merged.sort((a, b) => String(b.checked_in_at || '').localeCompare(String(a.checked_in_at || '')));
    return { data: merged, error: null };
  }
  if (!isMissingAttendanceTableError(error)) return { data: [], error };

  let rows = readLocal();
  if (restaurantId) rows = rows.filter((r) => r.restaurant_id === restaurantId);
  if (workerId) rows = rows.filter((r) => r.worker_id === workerId);
  if (dayKey) rows = rows.filter((r) => r.day_key === dayKey);
  const merged = mergeCheckOuts(rows);
  merged.sort((a, b) => String(b.checked_in_at || '').localeCompare(String(a.checked_in_at || '')));
  return { data: merged, error: null };
}

export async function recordAttendanceCheckIn({
  restaurantId,
  outletId,
  workerId,
  dayKey = todayKey(),
  lat = null,
  lng = null,
  distanceMeters = null,
  method = 'qr',
}) {
  const payload = {
    restaurant_id: restaurantId,
    outlet_id: outletId || null,
    worker_id: workerId,
    day_key: dayKey,
    checked_in_at: new Date().toISOString(),
    lat,
    lng,
    distance_meters: distanceMeters,
    method,
  };

  const { data, error } = await supabase.from('attendance_logs').insert(payload).select().single();
  if (!error) {
    clearCheckOutFallback(workerId, dayKey, data?.id);
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(ATTENDANCE_CHANGED_EVENT));
    notifyAttendancePush({
      eventType: 'checkin',
      eventTime: data?.checked_in_at || payload.checked_in_at,
      outletId: data?.outlet_id || outletId || null,
    });
    return { data, error: null };
  }
  if (!isMissingAttendanceTableError(error)) {
    // Legacy UNIQUE(worker_id, day_key) constraint: reopen shift for today by updating the existing row
    if (/duplicate|unique/i.test(String(error.message || ''))) {
      const updatePayload = {
        outlet_id: payload.outlet_id,
        checked_in_at: payload.checked_in_at,
        checked_out_at: null,
        lat: payload.lat,
        lng: payload.lng,
        distance_meters: payload.distance_meters,
        method: payload.method,
      };
      let { data: updated, error: updateErr } = await supabase
        .from('attendance_logs')
        .update(updatePayload)
        .eq('worker_id', workerId)
        .eq('day_key', dayKey)
        .select()
        .single();

      if (updateErr && isMissingCheckOutColumnError(updateErr)) {
        const { checked_out_at: _omit, ...withoutCheckout } = updatePayload;
        const retry = await supabase
          .from('attendance_logs')
          .update(withoutCheckout)
          .eq('worker_id', workerId)
          .eq('day_key', dayKey)
          .select()
          .single();
        updated = retry.data;
        updateErr = retry.error;
      }

      if (!updateErr && updated) {
        clearCheckOutFallback(workerId, dayKey, updated.id);
        if (typeof window !== 'undefined') window.dispatchEvent(new Event(ATTENDANCE_CHANGED_EVENT));
        notifyAttendancePush({
          eventType: 'checkin',
          eventTime: updated.checked_in_at || payload.checked_in_at,
          outletId: updated.outlet_id || outletId || null,
        });
        return { data: { ...updated, checked_out_at: null }, error: null };
      }

      // Soft fallback if RLS prevents updating the existing unique row
      clearCheckOutFallback(workerId, dayKey, updated?.id);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event(ATTENDANCE_CHANGED_EVENT));
      notifyAttendancePush({
        eventType: 'checkin',
        eventTime: payload.checked_in_at,
        outletId: outletId || null,
      });
      return { data: { ...payload, checked_out_at: null }, error: null };
    }
    return { data: null, error };
  }

  const rows = readLocal();
  const merged = mergeCheckOuts(rows);
  const active = merged.find(
    (r) => r.worker_id === workerId && r.day_key === dayKey && !r.checked_out_at
  );
  if (active) return { data: active, error: null };

  clearCheckOutFallback(workerId, dayKey, null);
  const newRow = { id: makeId(), ...payload, checked_out_at: null };
  writeLocal([newRow, ...rows]);
  notifyAttendancePush({
    eventType: 'checkin',
    eventTime: newRow.checked_in_at,
    outletId: newRow.outlet_id || outletId || null,
  });
  return { data: newRow, error: null };
}

export async function recordAttendanceCheckOut({ log, workerId, dayKey = todayKey() }) {
  const targetWorkerId = workerId || log?.worker_id;
  const targetDayKey = dayKey || log?.day_key || todayKey();
  const checkedOutAt = new Date().toISOString();

  // Always update local fallback immediately so UI stays consistent even before migration
  if (log?.id) {
    const { data, error } = await supabase
      .from('attendance_logs')
      .update({ checked_out_at: checkedOutAt })
      .eq('id', log.id)
      .select()
      .single();
    if (!error && data) {
      saveCheckOutFallback(targetWorkerId, targetDayKey, data.checked_out_at || checkedOutAt, log.id);
      notifyAttendancePush({
        eventType: 'checkout',
        eventTime: data.checked_out_at || checkedOutAt,
        outletId: data.outlet_id || log?.outlet_id || null,
      });
      return { data, error: null };
    }
    if (error && !isMissingAttendanceTableError(error) && !isMissingCheckOutColumnError(error)) {
      // RLS might block update before migration — store locally and return soft success
      saveCheckOutFallback(targetWorkerId, targetDayKey, checkedOutAt, log.id);
      notifyAttendancePush({
        eventType: 'checkout',
        eventTime: checkedOutAt,
        outletId: log?.outlet_id || null,
      });
      return { data: { ...log, checked_out_at: checkedOutAt }, error: null };
    }
  }

  saveCheckOutFallback(targetWorkerId, targetDayKey, checkedOutAt, log?.id || null);
  const rows = readLocal();
  let updatedLocal = false;
  const nextRows = rows.map((r) => {
    if (log?.id) {
      if (r.id === log.id) {
        updatedLocal = true;
        return { ...r, checked_out_at: checkedOutAt };
      }
      return r;
    }
    if (
      !updatedLocal &&
      r.worker_id === targetWorkerId &&
      r.day_key === targetDayKey &&
      !r.checked_out_at
    ) {
      updatedLocal = true;
      return { ...r, checked_out_at: checkedOutAt };
    }
    return r;
  });
  writeLocal(nextRows);
  return {
    data: { ...(log || { worker_id: targetWorkerId, day_key: targetDayKey }), checked_out_at: checkedOutAt },
    error: null,
  };
}

export function isMissingWorkHoursColumnError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    /work_hours|schema cache|column .* does not exist/i.test(msg)
  );
}

function readWorkHoursMap() {
  try {
    const raw = localStorage.getItem(WORK_HOURS_LOCAL_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getWorkerWorkHours(worker) {
  if (!worker) return null;
  const dbVal = Number(worker.work_hours);
  if (Number.isFinite(dbVal) && dbVal > 0) return dbVal;
  const map = readWorkHoursMap();
  const localVal = Number(map[worker.id]);
  if (Number.isFinite(localVal) && localVal > 0) return localVal;
  return null;
}

export function saveWorkerWorkHoursFallback(workerId, hours) {
  if (!workerId) return;
  try {
    const map = readWorkHoursMap();
    const num = Number(hours);
    if (Number.isFinite(num) && num > 0) {
      map[workerId] = num;
    } else {
      delete map[workerId];
    }
    localStorage.setItem(WORK_HOURS_LOCAL_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function deleteWorkerWorkHoursFallback(workerId) {
  if (!workerId) return;
  try {
    const map = readWorkHoursMap();
    delete map[workerId];
    localStorage.setItem(WORK_HOURS_LOCAL_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function formatDurationMinutes(totalMinutes) {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

/**
 * Returns early check-out details only when check-in, check-out, and positive
 * shift work hours exist. Returns null otherwise.
 * Callers should display output ONLY when result?.isEarly is true.
 */
export function evaluateEarlyCheckOut(log, workHours) {
  const targetHours = Number(workHours);
  if (!log?.checked_in_at || !log?.checked_out_at || !Number.isFinite(targetHours) || targetHours <= 0) {
    return null;
  }
  const startMs = new Date(log.checked_in_at).getTime();
  const endMs = new Date(log.checked_out_at).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) return null;

  const workedMinutes = Math.max(0, Math.round((endMs - startMs) / 60000));
  const targetMinutes = Math.round(targetHours * 60);
  const diffMinutes = targetMinutes - workedMinutes;
  const isEarly = diffMinutes > 0;

  return {
    isEarly,
    workedMinutes,
    targetMinutes,
    earlyMinutes: isEarly ? diffMinutes : 0,
    earlyLabel: isEarly ? formatDurationMinutes(diffMinutes) : '',
    workedLabel: formatDurationMinutes(workedMinutes),
    targetHours,
  };
}

