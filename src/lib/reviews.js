import { supabase } from './supabase.js';
import { notifyTaskApprovedPush, notifyTaskRejectedPush } from './pushNotifications.js';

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

export function stripReviewMeta(stepCompletions = {}) {
  if (!stepCompletions || typeof stepCompletions !== 'object') return {};
  if (!('_review' in stepCompletions)) return stepCompletions;
  const { _review, ...rest } = stepCompletions;
  return rest;
}

export function getCompletionReview(completion) {
  if (!completion) {
    return { status: 'none', reason: '', reviewedAt: null, reviewedBy: null, synced: true };
  }
  const embedded = completion.step_completions?._review;
  const dbStatus = completion.review_status || embedded?.review_status || null;
  const dbReason = completion.review_reason || embedded?.review_reason || '';
  const dbReviewedAt = completion.reviewed_at || embedded?.reviewed_at || null;
  const dbReviewedBy = completion.reviewed_by || embedded?.reviewed_by || null;

  if (dbStatus === 'approved') {
    return { status: 'approved', reason: dbReason, reviewedAt: dbReviewedAt, reviewedBy: dbReviewedBy, synced: true };
  }
  if (dbStatus === 'rejected') {
    return { status: 'rejected', reason: dbReason, reviewedAt: dbReviewedAt, reviewedBy: dbReviewedBy, synced: true };
  }

  // Fallback to local map ONLY if it hasn't been persisted to DB yet
  const map = readLocalMap();
  const key = getReviewKey(completion);
  const local = map[key];
  if (local?.review_status === 'approved' && completion.completed_at) {
    return {
      status: 'approved',
      reason: local.review_reason || '',
      reviewedAt: local.reviewed_at || null,
      reviewedBy: local.reviewed_by || null,
      synced: false,
    };
  }
  if (local?.review_status === 'rejected' && !completion.completed_at) {
    return {
      status: 'rejected',
      reason: local.review_reason || '',
      reviewedAt: local.reviewed_at || null,
      reviewedBy: local.reviewed_by || null,
      synced: false,
    };
  }

  if (completion.completed_at) {
    return { status: 'pending_review', reason: '', reviewedAt: null, reviewedBy: null, synced: true };
  }
  return { status: 'none', reason: '', reviewedAt: null, reviewedBy: null, synced: true };
}

/** Push any prior manager-browser-only approvals into Supabase so workers see Approved immediately. */
export async function syncUnsyncedLocalReviews(completions = [], managerId) {
  if (!Array.isArray(completions) || !completions.length || !managerId) return false;
  const map = readLocalMap();
  let changed = false;

  for (const c of completions) {
    if (!c?.id || !c.completed_at) continue;
    const embedded = c.step_completions?._review;
    const hasDbStatus = Boolean(c.review_status || embedded?.review_status);
    if (hasDbStatus) continue;

    const key = getReviewKey(c);
    const local = map[key];
    if (local?.review_status === 'approved') {
      const { error } = await approveCompletion({
        completion: c,
        managerId: local.reviewed_by || managerId,
        notify: false,
      });
      if (!error) changed = true;
    }
  }
  return changed;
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

export async function approveCompletion({ completion, managerId, notify = true }) {
  if (!completion?.id) return { error: new Error('Missing completion record.') };
  const nowIso = new Date().toISOString();
  const patch = {
    review_status: 'approved',
    review_reason: null,
    reviewed_by: managerId,
    reviewed_at: nowIso,
  };

  const mergedSteps = {
    ...(completion.step_completions || {}),
    _review: patch,
  };

  let { data, error } = await supabase
    .from('completions')
    .update({ ...patch, step_completions: mergedSteps })
    .eq('id', completion.id)
    .select('id')
    .maybeSingle();

  if (error && isMissingReviewColumnError(error)) {
    const retry = await supabase
      .from('completions')
      .update({ step_completions: mergedSteps })
      .eq('id', completion.id)
      .select('id')
      .maybeSingle();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    return { error };
  }
  if (!data) {
    return {
      error: new Error(
        'Database blocked this approval (RLS policy missing on completions). Run the updated Supabase policy SQL to allow managers to review tasks.'
      ),
    };
  }

  const map = readLocalMap();
  map[getReviewKey(completion)] = patch;
  writeLocalMap(map);
  if (notify) notifyTaskApprovedPush(completion.id);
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

  const rawSteps = { ...(completion.step_completions || {}) };
  const sopSteps = Array.isArray(sop?.steps) ? sop.steps : [];
  sopSteps.forEach((step) => {
    const needsPhoto = Boolean(step?.requirePhoto || step?.stepType === 'photo');
    if (needsPhoto && rawSteps[step.id] && typeof rawSteps[step.id] === 'object') {
      const cleaned = { ...rawSteps[step.id] };
      delete cleaned.photo_url;
      delete cleaned.photo_path;
      delete cleaned.photo_urls;
      delete cleaned.photo_paths;
      delete cleaned.photos;
      cleaned.done = false;
      rawSteps[step.id] = cleaned;
    }
  });

  const mergedSteps = {
    ...rawSteps,
    _review: reviewPatch,
  };

  // Move task back into Active for the employee by clearing completed_at
  let { data, error } = await supabase
    .from('completions')
    .update({ ...reviewPatch, step_completions: mergedSteps, completed_at: null })
    .eq('id', completion.id)
    .select('id')
    .maybeSingle();

  if (error && isMissingReviewColumnError(error)) {
    const retry = await supabase
      .from('completions')
      .update({ step_completions: mergedSteps, completed_at: null })
      .eq('id', completion.id)
      .select('id')
      .maybeSingle();
    data = retry.data;
    error = retry.error;
  }

  if (error) return { error };
  if (!data) {
    return {
      error: new Error(
        'Database blocked sending this task back (RLS policy missing on completions). Run the updated Supabase policy SQL to allow managers to review tasks.'
      ),
    };
  }

  const map = readLocalMap();
  map[getReviewKey(completion)] = reviewPatch;
  writeLocalMap(map);
  notifyTaskRejectedPush(completion.id, cleanReason);

  return { error: null };
}
