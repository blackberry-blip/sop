import { supabase } from './supabase.js';
import { todayKey } from './api.js';

const ATTENDANCE_LOCAL_KEY = 'sop_fast_attendance_logs_v1';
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

/** Deterministic daily rotating 6-digit code per outlet + day */
export function getDailyCode6(outletId = 'main', dayKey = todayKey()) {
  const seed = `${outletId}|${dayKey}|SOP_FAST_ATT_V1`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = (Math.abs(hash) % 900000) + 100000;
  return String(num);
}

export function getDailyQrPayload(outletId, dayKey = todayKey()) {
  const code = getDailyCode6(outletId, dayKey);
  return `SOPQR|${outletId}|${dayKey}|${code}`;
}

export function verifyDailyQrInput(rawInput, validOutlets = [], dayKey = todayKey()) {
  const input = String(rawInput || '').trim();
  if (!input) return { ok: false, error: 'Scan the QR code or enter today’s 6-digit code.' };

  if (input.startsWith('SOPQR|')) {
    const parts = input.split('|');
    if (parts.length !== 4) return { ok: false, error: 'Invalid attendance QR code.' };
    const [, qrOutletId, qrDay, qrCode] = parts;
    if (qrDay !== dayKey) return { ok: false, error: 'This QR code has expired. Please scan today’s code.' };
    const expected = getDailyCode6(qrOutletId, dayKey);
    if (qrCode !== expected) return { ok: false, error: 'QR code does not match today’s rotation.' };
    const outlet = validOutlets.find((o) => o.id === qrOutletId) || validOutlets[0] || { id: qrOutletId };
    return { ok: true, outlet, method: 'qr' };
  }

  // Fallback: 6-digit manual daily code
  const digits = input.replace(/\D/g, '');
  if (digits.length === 6) {
    for (const o of validOutlets) {
      if (getDailyCode6(o.id, dayKey) === digits) {
        return { ok: true, outlet: o, method: 'code' };
      }
    }
    return { ok: false, error: 'Incorrect daily code. Ask your manager for today’s code.' };
  }

  return { ok: false, error: 'Invalid QR code or 6-digit code.' };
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
  if (!error) return { data: data || [], error: null };
  if (!isMissingAttendanceTableError(error)) return { data: [], error };

  let rows = readLocal();
  if (restaurantId) rows = rows.filter((r) => r.restaurant_id === restaurantId);
  if (workerId) rows = rows.filter((r) => r.worker_id === workerId);
  if (dayKey) rows = rows.filter((r) => r.day_key === dayKey);
  rows.sort((a, b) => String(b.checked_in_at || '').localeCompare(String(a.checked_in_at || '')));
  return { data: rows, error: null };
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
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(ATTENDANCE_CHANGED_EVENT));
    return { data, error: null };
  }
  if (!isMissingAttendanceTableError(error)) {
    // Already checked in today
    if (/duplicate|unique/i.test(String(error.message || ''))) {
      return { data: payload, error: null };
    }
    return { data: null, error };
  }

  const rows = readLocal();
  const existing = rows.find((r) => r.worker_id === workerId && r.day_key === dayKey);
  if (existing) return { data: existing, error: null };

  const newRow = { id: makeId(), ...payload };
  writeLocal([newRow, ...rows]);
  return { data: newRow, error: null };
}
