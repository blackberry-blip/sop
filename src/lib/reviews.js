import { supabase } from './supabase.js';
import { createNotice } from './notices.js';

const REVIEWS_LOCAL_KEY = 'sop_fast_completion_reviews_v1';
export const REVIEW_CHANGED_EVENT = 'sop-fast-review-changed';

function isMissingReviewColumnError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    /review_status|review_reason|reviewed_by|reviewed_at|schema cache|column .* does not exist/i.test(msg)
  );
}

function readLocalMap() {
  try {
    const raw = localStorage.getItem(REVIEWS_LOCAL_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalMap(map) {
  try {
    localStorage.setItem(REVIEWS_LOCAL_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(REVIEW_CHANGED_EVENT));
  }
}

function getReviewKey(completion) {
  if (!completion) return '';
  return `${completion.sop_id}:${completion.worker_id}:${completion.day_key}`;
}

export function getCompletionReview(completion) {
  if (!completion) {
    return { status: 'none', reason: '', reviewedAt: null, reviewedBy: null };
  }
  const map = readLocalMap();
  const key = getReviewKey(completion);
  const local = map[key];

  const status = completion.review_status || local?.review_status || null;
  const reason = completion.review_reason || local?.review_reason || '';
  const reviewedAt = completion.reviewed_at || local?.reviewed_at || null;
  const reviewedBy = completion.reviewed_by || local?.reviewed_by || null;

  if (status === 'approved') return { status: 'approved', reason, reviewedAt, reviewedBy };
  if (status === 'rejected') return { status: 'rejected', reason, reviewedAt, reviewedBy };
  if (completion.completed_at) return { status: 'pending_review', reason: '', reviewedAt: null, reviewedBy: null };
  return { status: 'none', reason: '', reviewedAt: null, reviewedBy: null };
}

export function clearReviewOnResubmit(completion) {
  if (!completion) return;
  const key = getReviewKey(completion);
  const map = readLocalMap();
  if (map[key]?.review_status === 'rejected') {
    delete map[key];
    writeLocalMap(map);
  }
}

export async function approveCompletion({ completion, managerId }) {
  if (!completion?.id) return { error: new Error('Missing completion record.') };
  const nowIso = new Date().toISOString();
  const patch = {
    review_status: 'approved',
    review_reason: null,
    reviewed_by: managerId,
    reviewed_at: nowIso,
  };

  const map = readLocalMap();
  map[getReviewKey(completion)] = patch;
  writeLocalMap(map);

  const { error } = await supabase
    .from('completions')
    .update(patch)
    .eq('id', completion.id);

  if (error && !isMissingReviewColumnError(error)) {
    return { error };
  }
  return { error: null };
}

export async function rejectCompletion({ completion, sop, managerId, restaurantId, reason }) {
  if (!completion?.id) return { error: new Error('Missing completion record.') };
  const cleanReason = String(reason || '').trim() || 'Please check the instructions and redo this task.';
  const nowIso = new Date().toISOString();

  const reviewPatch = {
    review_status: 'rejected',
    review_reason: cleanReason,
    reviewed_by: managerId,
    reviewed_at: nowIso,
  };

  const map = readLocalMap();
  map[getReviewKey(completion)] = reviewPatch;
  writeLocalMap(map);

  // Move task back into Active for the employee by clearing completed_at
  let { error } = await supabase
    .from('completions')
    .update({ ...reviewPatch, completed_at: null })
    .eq('id', completion.id);

  if (error && isMissingReviewColumnError(error)) {
    const retry = await supabase
      .from('completions')
      .update({ completed_at: null })
      .eq('id', completion.id);
    error = retry.error;
  }

  if (error) return { error };

  // Also inform that employee immediately via a targeted Notice
  await createNotice({
    restaurantId,
    createdBy: managerId,
    title: `Redo requested: ${sop?.title || 'Task'}`,
    message: cleanReason,
    audience: 'selected',
    targetWorkerIds: [completion.worker_id],
  });

  return { error: null };
}
