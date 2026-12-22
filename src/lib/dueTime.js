import { createQuery } from './queries.js';

const DUE_TIME_FALLBACK_KEY = 'sop_fast_due_times_v1';
const OVERDUE_REPORTED_KEY = 'sop_fast_overdue_reported_v1';

function readJsonMap(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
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

export function isMissingDueTimeColumnError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    /due_time|schema cache|column .* does not exist/i.test(msg)
  );
}

export function getSopDueTime(sop) {
  if (sop?.due_time && /^\d{2}:\d{2}$/.test(sop.due_time)) return sop.due_time;
  if (!sop?.id) return '';
  const map = readJsonMap(DUE_TIME_FALLBACK_KEY);
  const stored = map[sop.id];
  return stored && /^\d{2}:\d{2}$/.test(stored) ? stored : '';
}

export function saveSopDueTimeFallback(sopId, dueTime) {
  if (!sopId) return;
  const map = readJsonMap(DUE_TIME_FALLBACK_KEY);
  if (dueTime && /^\d{2}:\d{2}$/.test(dueTime)) {
    map[sopId] = dueTime;
  } else {
    delete map[sopId];
  }
  writeJsonMap(DUE_TIME_FALLBACK_KEY, map);
}

export function deleteSopDueTimeFallback(sopId) {
  if (!sopId) return;
  const map = readJsonMap(DUE_TIME_FALLBACK_KEY);
  if (sopId in map) {
    delete map[sopId];
    writeJsonMap(DUE_TIME_FALLBACK_KEY, map);
  }
}

export function formatDueTime(hhmm) {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return '';
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function isTaskOverdue(sop, completion, now = new Date()) {
  const due = getSopDueTime(sop);
  if (!due) return false;
  if (completion?.completed_at) return false;

  const [dh, dm] = due.split(':').map(Number);
  const dueDate = new Date(now);
  dueDate.setHours(dh, dm, 0, 0);
  return now.getTime() > dueDate.getTime();
}

export async function reportOverdueIfNeeded({
  sop,
  workerId,
  restaurantId,
  dayKey,
  existingQueries = [],
}) {
  const due = getSopDueTime(sop);
  if (!due || !sop?.id || !workerId || !restaurantId) return false;

  const reported = readJsonMap(OVERDUE_REPORTED_KEY);
  const dedupeKey = `${dayKey}:${sop.id}:${workerId}`;
  if (reported[dedupeKey]) return false;

  const message = `Overdue task: "${sop.title}" was due by ${formatDueTime(due)} (${dayKey}) and has not been completed yet.`;
  const alreadyInQueries = existingQueries.some(
    (q) => q.worker_id === workerId && String(q.message || '').includes(`"${sop.title}"`) && String(q.message || '').includes(`(${dayKey})`)
  );
  if (alreadyInQueries) {
    reported[dedupeKey] = true;
    writeJsonMap(OVERDUE_REPORTED_KEY, reported);
    return false;
  }

  // Mark optimistically before awaiting to prevent concurrent duplicate sends
  reported[dedupeKey] = true;
  writeJsonMap(OVERDUE_REPORTED_KEY, reported);

  const { error } = await createQuery({
    restaurantId,
    workerId,
    category: 'issue',
    message,
  });

  if (error) {
    delete reported[dedupeKey];
    writeJsonMap(OVERDUE_REPORTED_KEY, reported);
    return false;
  }
  return true;
}
