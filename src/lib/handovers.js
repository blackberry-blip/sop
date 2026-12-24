import { supabase } from './supabase.js';
import { uid } from './api.js';

const HANDOVERS_LOCAL_KEY = 'sop_fast_task_handovers_v1';
const HANDOVER_AUTH_KEY = 'sop_fast_can_handover_v1';
export const HANDOVERS_CHANGED_EVENT = 'sop-fast-handovers-changed';

function isMissingHandoverTableError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    /task_handovers|schema cache|relation .* does not exist|does not exist/i.test(msg)
  );
}

function isMissingCanHandoverColumnError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    /can_handover|schema cache|column .* does not exist/i.test(msg)
  );
}

function readLocalAuthMap() {
  try {
    const raw = localStorage.getItem(HANDOVER_AUTH_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalAuthMap(map) {
  try {
    localStorage.setItem(HANDOVER_AUTH_KEY, JSON.stringify(map));
  } catch {
    // ignore storage limits
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(HANDOVERS_CHANGED_EVENT));
  }
}

function readLocalHandovers() {
  try {
    const raw = localStorage.getItem(HANDOVERS_LOCAL_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalHandovers(list) {
  try {
    localStorage.setItem(HANDOVERS_LOCAL_KEY, JSON.stringify(list));
  } catch {
    // ignore storage limits
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(HANDOVERS_CHANGED_EVENT));
  }
}

/** Check whether a staff member has manager-granted task handover authority. */
export function getWorkerCanHandover(worker) {
  if (!worker) return false;
  if (typeof worker.can_handover === 'boolean') return worker.can_handover;
  const map = readLocalAuthMap();
  if (worker.id && typeof map[worker.id] === 'boolean') return map[worker.id];
  return false;
}

export function deleteWorkerHandoverFallback(workerId) {
  if (!workerId) return;
  const map = readLocalAuthMap();
  if (workerId in map) {
    delete map[workerId];
    writeLocalAuthMap(map);
  }
}

/** Grant or revoke task handover authority for a staff member (DB + local fallback). */
export async function saveWorkerCanHandover(workerId, allowed) {
  if (!workerId) return { error: new Error('Missing worker ID.') };
  const flag = Boolean(allowed);
  const map = readLocalAuthMap();
  map[workerId] = flag;
  writeLocalAuthMap(map);

  const { error } = await supabase
    .from('profiles')
    .update({ can_handover: flag })
    .eq('id', workerId);

  if (error && isMissingCanHandoverColumnError(error)) {
    return { error: null, localOnly: true };
  }
  return { error: error || null };
}

/** List task handovers for a restaurant (merges Supabase + local fallback rows). */
export async function listTaskHandovers({ restaurantId } = {}) {
  if (!restaurantId) return { data: [], error: null };
  const localRows = readLocalHandovers().filter((h) => h.restaurant_id === restaurantId && h.status !== 'cancelled');

  try {
    const { data, error } = await supabase
      .from('task_handovers')
      .select('*')
      .eq('restaurant_id', restaurantId)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false });

    if (error) {
      if (isMissingHandoverTableError(error)) {
        return { data: localRows, error: null, localOnly: true };
      }
      return { data: localRows, error };
    }

    const dbRows = Array.isArray(data) ? data : [];
    const dbIds = new Set(dbRows.map((r) => r.id));
    const merged = [
      ...dbRows,
      ...localRows.filter((r) => !dbIds.has(r.id) && String(r.id || '').startsWith('local-')),
    ];
    return { data: merged, error: null };
  } catch (err) {
    return { data: localRows, error: err };
  }
}

/**
 * Create a task handover record covering [startDate, endDate] inclusive.
 * If leaveRequestId is provided, it links back to the approved leave request.
 */
export async function createTaskHandover({
  restaurantId,
  sopId,
  fromWorkerId,
  toWorkerId,
  startDate,
  endDate,
  reason = '',
  source = 'manual', // 'manual' | 'leave' | 'manager'
  leaveRequestId = null,
  createdBy = null,
}) {
  if (!restaurantId || !sopId || !fromWorkerId || !toWorkerId || !startDate) {
    return { data: null, error: new Error('Missing required handover details.') };
  }
  if (fromWorkerId === toWorkerId) {
    return { data: null, error: new Error('Select a different teammate to hand over this task.') };
  }

  const finalEnd = endDate && endDate >= startDate ? endDate : startDate;
  const nowIso = new Date().toISOString();
  const payload = {
    restaurant_id: restaurantId,
    sop_id: sopId,
    from_worker_id: fromWorkerId,
    to_worker_id: toWorkerId,
    start_date: startDate,
    end_date: finalEnd,
    reason: String(reason || '').trim() || null,
    source,
    leave_request_id: leaveRequestId || null,
    status: 'active',
    created_by: createdBy || fromWorkerId,
    created_at: nowIso,
  };

  try {
    const { data, error } = await supabase
      .from('task_handovers')
      .insert(payload)
      .select()
      .single();

    if (!error && data) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(HANDOVERS_CHANGED_EVENT));
      }
      return { data, error: null };
    }

    if (error && !isMissingHandoverTableError(error)) {
      return { data: null, error };
    }
  } catch {
    // fallback to localStorage
  }

  const localRecord = { id: `local-${uid()}`, ...payload };
  const list = readLocalHandovers();
  list.unshift(localRecord);
  writeLocalHandovers(list);
  return { data: localRecord, error: null, localOnly: true };
}

/** Cancel a handover so the task returns to the original worker. */
export async function cancelTaskHandover(handoverId) {
  if (!handoverId) return { error: null };
  if (String(handoverId).startsWith('local-')) {
    const list = readLocalHandovers().filter((h) => h.id !== handoverId);
    writeLocalHandovers(list);
    return { error: null };
  }
  try {
    const { error } = await supabase
      .from('task_handovers')
      .update({ status: 'cancelled' })
      .eq('id', handoverId);
    if (error && !isMissingHandoverTableError(error)) return { error };
  } catch {
    // ignore
  }
  const list = readLocalHandovers().filter((h) => h.id !== handoverId);
  writeLocalHandovers(list);
  return { error: null };
}

/** Check if a handover record is active on a specific YYYY-MM-DD dayKey. */
export function isHandoverActiveOnDate(handover, dayKey) {
  if (!handover || handover.status === 'cancelled') return false;
  if (!dayKey) return false;
  const target = String(dayKey).slice(0, 10);
  const start = String(handover.start_date || '').slice(0, 10);
  const end = String(handover.end_date || start).slice(0, 10);
  if (!start) return false;
  return start <= target && target <= end;
}

/** Find the active handover where `workerId` handed `sopId` away on `dayKey`. */
export function getOutgoingHandoverForSop({ handovers = [], sopId, workerId, dayKey }) {
  if (!sopId || !workerId || !dayKey) return null;
  return (
    handovers.find(
      (h) =>
        h.sop_id === sopId &&
        h.from_worker_id === workerId &&
        isHandoverActiveOnDate(h, dayKey)
    ) || null
  );
}

/** Find all active handovers assigned TO `workerId` on `dayKey`. */
export function getIncomingHandoversForWorker({ handovers = [], workerId, dayKey }) {
  if (!workerId || !dayKey) return [];
  return handovers.filter(
    (h) => h.to_worker_id === workerId && isHandoverActiveOnDate(h, dayKey)
  );
}

/** Find an active incoming handover for a specific (sopId, toWorkerId, dayKey). */
export function getIncomingHandoverForSop({ handovers = [], sopId, workerId, dayKey }) {
  if (!sopId || !workerId || !dayKey) return null;
  return (
    handovers.find(
      (h) =>
        h.sop_id === sopId &&
        h.to_worker_id === workerId &&
        isHandoverActiveOnDate(h, dayKey)
    ) || null
  );
}

/** Format a YYYY-MM-DD range cleanly (e.g. "Dec 25" or "Dec 25 – Dec 27"). */
export function formatDateRangeShort(startDate, endDate) {
  if (!startDate) return '';
  const startKey = String(startDate).slice(0, 10);
  const endKey = endDate ? String(endDate).slice(0, 10) : startKey;
  const fmt = (key) => {
    const [y, m, d] = key.split('-').map(Number);
    if (!y || !m || !d) return key;
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };
  if (!endKey || endKey === startKey) return fmt(startKey);
  return `${fmt(startKey)} – ${fmt(endKey)}`;
}
