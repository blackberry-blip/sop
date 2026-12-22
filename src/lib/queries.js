import { supabase } from './supabase.js';

const LOCAL_KEY = 'sop_fast_queries_local_v1';
export const QUERIES_CHANGED_EVENT = 'sop-fast-queries-changed';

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

export async function listWorkerQueries(workerId) {
  const { data, error } = await supabase
    .from('queries')
    .select('*')
    .eq('worker_id', workerId)
    .order('created_at', { ascending: false });

  if (!error) {
    return { data: data || [], error: null, localFallback: false };
  }
  if (!isMissingQueriesTableError(error)) {
    return { data: [], error, localFallback: false };
  }
  const rows = readLocalQueries().filter((q) => q.worker_id === workerId);
  return { data: sortDesc(rows), error: null, localFallback: true };
}

export async function listRestaurantQueries(restaurantId) {
  const { data, error } = await supabase
    .from('queries')
    .select('*')
    .eq('restaurant_id', restaurantId)
    .order('created_at', { ascending: false });

  if (!error) {
    return { data: data || [], error: null, localFallback: false };
  }
  if (!isMissingQueriesTableError(error)) {
    return { data: [], error, localFallback: false };
  }
  const rows = readLocalQueries().filter((q) => q.restaurant_id === restaurantId);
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
