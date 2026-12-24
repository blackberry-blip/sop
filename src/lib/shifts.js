import { supabase } from './supabase.js';
import { formatDueTime } from './dueTime.js';
import { formatDurationMinutes } from './attendance.js';

const SHIFT_LOCAL_KEY = 'sop_fast_staff_shift_v1';
export const SHIFT_CHANGED_EVENT = 'sop-fast-shift-changed';

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function readShiftMap() {
  try {
    const raw = localStorage.getItem(SHIFT_LOCAL_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeShiftMap(map) {
  try {
    localStorage.setItem(SHIFT_LOCAL_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function emitShiftChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(SHIFT_CHANGED_EVENT));
  }
}

export function isValidShiftTime(value) {
  return TIME_RE.test(String(value || '').trim());
}

export function shiftTimeToMinutes(hhmm) {
  if (!isValidShiftTime(hhmm)) return null;
  const [h, m] = String(hhmm).trim().split(':').map(Number);
  return h * 60 + m;
}

export function computeShiftDurationMinutes(startTime, endTime) {
  const s = shiftTimeToMinutes(startTime);
  const e = shiftTimeToMinutes(endTime);
  if (s === null || e === null) return null;
  let diff = e - s;
  if (diff <= 0) diff += 1440; // overnight shift support
  if (diff < 15 || diff > 1440) return null;
  return diff;
}

export function normalizeShiftSchedule(input) {
  if (!input) return null;
  const startTime = String(input.startTime || input.shift_start_time || '').trim();
  const endTime = String(input.endTime || input.shift_end_time || '').trim();
  if (!startTime && !endTime) return null;
  if (startTime && !isValidShiftTime(startTime)) return null;
  if (endTime && !isValidShiftTime(endTime)) return null;
  const durationMinutes =
    startTime && endTime ? computeShiftDurationMinutes(startTime, endTime) : null;
  return {
    startTime: startTime || null,
    endTime: endTime || null,
    durationMinutes,
  };
}

export function formatShiftLabel(shift) {
  if (!shift) return '';
  if (shift.startTime && shift.endTime) {
    return `${formatDueTime(shift.startTime)} – ${formatDueTime(shift.endTime)}`;
  }
  if (shift.startTime) return `In ${formatDueTime(shift.startTime)}`;
  if (shift.endTime) return `Out ${formatDueTime(shift.endTime)}`;
  return '';
}

export function isMissingShiftColumnError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    /shift_start_time|shift_end_time|schema cache|column .* does not exist/i.test(msg)
  );
}

export function getWorkerShift(worker) {
  if (!worker) return null;
  const dbStart = isValidShiftTime(worker.shift_start_time) ? worker.shift_start_time : null;
  const dbEnd = isValidShiftTime(worker.shift_end_time) ? worker.shift_end_time : null;
  if (dbStart || dbEnd) {
    return {
      startTime: dbStart,
      endTime: dbEnd,
      durationMinutes: dbStart && dbEnd ? computeShiftDurationMinutes(dbStart, dbEnd) : null,
    };
  }
  if (!worker.id) return null;
  const map = readShiftMap();
  const stored = map[worker.id];
  if (stored && (isValidShiftTime(stored.startTime) || isValidShiftTime(stored.endTime))) {
    const startTime = isValidShiftTime(stored.startTime) ? stored.startTime : null;
    const endTime = isValidShiftTime(stored.endTime) ? stored.endTime : null;
    return {
      startTime,
      endTime,
      durationMinutes: startTime && endTime ? computeShiftDurationMinutes(startTime, endTime) : null,
    };
  }
  return null;
}

export function saveWorkerShiftFallback(workerId, shift) {
  if (!workerId) return;
  const map = readShiftMap();
  if (shift && (shift.startTime || shift.endTime)) {
    map[workerId] = {
      startTime: shift.startTime || null,
      endTime: shift.endTime || null,
    };
  } else {
    delete map[workerId];
  }
  writeShiftMap(map);
  emitShiftChanged();
}

export function deleteWorkerShiftFallback(workerId) {
  if (!workerId) return;
  const map = readShiftMap();
  if (workerId in map) {
    delete map[workerId];
    writeShiftMap(map);
    emitShiftChanged();
  }
}

export async function saveWorkerShift(workerId, shift) {
  if (!workerId) return { error: new Error('Missing staff member ID.') };
  const clean = normalizeShiftSchedule(shift);
  saveWorkerShiftFallback(workerId, clean);

  const payload = {
    shift_start_time: clean?.startTime || null,
    shift_end_time: clean?.endTime || null,
  };
  const { error } = await supabase.from('profiles').update(payload).eq('id', workerId);
  if (error && !isMissingShiftColumnError(error)) {
    return { error };
  }
  return { error: null, localFallback: Boolean(error) };
}

function getDateAtHHMM(dayKey, hhmm) {
  if (!dayKey || !isValidShiftTime(hhmm)) return null;
  const [y, m, d] = String(dayKey).split('-').map(Number);
  const [hh, mm] = String(hhmm).split(':').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  return new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
}

export function getShiftBoundsMs(dayKey, shift) {
  if (!dayKey || !shift) return { startMs: null, endMs: null };
  const startMs = shift.startTime ? getDateAtHHMM(dayKey, shift.startTime) : null;
  let endMs = shift.endTime ? getDateAtHHMM(dayKey, shift.endTime) : null;
  if (startMs !== null && endMs !== null && endMs <= startMs) {
    endMs += 86400000; // overnight shift ends next day
  }
  return { startMs, endMs };
}

export function isBeforeShiftStart(shift, dayKey, nowMs = Date.now()) {
  if (!shift?.startTime || !dayKey) return false;
  const { startMs } = getShiftBoundsMs(dayKey, shift);
  if (startMs === null) return false;
  return nowMs < startMs;
}

/**
 * Evaluates punctuality, worked duration, early checkout, and overtime for a
 * single attendance day against the staff member's shift check-in/check-out
 * schedule (and optional workHours fallback).
 */
export function evaluateShiftAttendance({
  log = null,
  shift = null,
  workHours = null,
  dayKey,
  nowMs = Date.now(),
}) {
  const { startMs, endMs } = getShiftBoundsMs(dayKey, shift);
  const targetHours = Number(workHours);
  const hasWorkHours = Number.isFinite(targetHours) && targetHours > 0;
  const targetMinutes =
    shift?.durationMinutes ||
    (hasWorkHours ? Math.round(targetHours * 60) : null);

  if (!log) {
    const beforeStart = startMs !== null && nowMs < startMs;
    return {
      status: beforeStart ? 'scheduled' : 'absent',
      beforeStart,
      startMs,
      endMs,
      isLateCheckIn: false,
      lateCheckInMinutes: 0,
      lateCheckInLabel: '',
      isEarlyCheckOut: false,
      earlyCheckOutMinutes: 0,
      earlyCheckOutLabel: '',
      isOvertime: false,
      overtimeMinutes: 0,
      overtimeLabel: '',
      workedMinutes: 0,
      workedLabel: '',
    };
  }

  const inMs = log.checked_in_at ? new Date(log.checked_in_at).getTime() : null;
  const outMs = log.checked_out_at ? new Date(log.checked_out_at).getTime() : null;
  const effectiveEndMs = outMs !== null && Number.isFinite(outMs) ? outMs : nowMs;

  const workedMinutes =
    inMs !== null && Number.isFinite(inMs) && effectiveEndMs >= inMs
      ? Math.max(0, Math.round((effectiveEndMs - inMs) / 60000))
      : 0;

  // Late check-in (1-minute grace avoids rounding noise)
  let lateCheckInMinutes = 0;
  if (inMs !== null && Number.isFinite(inMs) && startMs !== null) {
    const diff = Math.floor((inMs - startMs) / 60000);
    if (diff >= 1) lateCheckInMinutes = diff;
  }

  // Overtime: prefer scheduled check-out time; fall back to workHours target
  let overtimeMinutes = 0;
  if (endMs !== null && Number.isFinite(effectiveEndMs)) {
    const diff = Math.floor((effectiveEndMs - endMs) / 60000);
    if (diff >= 1) overtimeMinutes = diff;
  } else if (targetMinutes !== null && workedMinutes > targetMinutes) {
    overtimeMinutes = workedMinutes - targetMinutes;
  }

  // Early check-out (only once checked out)
  let earlyCheckOutMinutes = 0;
  if (outMs !== null && Number.isFinite(outMs)) {
    if (endMs !== null) {
      const diff = Math.floor((endMs - outMs) / 60000);
      if (diff >= 1) earlyCheckOutMinutes = diff;
    } else if (targetMinutes !== null && workedMinutes < targetMinutes) {
      earlyCheckOutMinutes = targetMinutes - workedMinutes;
    }
  }

  return {
    status: outMs ? 'checked_out' : 'on_duty',
    beforeStart: false,
    startMs,
    endMs,
    isLateCheckIn: lateCheckInMinutes > 0,
    lateCheckInMinutes,
    lateCheckInLabel: lateCheckInMinutes > 0 ? formatDurationMinutes(lateCheckInMinutes) : '',
    isEarlyCheckOut: earlyCheckOutMinutes > 0,
    earlyCheckOutMinutes,
    earlyCheckOutLabel: earlyCheckOutMinutes > 0 ? formatDurationMinutes(earlyCheckOutMinutes) : '',
    isOvertime: overtimeMinutes > 0,
    overtimeMinutes,
    overtimeLabel: overtimeMinutes > 0 ? formatDurationMinutes(overtimeMinutes) : '',
    workedMinutes,
    workedLabel: workedMinutes > 0 ? formatDurationMinutes(workedMinutes) : '0m',
  };
}

/**
 * Formats a concise, detailed attendance notification for managers/owners:
 * - Late check-in (when shift start time is set and passed)
 * - Early check-out (when shift end time is set and left early)
 * - Overtime check-out (when shift end time is set and left after)
 * - Normal check-in / check-out otherwise
 */
export function buildAttendanceAlertCopy({
  workerName = 'A team member',
  eventType = 'checkin',
  eventIso,
  shift = null,
  dayKey,
  outletName = '',
}) {
  const safeName = String(workerName || 'A team member').trim();
  const isOut = eventType === 'checkout';
  const d = eventIso ? new Date(eventIso) : new Date();
  const eventMs = Number.isNaN(d.getTime()) ? Date.now() : d.getTime();
  const timeStr = new Date(eventMs).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
  const placeSuffix = outletName ? ` · ${outletName}` : '';
  const resolvedDayKey =
    dayKey && /^\d{4}-\d{2}-\d{2}$/.test(dayKey)
      ? dayKey
      : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
          d.getDate()
        ).padStart(2, '0')}`;

  const { startMs, endMs } = getShiftBoundsMs(resolvedDayKey, shift);

  if (!isOut) {
    if (startMs !== null) {
      const lateMins = Math.floor((eventMs - startMs) / 60000);
      if (lateMins >= 1) {
        return {
          title: 'Late check-in',
          body: `${safeName} checked in at ${timeStr} (shift ${formatDueTime(shift.startTime)} · ${formatDurationMinutes(lateMins)} late)${placeSuffix}`,
          flag: 'late_checkin',
        };
      }
    }
    return {
      title: 'Staff checked in',
      body: `${safeName} checked in at ${timeStr}${placeSuffix}`,
      flag: 'checkin',
    };
  }

  if (endMs !== null) {
    const earlyMins = Math.floor((endMs - eventMs) / 60000);
    if (earlyMins >= 1) {
      return {
        title: 'Early check-out',
        body: `${safeName} checked out at ${timeStr} (shift ends ${formatDueTime(shift.endTime)} · ${formatDurationMinutes(earlyMins)} early)${placeSuffix}`,
        flag: 'early_checkout',
      };
    }
    const otMins = Math.floor((eventMs - endMs) / 60000);
    if (otMins >= 1) {
      return {
        title: 'Overtime check-out',
        body: `${safeName} checked out at ${timeStr} (shift ends ${formatDueTime(shift.endTime)} · +${formatDurationMinutes(otMins)} OT)${placeSuffix}`,
        flag: 'overtime_checkout',
      };
    }
  }

  return {
    title: 'Staff checked out',
    body: `${safeName} checked out at ${timeStr}${placeSuffix}`,
    flag: 'checkout',
  };
}

