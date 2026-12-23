import { supabase } from './supabase.js';
import { createQuery } from './queries.js';
import { formatDueTime } from './dueTime.js';

const LUNCH_SCHEDULE_LOCAL_KEY = 'sop_fast_staff_lunch_v1';
const LUNCH_RETURN_LOCAL_KEY = 'sop_fast_lunch_returns_v1';
const LUNCH_OVERDUE_REPORTED_KEY = 'sop_fast_lunch_overdue_reported_v1';
export const LUNCH_CHANGED_EVENT = 'sop-fast-lunch-changed';

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function readJsonMap(key) {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeJsonMap(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

function emitLunchChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(LUNCH_CHANGED_EVENT));
  }
}

export function isValidHHMM(value) {
  return TIME_RE.test(String(value || '').trim());
}

export function timeToMinutes(hhmm) {
  if (!isValidHHMM(hhmm)) return null;
  const [h, m] = String(hhmm).trim().split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(totalMinutes) {
  const safe = ((Math.round(Number(totalMinutes) || 0) % 1440) + 1440) % 1440;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function addMinutesToHHMM(startTime, durationMinutes) {
  const startMins = timeToMinutes(startTime);
  const dur = Math.round(Number(durationMinutes));
  if (startMins === null || !Number.isFinite(dur) || dur <= 0) return '';
  return minutesToTime(startMins + dur);
}

export function computeLunchDurationMinutes(startTime, endTime) {
  const startMins = timeToMinutes(startTime);
  const endMins = timeToMinutes(endTime);
  if (startMins === null || endMins === null) return null;
  let diff = endMins - startMins;
  if (diff <= 0) diff += 1440;
  if (diff < 1 || diff > 240) return null;
  return diff;
}

export function normalizeLunchSchedule(input) {
  if (!input || !input.enabled) return null;
  const startTime = String(input.startTime || input.lunch_start_time || '').trim();
  if (!isValidHHMM(startTime)) return null;

  let endTime = String(input.endTime || input.lunch_end_time || '').trim();
  let durationMinutes = Number(input.durationMinutes ?? input.lunch_duration_minutes);

  if (input.mode === 'duration' || (!isValidHHMM(endTime) && Number.isFinite(durationMinutes) && durationMinutes > 0)) {
    if (!Number.isFinite(durationMinutes) || durationMinutes < 1 || durationMinutes > 240) return null;
    durationMinutes = Math.round(durationMinutes);
    endTime = addMinutesToHHMM(startTime, durationMinutes);
  } else {
    if (!isValidHHMM(endTime)) return null;
    const computed = computeLunchDurationMinutes(startTime, endTime);
    if (!computed) return null;
    durationMinutes = computed;
  }

  return {
    startTime,
    endTime,
    durationMinutes,
  };
}

export function formatLunchWindowLabel(schedule) {
  if (!schedule?.startTime || !schedule?.endTime) return '';
  return `${formatDueTime(schedule.startTime)} – ${formatDueTime(schedule.endTime)}`;
}

export function isMissingLunchColumnError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    /lunch_start_time|lunch_end_time|lunch_duration_minutes|lunch_returned_at|schema cache|column .* does not exist/i.test(
      msg
    )
  );
}

export function getWorkerLunchSchedule(worker) {
  if (!worker) return null;
  if (isValidHHMM(worker.lunch_start_time)) {
    const endTime = isValidHHMM(worker.lunch_end_time)
      ? worker.lunch_end_time
      : addMinutesToHHMM(worker.lunch_start_time, worker.lunch_duration_minutes);
    const durationMinutes =
      Number(worker.lunch_duration_minutes) > 0
        ? Math.round(Number(worker.lunch_duration_minutes))
        : computeLunchDurationMinutes(worker.lunch_start_time, endTime);
    if (isValidHHMM(endTime) && durationMinutes && durationMinutes <= 240) {
      return {
        startTime: worker.lunch_start_time,
        endTime,
        durationMinutes,
      };
    }
  }
  if (!worker.id) return null;
  const map = readJsonMap(LUNCH_SCHEDULE_LOCAL_KEY);
  const stored = map[worker.id];
  if (stored && isValidHHMM(stored.startTime) && isValidHHMM(stored.endTime) && Number(stored.durationMinutes) > 0) {
    return {
      startTime: stored.startTime,
      endTime: stored.endTime,
      durationMinutes: Math.round(Number(stored.durationMinutes)),
    };
  }
  return null;
}

export function saveWorkerLunchScheduleFallback(workerId, schedule) {
  if (!workerId) return;
  const map = readJsonMap(LUNCH_SCHEDULE_LOCAL_KEY);
  if (schedule && isValidHHMM(schedule.startTime) && isValidHHMM(schedule.endTime)) {
    map[workerId] = {
      startTime: schedule.startTime,
      endTime: schedule.endTime,
      durationMinutes: Math.round(Number(schedule.durationMinutes) || computeLunchDurationMinutes(schedule.startTime, schedule.endTime) || 30),
    };
  } else {
    delete map[workerId];
  }
  writeJsonMap(LUNCH_SCHEDULE_LOCAL_KEY, map);
  emitLunchChanged();
}

export function deleteWorkerLunchScheduleFallback(workerId) {
  if (!workerId) return;
  const map = readJsonMap(LUNCH_SCHEDULE_LOCAL_KEY);
  if (workerId in map) {
    delete map[workerId];
    writeJsonMap(LUNCH_SCHEDULE_LOCAL_KEY, map);
    emitLunchChanged();
  }
}

export async function saveWorkerLunchSchedule(workerId, schedule) {
  if (!workerId) return { error: new Error('Missing staff member ID.') };
  const payload = schedule
    ? {
        lunch_start_time: schedule.startTime,
        lunch_end_time: schedule.endTime,
        lunch_duration_minutes: Math.round(Number(schedule.durationMinutes)),
      }
    : {
        lunch_start_time: null,
        lunch_end_time: null,
        lunch_duration_minutes: null,
      };

  saveWorkerLunchScheduleFallback(workerId, schedule);

  const { error } = await supabase.from('profiles').update(payload).eq('id', workerId);
  if (error && !isMissingLunchColumnError(error)) {
    return { error };
  }
  return { error: null, localFallback: Boolean(error) };
}

export function getTodayLunchReturn(workerId, dayKey, attendanceLog) {
  if (attendanceLog?.lunch_returned_at) return attendanceLog.lunch_returned_at;
  if (!workerId || !dayKey) return null;
  const map = readJsonMap(LUNCH_RETURN_LOCAL_KEY);
  return map[`${workerId}:${dayKey}`] || null;
}

export async function recordLunchReturn({ log, workerId, dayKey }) {
  const targetWorkerId = log?.worker_id || workerId;
  const targetDayKey = log?.day_key || dayKey;
  if (!targetWorkerId || !targetDayKey) {
    return { data: null, error: new Error('Missing staff or day details.') };
  }
  const returnedAt = new Date().toISOString();

  // Save local fallback immediately so UI updates cleanly across tabs even before migration
  const map = readJsonMap(LUNCH_RETURN_LOCAL_KEY);
  map[`${targetWorkerId}:${targetDayKey}`] = returnedAt;
  writeJsonMap(LUNCH_RETURN_LOCAL_KEY, map);
  emitLunchChanged();

  if (log?.id && !String(log.id).startsWith('local-')) {
    const { data, error } = await supabase
      .from('attendance_logs')
      .update({ lunch_returned_at: returnedAt })
      .eq('id', log.id)
      .select()
      .maybeSingle();

    if (!error && data) {
      return { data, error: null };
    }
    if (error && !isMissingLunchColumnError(error)) {
      return { data: { ...log, lunch_returned_at: returnedAt }, error: null, localFallback: true };
    }
  }

  return {
    data: { ...(log || { worker_id: targetWorkerId, day_key: targetDayKey }), lunch_returned_at: returnedAt },
    error: null,
    localFallback: true,
  };
}

export function evaluateLunchStatus(schedule, nowMs = Date.now(), returnedAt = null) {
  if (!schedule?.startTime || !schedule?.durationMinutes) {
    return { phase: 'none' };
  }
  const now = new Date(nowMs);
  const startMins = timeToMinutes(schedule.startTime);
  if (startMins === null) return { phase: 'none' };

  const startDate = new Date(now);
  startDate.setHours(Math.floor(startMins / 60), startMins % 60, 0, 0);
  const startMs = startDate.getTime();
  const totalMs = Math.max(60000, Math.round(Number(schedule.durationMinutes) * 60000));
  const endMs = startMs + totalMs;

  const startLabel = formatDueTime(schedule.startTime);
  const endLabel = formatDueTime(schedule.endTime || minutesToTime(startMins + schedule.durationMinutes));

  if (returnedAt) {
    const retMs = new Date(returnedAt).getTime();
    const isValidReturn = Number.isFinite(retMs);
    const hideAfterMs = Math.max(endMs, isValidReturn ? retMs : endMs) + 45 * 60 * 1000;
    return {
      phase: nowMs <= hideAfterMs ? 'completed' : 'none',
      startMs,
      endMs,
      totalMs,
      remainingMs: 0,
      overdueMs: 0,
      progress: 1,
      returnedAt,
      startLabel,
      endLabel,
      durationMinutes: Math.round(totalMs / 60000),
    };
  }

  if (nowMs < startMs) {
    return {
      phase: 'upcoming',
      startMs,
      endMs,
      totalMs,
      remainingMs: totalMs,
      overdueMs: 0,
      progress: 0,
      startLabel,
      endLabel,
      durationMinutes: Math.round(totalMs / 60000),
    };
  }

  if (nowMs < endMs) {
    const remainingMs = Math.max(0, endMs - nowMs);
    const elapsedMs = Math.max(0, nowMs - startMs);
    const warnThresholdMs = Math.min(5 * 60 * 1000, Math.max(60 * 1000, totalMs * 0.2));
    return {
      phase: remainingMs <= warnThresholdMs ? 'warning' : 'active',
      startMs,
      endMs,
      totalMs,
      remainingMs,
      overdueMs: 0,
      progress: Math.min(1, elapsedMs / totalMs),
      startLabel,
      endLabel,
      durationMinutes: Math.round(totalMs / 60000),
    };
  }

  return {
    phase: 'overdue',
    startMs,
    endMs,
    totalMs,
    remainingMs: 0,
    overdueMs: Math.max(0, nowMs - endMs),
    progress: 1,
    startLabel,
    endLabel,
    durationMinutes: Math.round(totalMs / 60000),
  };
}

export function formatCountdownClock(ms) {
  const totalSec = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function isLunchOverdueQuery(query) {
  return String(query?.message || '').startsWith('Lunch break overdue:');
}

export async function reportLunchOverdueIfNeeded({
  workerId,
  restaurantId,
  dayKey,
  schedule,
  existingQueries = [],
}) {
  if (!workerId || !restaurantId || !dayKey || !schedule?.startTime) return false;
  const reported = readJsonMap(LUNCH_OVERDUE_REPORTED_KEY);
  const dedupeKey = `${dayKey}:${workerId}`;
  if (reported[dedupeKey]) return false;

  const alreadyInQueries = existingQueries.some(
    (q) =>
      q.worker_id === workerId &&
      isLunchOverdueQuery(q) &&
      String(q.message || '').includes(`(${dayKey})`)
  );
  if (alreadyInQueries) {
    reported[dedupeKey] = true;
    writeJsonMap(LUNCH_OVERDUE_REPORTED_KEY, reported);
    return false;
  }

  reported[dedupeKey] = true;
  writeJsonMap(LUNCH_OVERDUE_REPORTED_KEY, reported);

  const windowLabel = formatLunchWindowLabel(schedule);
  const message = `Lunch break overdue: Scheduled lunch (${windowLabel}, ${dayKey}) ended without scanning the outlet QR to return.`;

  const { error } = await createQuery({
    restaurantId,
    workerId,
    category: 'shift',
    message,
  });

  if (error) {
    delete reported[dedupeKey];
    writeJsonMap(LUNCH_OVERDUE_REPORTED_KEY, reported);
    return false;
  }
  return true;
}
