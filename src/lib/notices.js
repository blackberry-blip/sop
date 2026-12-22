import { supabase } from './supabase.js';
import { notifyNoticePush } from './pushNotifications.js';

const NOTICES_LOCAL_KEY = 'sop_fast_notices_local_v1';
const ACKS_LOCAL_KEY = 'sop_fast_notice_acks_local_v1';
export const NOTICES_CHANGED_EVENT = 'sop-fast-notices-changed';

const makeId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });

function isMissingNoticesTableError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    /schema cache|could not find the table|relation .*notice.* does not exist/i.test(msg)
  );
}

function readLocal(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal(key, rows) {
  try {
    localStorage.setItem(key, JSON.stringify(rows));
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(NOTICES_CHANGED_EVENT));
  }
}

function sortDesc(rows) {
  return [...rows].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
}

function targetsWorker(notice, workerId) {
  if (!notice || !workerId) return false;
  if (notice.audience === 'all') return true;
  return Array.isArray(notice.target_worker_ids) && notice.target_worker_ids.includes(workerId);
}

export async function listRestaurantNotices(restaurantId) {
  const { data: notices, error: nErr } = await supabase
    .from('notices')
    .select('*')
    .eq('restaurant_id', restaurantId)
    .order('created_at', { ascending: false });

  if (nErr) {
    if (!isMissingNoticesTableError(nErr)) {
      return { notices: [], acks: [], error: nErr };
    }
    const localNotices = sortDesc(readLocal(NOTICES_LOCAL_KEY).filter((n) => n.restaurant_id === restaurantId));
    const localIds = new Set(localNotices.map((n) => n.id));
    const localAcks = readLocal(ACKS_LOCAL_KEY).filter((a) => localIds.has(a.notice_id));
    return { notices: localNotices, acks: localAcks, error: null };
  }

  const { data: acks, error: aErr } = await supabase
    .from('notice_acknowledgements')
    .select('*');

  if (aErr) {
    if (!isMissingNoticesTableError(aErr)) {
      return { notices: notices || [], acks: [], error: aErr };
    }
    const localAcks = readLocal(ACKS_LOCAL_KEY);
    return { notices: notices || [], acks: localAcks, error: null };
  }

  return { notices: notices || [], acks: acks || [], error: null };
}

export async function listWorkerUnreadNotices(restaurantId, workerId) {
  const { notices, acks, error } = await listRestaurantNotices(restaurantId);
  if (error) return { data: [], error };

  const ackSet = new Set(
    (acks || []).filter((a) => a.worker_id === workerId).map((a) => a.notice_id)
  );
  const unread = (notices || []).filter(
    (n) => targetsWorker(n, workerId) && !ackSet.has(n.id)
  );
  return { data: unread, error: null };
}

export async function createNotice({
  restaurantId,
  createdBy,
  title,
  message,
  audience,
  targetWorkerIds = [],
}) {
  const payload = {
    restaurant_id: restaurantId,
    created_by: createdBy,
    title: title?.trim() || null,
    message: message.trim(),
    audience: audience === 'selected' ? 'selected' : 'all',
    target_worker_ids: audience === 'selected' ? targetWorkerIds : [],
  };

  const { data, error } = await supabase.from('notices').insert(payload).select().single();
  if (!error) {
    if (data?.id) notifyNoticePush(data.id);
    return { data, error: null };
  }
  if (!isMissingNoticesTableError(error)) return { data: null, error };

  const newRow = {
    id: makeId(),
    ...payload,
    created_at: new Date().toISOString(),
  };
  writeLocal(NOTICES_LOCAL_KEY, [newRow, ...readLocal(NOTICES_LOCAL_KEY)]);
  return { data: newRow, error: null };
}

export async function deleteNotice(noticeId) {
  const { error } = await supabase.from('notices').delete().eq('id', noticeId);
  if (!error) return { error: null };
  if (!isMissingNoticesTableError(error)) return { error };

  writeLocal(
    NOTICES_LOCAL_KEY,
    readLocal(NOTICES_LOCAL_KEY).filter((n) => n.id !== noticeId)
  );
  writeLocal(
    ACKS_LOCAL_KEY,
    readLocal(ACKS_LOCAL_KEY).filter((a) => a.notice_id !== noticeId)
  );
  return { error: null };
}

export async function acknowledgeNotice({ noticeId, workerId }) {
  const payload = {
    notice_id: noticeId,
    worker_id: workerId,
    acknowledged_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('notice_acknowledgements')
    .insert(payload)
    .select()
    .single();
  if (!error) return { data, error: null };
  if (!isMissingNoticesTableError(error)) {
    // Handle duplicate ack gracefully
    if (error.code === '23505') return { data: payload, error: null };
    return { data: null, error };
  }

  const acks = readLocal(ACKS_LOCAL_KEY);
  const exists = acks.some((a) => a.notice_id === noticeId && a.worker_id === workerId);
  if (exists) return { data: payload, error: null };

  const newAck = { id: makeId(), ...payload };
  writeLocal(ACKS_LOCAL_KEY, [...acks, newAck]);
  return { data: newAck, error: null };
}
