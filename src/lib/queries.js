import { supabase } from './supabase.js';
import { notifyQueryCreatedPush, notifyQueryRepliedPush } from './pushNotifications.js';

const LOCAL_KEY = 'sop_fast_queries_local_v1';
export const QUERIES_CHANGED_EVENT = 'sop-fast-queries-changed';
export const QUERY_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export function isQueryExpired(query, now = Date.now()) {
  if (!query?.created_at) return false;
  const createdMs = new Date(query.created_at).getTime();
  if (!Number.isFinite(createdMs)) return false;
  return now - createdMs >= QUERY_TTL_MS;
}

export function formatQueryTimeLeft(query, now = Date.now()) {
  if (!query?.created_at) return '';
  const createdMs = new Date(query.created_at).getTime();
  if (!Number.isFinite(createdMs)) return '';
  const remainingMs = Math.max(0, QUERY_TTL_MS - (now - createdMs));
  const totalMins = Math.ceil(remainingMs / 60000);
  if (totalMins >= 60) {
    const hrs = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    return mins > 0 ? `${hrs}h ${mins}m left` : `${hrs}h left`;
  }
  return `${Math.max(1, totalMins)}m left`;
}

const attemptedDeleteIds = new Set();

async function pruneRemoteExpired(rows, { allowDelete = false } = {}) {
  const now = Date.now();
  const active = [];
  const expiredIds = [];
  for (const row of rows || []) {
    if (isQueryExpired(row, now)) expiredIds.push(row.id);
    else active.push(row);
  }
  if (allowDelete && expiredIds.length > 0) {
    const toDelete = expiredIds.filter((id) => id && !attemptedDeleteIds.has(id));
    if (toDelete.length > 0) {
      toDelete.forEach((id) => attemptedDeleteIds.add(id));
      Promise.allSettled(
        toDelete.map((id) => supabase.from('queries').delete().eq('id', id))
      ).catch(() => {});
    }
  }
  return active;
}

function pruneLocalExpired() {
  const all = readLocalQueries();
  const now = Date.now();
  const active = all.filter((q) => !isQueryExpired(q, now));
  if (active.length !== all.length) {
    writeLocalQueries(active);
  }
  return active;
}

const makeId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });

export function isMissingQueriesTableError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    /schema cache|could not find the table|relation .*queries.* does not exist/i.test(msg)
  );
}

function readLocalQueries() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalQueries(rows) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(rows));
  } catch {
    // ignore storage quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(QUERIES_CHANGED_EVENT));
  }
}

function sortDesc(rows) {
  return [...rows].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
}

const ACK_STORAGE_KEY = 'sop_fast_query_acks_v1';

export function isOverdueTaskQuery(query) {
  return String(query?.message || '').startsWith('Overdue task:');
}

export function extractOverdueTaskTitle(message) {
  const match = String(message || '').match(/^Overdue task:\s*"([^"]+)"/);
  return match ? match[1].trim() : '';
}

export function getQueryAlertSummary(query, workerName = '', labels = {}) {
  const msg = String(query?.message || '').trim();
  const cleanName = String(workerName || '').trim();
  const withName = (label) => (cleanName ? `${label} - ${cleanName}` : label);

  if (msg.startsWith('Lunch break overdue:')) {
    const label = labels.lateLunch || 'Late lunch';
    const windowMatch = msg.match(/Scheduled lunch \(([^,)]+)(?:,\s*(\d{4}-\d{2}-\d{2}))?\)/i);
    const windowLabel = windowMatch ? windowMatch[1].trim() : '';
    const dayKey = windowMatch?.[2] || '';
    const detail = windowLabel
      ? `Lunch time is over (${windowLabel}). Please scan QR to check back in.`
      : 'Lunch time is over. Please scan QR to check back in.';
    return {
      kind: 'lunch_overdue',
      shortLabel: label,
      title: withName(label),
      windowLabel,
      dayKey,
      detail,
      isAlert: true,
    };
  }

  if (msg.startsWith('Overdue task:')) {
    const label = labels.overdueTask || 'Overdue task';
    const taskTitle = extractOverdueTaskTitle(msg);
    const dueMatch = msg.match(/(?:was due by|Due)\s+([0-9: ]+(?:AM|PM))/i);
    const dueLabel = dueMatch ? dueMatch[1].trim() : '';
    const dayMatch = msg.match(/\((\d{4}-\d{2}-\d{2})\)/);
    const detail = taskTitle
      ? dueLabel
        ? `${taskTitle} is due (${dueLabel}). Please finish it soon.`
        : `${taskTitle} is overdue. Please finish it soon.`
      : msg.replace(/^Overdue task:\s*/i, '');
    return {
      kind: 'overdue_task',
      shortLabel: label,
      title: withName(label),
      subtitle: taskTitle,
      dueLabel,
      dayKey: dayMatch?.[1] || '',
      detail,
      isAlert: true,
    };
  }

  const catLabels = {
    issue: labels.issue || 'Issue',
    supply: labels.supply || 'Supply',
    shift: labels.shift || 'Shift',
    question: labels.question || 'Question',
  };
  const label = catLabels[query?.category] || labels.query || 'Query';
  return {
    kind: 'query',
    shortLabel: label,
    title: withName(label),
    detail: msg,
    isAlert: false,
  };
}

export function formatCleanAlertMessage(summary, { t, isDone = false, taskLabel = '' } = {}) {
  if (!summary || !summary.isAlert) return summary?.detail || '';
  if (summary.kind === 'lunch_overdue') {
    const win = summary.windowLabel || '';
    if (isDone) {
      return win
        ? t('lateLunchReturnedMsg').replace('{window}', win)
        : t('lateLunchReturnedNoTime');
    }
    return win
      ? t('lateLunchPendingMsg').replace('{window}', win)
      : t('lateLunchPendingNoTime');
  }
  if (summary.kind === 'overdue_task') {
    const taskName = taskLabel || summary.subtitle || t('delayedTask');
    const due = summary.dueLabel || '';
    if (isDone) {
      return t('overdueTaskDoneMsg').replace('{task}', taskName);
    }
    return due
      ? t('overdueTaskPendingMsg').replace('{task}', taskName).replace('{due}', due)
      : t('overdueTaskPendingNoDue').replace('{task}', taskName);
  }
  return summary.detail || '';
}

export function isQueryReplied(query) {
  return query?.status === 'replied' && Boolean(String(query?.manager_reply || '').trim());
}

export function getQueryAckKey(query) {
  if (!query?.id) return '';
  if (isQueryReplied(query)) {
    return `${query.id}:reply:${query.replied_at || String(query.manager_reply || '').slice(0, 24)}`;
  }
  return `${query.id}:open`;
}

export function readQueryAckMap(workerId) {
  if (!workerId || typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(`${ACK_STORAGE_KEY}:${workerId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function isQueryAcknowledged(query, ackMap) {
  if (!query?.id) return true;
  const key = getQueryAckKey(query);
  return Boolean(key && ackMap && ackMap[key]);
}

export function acknowledgeQuery(workerId, query) {
  if (!workerId || !query?.id || typeof localStorage === 'undefined') return {};
  const key = getQueryAckKey(query);
  if (!key) return readQueryAckMap(workerId);
  const next = { ...readQueryAckMap(workerId), [key]: new Date().toISOString() };
  try {
    localStorage.setItem(`${ACK_STORAGE_KEY}:${workerId}`, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(QUERIES_CHANGED_EVENT));
  }
  return next;
}

export function needsWorkerQueryAction(query, ackMap, isTaskDone = false) {
  if (!query?.id) return false;
  if (isQueryAcknowledged(query, ackMap)) return false;
  if (isQueryReplied(query)) return true;
  if (isOverdueTaskQuery(query) && !isTaskDone) return true;
  return false;
}

export async function listWorkerQueries(workerId) {
  const { data, error } = await supabase
    .from('queries')
    .select('*')
    .eq('worker_id', workerId)
    .order('created_at', { ascending: false });

  if (!error) {
    const active = await pruneRemoteExpired(data || [], { allowDelete: false });
    return { data: active, error: null, localFallback: false };
  }
  if (!isMissingQueriesTableError(error)) {
    return { data: [], error, localFallback: false };
  }
  const rows = pruneLocalExpired().filter((q) => q.worker_id === workerId);
  return { data: sortDesc(rows), error: null, localFallback: true };
}

export async function listRestaurantQueries(restaurantId) {
  const { data, error } = await supabase
    .from('queries')
    .select('*')
    .eq('restaurant_id', restaurantId)
    .order('created_at', { ascending: false });

  if (!error) {
    const active = await pruneRemoteExpired(data || [], { allowDelete: true });
    return { data: active, error: null, localFallback: false };
  }
  if (!isMissingQueriesTableError(error)) {
    return { data: [], error, localFallback: false };
  }
  const rows = pruneLocalExpired().filter((q) => q.restaurant_id === restaurantId);
  return { data: sortDesc(rows), error: null, localFallback: true };
}

export async function createQuery({ restaurantId, workerId, category, message }) {
  const payload = {
    restaurant_id: restaurantId,
    worker_id: workerId,
    category,
    message,
    manager_reply: null,
    replied_by: null,
    replied_at: null,
    status: 'open',
  };

  const { data, error } = await supabase.from('queries').insert(payload).select().single();
  if (!error) {
    if (data?.id) notifyQueryCreatedPush(data.id);
    return { data, error: null, localFallback: false };
  }
  if (!isMissingQueriesTableError(error)) {
    return { data: null, error, localFallback: false };
  }

  const newRow = {
    id: makeId(),
    ...payload,
    created_at: new Date().toISOString(),
  };
  const next = [newRow, ...readLocalQueries()];
  writeLocalQueries(next);
  return { data: newRow, error: null, localFallback: true };
}

export async function replyToQuery({ queryId, reply, managerId }) {
  const patch = {
    manager_reply: reply,
    replied_by: managerId,
    replied_at: new Date().toISOString(),
    status: 'replied',
  };

  const { data, error } = await supabase
    .from('queries')
    .update(patch)
    .eq('id', queryId)
    .select()
    .single();

  if (!error) {
    if (data?.id) notifyQueryRepliedPush(data.id);
    return { data, error: null, localFallback: false };
  }
  if (!isMissingQueriesTableError(error)) {
    return { data: null, error, localFallback: false };
  }

  const rows = readLocalQueries();
  let updatedRow = null;
  const next = rows.map((row) => {
    if (row.id !== queryId) return row;
    updatedRow = { ...row, ...patch };
    return updatedRow;
  });
  writeLocalQueries(next);
  return { data: updatedRow, error: null, localFallback: true };
}
