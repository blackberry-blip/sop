import { supabase } from './supabase.js';
import { uid } from './api.js';
import { createTaskHandover } from './handovers.js';

const LEAVES_LOCAL_KEY = 'sop_fast_leave_requests_v1';
export const LEAVES_CHANGED_EVENT = 'sop-fast-leaves-changed';

function isMissingLeaveTableError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    /leave_requests|schema cache|relation .* does not exist|does not exist/i.test(msg)
  );
}

function readLocalLeaves() {
  try {
    const raw = localStorage.getItem(LEAVES_LOCAL_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalLeaves(list) {
  try {
    localStorage.setItem(LEAVES_LOCAL_KEY, JSON.stringify(list));
  } catch {
    // ignore storage limits
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(LEAVES_CHANGED_EVENT));
  }
}

/** List leave requests for a restaurant (optionally scoped to one worker). */
export async function listLeaveRequests({ restaurantId, workerId = null } = {}) {
  if (!restaurantId) return { data: [], error: null };
  const localRows = readLocalLeaves().filter((r) => {
    if (r.restaurant_id !== restaurantId) return false;
    if (workerId && r.worker_id !== workerId) return false;
    return true;
  });

  try {
    let query = supabase
      .from('leave_requests')
      .select('*')
      .eq('restaurant_id', restaurantId)
      .order('created_at', { ascending: false });
    if (workerId) query = query.eq('worker_id', workerId);
    const { data, error } = await query;

    if (error) {
      if (isMissingLeaveTableError(error)) {
        return { data: localRows, error: null, localOnly: true };
      }
      return { data: localRows, error };
    }

    const dbRows = Array.isArray(data) ? data : [];
    const dbIds = new Set(dbRows.map((r) => r.id));
    const merged = [
      ...dbRows,
      ...localRows.filter((r) => !dbIds.has(r.id) && String(r.id || '').startsWith('local-')),
    ].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

    return { data: merged, error: null };
  } catch (err) {
    return { data: localRows, error: err };
  }
}

/** Staff submits a leave request with optional colleague(s) to cover their tasks. */
export async function createLeaveRequest({
  restaurantId,
  workerId,
  startDate,
  endDate,
  reason,
  handoverToWorkerIds = [],
}) {
  if (!restaurantId || !workerId || !startDate) {
    return { data: null, error: new Error('Select a leave start date.') };
  }
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    return { data: null, error: new Error('Please write a short reason for your leave.') };
  }
  const finalEnd = endDate && endDate >= startDate ? endDate : startDate;
  const targets = Array.isArray(handoverToWorkerIds)
    ? Array.from(new Set(handoverToWorkerIds.filter((id) => id && id !== workerId)))
    : [];

  const payload = {
    restaurant_id: restaurantId,
    worker_id: workerId,
    start_date: startDate,
    end_date: finalEnd,
    reason: cleanReason,
    handover_to_worker_ids: targets,
    status: 'pending',
    manager_reason: null,
    reviewed_by: null,
    reviewed_at: null,
    created_at: new Date().toISOString(),
  };

  try {
    const { data, error } = await supabase
      .from('leave_requests')
      .insert(payload)
      .select()
      .single();

    if (!error && data) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(LEAVES_CHANGED_EVENT));
      }
      return { data, error: null };
    }

    if (error && !isMissingLeaveTableError(error)) {
      return { data: null, error };
    }
  } catch {
    // fallback to localStorage
  }

  const localRecord = { id: `local-${uid()}`, ...payload };
  const list = readLocalLeaves();
  list.unshift(localRecord);
  writeLocalLeaves(list);
  return { data: localRecord, error: null, localOnly: true };
}

/**
 * Approve a leave request and automatically hand over the absent staff member's
 * assigned SOPs to the selected colleague(s) for [start_date, end_date].
 */
export async function approveLeaveRequest({
  leave,
  managerId,
  sops = [],
  handoverToWorkerIds = null,
}) {
  if (!leave?.id) return { error: new Error('Missing leave request.') };
  const targets = Array.isArray(handoverToWorkerIds)
    ? Array.from(new Set(handoverToWorkerIds.filter((id) => id && id !== leave.worker_id)))
    : Array.isArray(leave.handover_to_worker_ids)
    ? leave.handover_to_worker_ids.filter((id) => id && id !== leave.worker_id)
    : [];

  const nowIso = new Date().toISOString();
  const patch = {
    status: 'approved',
    handover_to_worker_ids: targets,
    manager_reason: null,
    reviewed_by: managerId || null,
    reviewed_at: nowIso,
  };

  if (String(leave.id).startsWith('local-')) {
    const list = readLocalLeaves().map((r) => (r.id === leave.id ? { ...r, ...patch } : r));
    writeLocalLeaves(list);
  } else {
    try {
      const { error } = await supabase
        .from('leave_requests')
        .update(patch)
        .eq('id', leave.id);
      if (error && !isMissingLeaveTableError(error)) return { error };
    } catch {
      // ignore
    }
    const list = readLocalLeaves().map((r) => (r.id === leave.id ? { ...r, ...patch } : r));
    writeLocalLeaves(list);
  }

  // Create automatic handovers for each SOP assigned to this worker
  if (targets.length > 0 && Array.isArray(sops) && sops.length > 0) {
    const assignedSops = sops.filter((s) => (s.assigned_to || []).includes(leave.worker_id));
    for (let i = 0; i < assignedSops.length; i += 1) {
      const sop = assignedSops[i];
      // Distribute across chosen teammates when multiple are picked
      const targetWorkerId = targets[i % targets.length];
      await createTaskHandover({
        restaurantId: leave.restaurant_id,
        sopId: sop.id,
        fromWorkerId: leave.worker_id,
        toWorkerId: targetWorkerId,
        startDate: leave.start_date,
        endDate: leave.end_date,
        reason: `Leave cover: ${leave.reason || 'Approved leave'}`,
        source: 'leave',
        leaveRequestId: leave.id,
        createdBy: managerId || null,
      });
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(LEAVES_CHANGED_EVENT));
  }
  return { error: null };
}

/** Reject a leave request with a reason from the manager/owner. */
export async function rejectLeaveRequest({ leave, managerId, reason = '' }) {
  if (!leave?.id) return { error: new Error('Missing leave request.') };
  const cleanReason = String(reason || '').trim() || 'Unable to approve for the requested dates.';
  const nowIso = new Date().toISOString();
  const patch = {
    status: 'rejected',
    manager_reason: cleanReason,
    reviewed_by: managerId || null,
    reviewed_at: nowIso,
  };

  if (String(leave.id).startsWith('local-')) {
    const list = readLocalLeaves().map((r) => (r.id === leave.id ? { ...r, ...patch } : r));
    writeLocalLeaves(list);
    return { error: null };
  }

  try {
    const { error } = await supabase
      .from('leave_requests')
      .update(patch)
      .eq('id', leave.id);
    if (error && !isMissingLeaveTableError(error)) return { error };
  } catch {
    // ignore
  }
  const list = readLocalLeaves().map((r) => (r.id === leave.id ? { ...r, ...patch } : r));
  writeLocalLeaves(list);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(LEAVES_CHANGED_EVENT));
  }
  return { error: null };
}

/** Check if a worker is on approved leave on a given YYYY-MM-DD dayKey. */
export function isWorkerOnApprovedLeave(leaves = [], workerId, dayKey) {
  if (!workerId || !dayKey) return null;
  const target = String(dayKey).slice(0, 10);
  return (
    leaves.find((r) => {
      if (r.worker_id !== workerId || r.status !== 'approved') return false;
      const start = String(r.start_date || '').slice(0, 10);
      const end = String(r.end_date || start).slice(0, 10);
      return Boolean(start) && start <= target && target <= end;
    }) || null
  );
}

/**
 * Expand approved leave requests for a worker into a Set of YYYY-MM-DD keys
 * clipped to [rangeStartKey, rangeEndKey] (optional).
 */
export function getWorkerApprovedLeaveDateSet(
  leaves = [],
  workerId,
  rangeStartKey = null,
  rangeEndKey = null
) {
  const result = new Set();
  if (!workerId || !Array.isArray(leaves)) return result;

  const parseKey = (k) => {
    const clean = String(k || '').slice(0, 10);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0);
  };
  const fmtKey = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const minDate = rangeStartKey ? parseKey(rangeStartKey) : null;
  const maxDate = rangeEndKey ? parseKey(rangeEndKey) : null;

  leaves.forEach((r) => {
    if (r.worker_id !== workerId || r.status !== 'approved') return;
    const start = parseKey(r.start_date);
    if (!start) return;
    const end = parseKey(r.end_date) || start;
    const from = minDate && minDate > start ? new Date(minDate) : new Date(start);
    const to = maxDate && maxDate < end ? new Date(maxDate) : new Date(end);
    if (from > to) return;

    const cursor = new Date(from);
    let guard = 0;
    while (cursor <= to && guard < 400) {
      result.add(fmtKey(cursor));
      cursor.setDate(cursor.getDate() + 1);
      guard += 1;
    }
  });

  return result;
}

