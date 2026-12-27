import { supabase } from './supabase.js';

const ARCHIVE_FALLBACK_KEY = 'sop_fast_archived_workers_v1';
export const WORKER_ARCHIVE_EVENT = 'sop-fast-worker-archive-changed';

function readArchiveMap() {
  try {
    const raw = localStorage.getItem(ARCHIVE_FALLBACK_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeArchiveMap(map) {
  try {
    localStorage.setItem(ARCHIVE_FALLBACK_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(WORKER_ARCHIVE_EVENT));
  }
}

function isMissingArchivedColErr(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    /archived|archived_at|schema cache|column .* does not exist/i.test(msg)
  );
}

export function isWorkerArchived(worker) {
  if (!worker) return false;
  if (worker.archived === true) return true;
  if (worker.archived === false) return false;
  if (!worker.id) return false;
  const map = readArchiveMap();
  return Boolean(map[worker.id]?.archived);
}

export function getWorkerArchivedAt(worker) {
  if (!worker) return null;
  if (worker.archived_at) return worker.archived_at;
  if (!worker.id) return null;
  const map = readArchiveMap();
  return map[worker.id]?.archived_at || null;
}

export function clearWorkerArchiveFallback(workerId) {
  if (!workerId) return;
  const map = readArchiveMap();
  if (workerId in map) {
    delete map[workerId];
    writeArchiveMap(map);
  }
}

export async function setWorkerArchived(workerId, archived) {
  if (!workerId) return { error: new Error('Missing staff member ID.') };
  const ts = archived ? new Date().toISOString() : null;
  const map = readArchiveMap();
  if (archived) {
    map[workerId] = { archived: true, archived_at: ts };
  } else {
    delete map[workerId];
  }
  writeArchiveMap(map);

  const { error } = await supabase
    .from('profiles')
    .update({ archived: Boolean(archived), archived_at: ts })
    .eq('id', workerId);

  if (error && !isMissingArchivedColErr(error)) {
    return { error, localOnly: false };
  }
  return { error: null, localOnly: Boolean(error) };
}
