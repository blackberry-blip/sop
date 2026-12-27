import { supabase } from './supabase.js';

// ============================================================================
// Dynamic SOP Engine — Unified Step Type Registry & Persistence Helpers
// Supports all 14 configurable input types + 3 existing specialized presets
// with graceful fallback when additive DB migrations are not yet applied.
// ============================================================================

export const DYNAMIC_STEP_TYPES = [
  { id: 'check', label: 'Checkbox' },
  { id: 'yes_no', label: 'Yes / No' },
  { id: 'text', label: 'Text response' },
  { id: 'number', label: 'Number input' },
  { id: 'multi_choice', label: 'Multiple choice' },
  { id: 'photo', label: 'Photo upload' },
  { id: 'video', label: 'Video upload' },
  { id: 'file', label: 'File / document' },
  { id: 'inventory', label: 'Inventory quantity' },
  { id: 'signature', label: 'Signature / ack' },
  { id: 'timer', label: 'Timer task' },
  { id: 'approval', label: 'Manager approval' },
  { id: 'datetime', label: 'Date & time' },
  { id: 'rating', label: 'Rating / score' },
  // Preserved specialized presets for existing SOPs
  { id: 'cash', label: 'Cash count' },
  { id: 'temperature', label: 'Temperature' },
  { id: 'expiry', label: 'Expiry date' },
];

export const VERIFICATION_MODES = [
  { id: 'auto', label: 'Auto-complete' },
  { id: 'supervisor', label: 'Supervisor verify' },
  { id: 'manager_approval', label: 'Manager approval' },
  { id: 'audit', label: 'Periodic audit' },
];

export const SCHEDULE_TRIGGERS = [
  { id: 'daily', label: 'Daily' },
  { id: 'once', label: 'One-time' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'on_check_in', label: 'On employee check-in' },
  { id: 'on_shift_start', label: 'On shift start' },
  { id: 'before_open', label: 'Before outlet opening' },
  { id: 'interval', label: 'During operating hours (interval)' },
  { id: 'before_close', label: 'Before outlet closing' },
  { id: 'shift_handover', label: 'On shift handover' },
  { id: 'event', label: 'Event-triggered' },
  { id: 'manual', label: 'Manually assigned' },
];

export const PRIORITY_LEVELS = [
  { id: 'low', label: 'Low' },
  { id: 'normal', label: 'Normal' },
  { id: 'high', label: 'High' },
  { id: 'urgent', label: 'Urgent' },
];

export const TASK_STATUSES = [
  'not_started',
  'in_progress',
  'submitted',
  'approved',
  'rejected',
  'overdue',
  'cancelled',
];

const CASH_DENOMINATIONS = [500, 200, 100, 50, 20, 10, 5, 2, 1];
const SOP_META_FALLBACK_KEY = 'sop_fast_meta_v2';

export function getStepTypeMeta(typeId) {
  return DYNAMIC_STEP_TYPES.find((t) => t.id === typeId) || DYNAMIC_STEP_TYPES[0];
}

export function getStepTypeLabel(typeId) {
  return getStepTypeMeta(typeId).label;
}

export function getScheduleTriggerLabel(triggerId) {
  return SCHEDULE_TRIGGERS.find((t) => t.id === triggerId)?.label || 'Daily';
}

export const WEEKDAY_OPTIONS = [
  { id: 1, short: 'Mon', label: 'Monday' },
  { id: 2, short: 'Tue', label: 'Tuesday' },
  { id: 3, short: 'Wed', label: 'Wednesday' },
  { id: 4, short: 'Thu', label: 'Thursday' },
  { id: 5, short: 'Fri', label: 'Friday' },
  { id: 6, short: 'Sat', label: 'Saturday' },
  { id: 0, short: 'Sun', label: 'Sunday' },
];

export const SOP_SHIFT_OPTIONS = [
  { id: 'all_day', label: 'All day' },
  { id: 'morning', label: 'Morning' },
  { id: 'afternoon', label: 'Afternoon' },
  { id: 'evening', label: 'Evening' },
  { id: 'closing', label: 'Closing' },
];

export function getSopShiftLabel(shiftId) {
  if (!shiftId || shiftId === 'all_day') return '';
  return SOP_SHIFT_OPTIONS.find((s) => s.id === shiftId)?.label || '';
}

function parseDateKeyLocal(dateInput) {
  if (dateInput instanceof Date && !Number.isNaN(dateInput.getTime())) {
    return dateInput;
  }
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
    const [y, m, d] = dateInput.split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0, 0);
  }
  return new Date();
}

function formatDayKeyFromDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Returns true if the SOP is scheduled to run on the given local date / dayKey.
 * Backward-compatible: SOPs without specific days_of_week/day_of_month run every day.
 */
export function isSopScheduledForDate(sop, dateInput = new Date()) {
  if (!sop) return false;
  const meta = getSopMeta(sop);
  const trigger = meta.schedule_trigger || (sop.type === 'onetime' ? 'once' : 'daily');
  const cfg = meta.schedule_config || {};
  const d = parseDateKeyLocal(dateInput);
  const dayKey = formatDayKeyFromDate(d);

  if (cfg.start_date && /^\d{4}-\d{2}-\d{2}$/.test(cfg.start_date) && dayKey < cfg.start_date) {
    return false;
  }

  if (trigger === 'once') return true;

  if (trigger === 'monthly' && cfg.day_of_month) {
    const dom = d.getDate();
    if (cfg.day_of_month === 'last') {
      const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      return dom === lastDay;
    }
    const targetDom = Number(cfg.day_of_month);
    if (Number.isFinite(targetDom) && targetDom >= 1 && targetDom <= 31) {
      return dom === targetDom;
    }
  }

  const days = Array.isArray(cfg.days_of_week) ? cfg.days_of_week : [];
  if (days.length > 0 && days.length < 7) {
    return days.includes(d.getDay());
  }

  return true;
}

export const INTERVAL_PRESETS = [
  { value: '30', label: 'Every 30 min' },
  { value: '60', label: 'Every 1 hour' },
  { value: '120', label: 'Every 2 hours' },
  { value: '180', label: 'Every 3 hours' },
  { value: '240', label: 'Every 4 hours' },
  { value: '360', label: 'Every 6 hours' },
  { value: 'custom', label: 'Custom minutes' },
];

export const STEP_REPEAT_PRESETS = [
  { value: '0', label: 'No repeat' },
  { value: '30', label: 'Every 30m' },
  { value: '60', label: 'Every 1h' },
  { value: '120', label: 'Every 2h' },
  { value: '180', label: 'Every 3h' },
  { value: '240', label: 'Every 4h' },
  { value: '360', label: 'Every 6h' },
  { value: 'custom', label: 'Custom' },
];

export function formatIntervalMinutes(min) {
  const m = Math.max(0, Math.round(Number(min) || 0));
  if (!m) return '';
  if (m < 60) return `${m}m`;
  const hrs = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${hrs}h ${rem}m` : `${hrs}h`;
}

function ordinalDay(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '';
  const mod100 = v % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${v}th`;
  switch (v % 10) {
    case 1:
      return `${v}st`;
    case 2:
      return `${v}nd`;
    case 3:
      return `${v}rd`;
    default:
      return `${v}th`;
  }
}

export function getVerificationModeLabel(modeId) {
  return VERIFICATION_MODES.find((m) => m.id === modeId)?.label || 'Manager approval';
}

export function formatScheduleSummary(meta = {}) {
  const trigger = meta?.schedule_trigger || 'daily';
  const cfg = meta?.schedule_config || {};
  const base = getScheduleTriggerLabel(trigger);
  const shiftLabel = getSopShiftLabel(cfg.shift);
  const withShift = (text) => (shiftLabel ? `${text} · ${shiftLabel} shift` : text);

  const days = Array.isArray(cfg.days_of_week) ? cfg.days_of_week : [];
  const dayNames =
    days.length > 0 && days.length < 7
      ? WEEKDAY_OPTIONS.filter((d) => days.includes(d.id)).map((d) => d.short)
      : [];

  if (trigger === 'weekly' && dayNames.length > 0) {
    return withShift(`Weekly (${dayNames.join(', ')})`);
  }
  if (trigger === 'monthly' && cfg.day_of_month) {
    return withShift(
      cfg.day_of_month === 'last'
        ? 'Monthly (Last day)'
        : `Monthly (${ordinalDay(cfg.day_of_month)})`
    );
  }
  if (trigger === 'interval' && Number(cfg.interval_minutes) > 0) {
    const suffix = dayNames.length > 0 ? ` (${dayNames.join(', ')})` : '';
    return withShift(`Every ${formatIntervalMinutes(cfg.interval_minutes)}${suffix}`);
  }
  if (trigger === 'manual' && cfg.manual_due_date) {
    return withShift(`Manual (${cfg.manual_due_date})`);
  }
  if (dayNames.length > 0) {
    const isWeekdays =
      dayNames.length === 5 && [1, 2, 3, 4, 5].every((id) => days.includes(id));
    const isWeekends =
      dayNames.length === 2 && [6, 0].every((id) => days.includes(id));
    const label = isWeekdays ? 'Mon–Fri' : isWeekends ? 'Weekends' : dayNames.join(', ');
    return withShift(`${base} (${label})`);
  }
  return withShift(base);
}

/** Evaluate recurring step interval state (e.g. temperature check every 4 hours) */
export function getStepRepeatState(step, entry = {}, nowMs = Date.now()) {
  const intervalMin = Math.max(0, Math.round(Number(step?.repeatIntervalMin || 0)));
  if (!intervalMin) {
    return {
      isRecurring: false,
      intervalMin: 0,
      history: [],
      lastTs: null,
      nextDueAt: null,
      isDueNow: false,
      msUntilNext: 0,
    };
  }
  const history = Array.isArray(entry?.history) ? entry.history : [];
  const lastTs = history.length > 0 ? Number(history[history.length - 1]?.ts || 0) : Number(entry?.done ? entry?.ts || 0 : 0);
  if (!lastTs) {
    return {
      isRecurring: true,
      intervalMin,
      history,
      lastTs: null,
      nextDueAt: null,
      isDueNow: true,
      msUntilNext: 0,
    };
  }
  const nextDueAt = lastTs + intervalMin * 60 * 1000;
  const msUntilNext = Math.max(0, nextDueAt - nowMs);
  return {
    isRecurring: true,
    intervalMin,
    history,
    lastTs,
    nextDueAt,
    isDueNow: nowMs >= nextDueAt,
    msUntilNext,
  };
}

export function getDueRecurringSteps(sop, completion, nowMs = Date.now()) {
  const stepCs = completion?.step_completions || {};
  return (sop?.steps || []).filter((step) => {
    const state = getStepRepeatState(step, stepCs[step.id], nowMs);
    return state.isRecurring && state.lastTs && state.isDueNow;
  });
}

/** Parse comma- or newline-separated options into a clean unique string array */
export function parseChoiceOptions(raw) {
  if (Array.isArray(raw)) {
    return Array.from(new Set(raw.map((o) => String(o || '').trim()).filter(Boolean)));
  }
  return Array.from(
    new Set(
      String(raw || '')
        .split(/[\n,]/)
        .map((o) => o.trim())
        .filter(Boolean)
    )
  );
}

/** Normalize a step definition before saving so every configured property persists cleanly */
export function normalizeSopStep(s) {
  const stepType = s?.stepType || 'check';
  const clean = {
    id: s.id,
    text: String(s.text || '').trim(),
    stepType,
    isRequired: s.isRequired !== false,
    requirePhoto: stepType === 'photo' ? true : Boolean(s.requirePhoto),
  };

  if (s.instructions?.trim()) clean.instructions = s.instructions.trim();
  if (s.expectedOutcome?.trim()) clean.expectedOutcome = s.expectedOutcome.trim();
  if (s.verificationMode) clean.verificationMode = s.verificationMode;
  if (s.referenceUrl) clean.referenceUrl = s.referenceUrl;
  if (s.referenceName) clean.referenceName = s.referenceName;
  if (s.referenceType) clean.referenceType = s.referenceType;
  if (Number(s.repeatIntervalMin) > 0) {
    clean.repeatIntervalMin = Math.max(5, Math.round(Number(s.repeatIntervalMin)));
  }

  if (clean.requirePhoto || stepType === 'photo') {
    const rawMax = Math.round(Number(s.maxPhotos) || 1);
    clean.maxPhotos = Math.max(1, Math.min(5, rawMax));
    const rawTimer = Math.round(Number(s.photoTimerSec) || 0);
    clean.photoTimerSec = [0, 3, 5, 10].includes(rawTimer) ? rawTimer : 0;
  }

  if (stepType === 'inventory' || stepType === 'number') {
    if (s.unit?.trim()) clean.unit = s.unit.trim();
    if (s.minVal !== '' && s.minVal !== undefined && s.minVal !== null) clean.minVal = Number(s.minVal);
    if (s.maxVal !== '' && s.maxVal !== undefined && s.maxVal !== null) clean.maxVal = Number(s.maxVal);
  }
  if (stepType === 'temperature') {
    if (s.minTemp !== '' && s.minTemp !== undefined && s.minTemp !== null) clean.minTemp = Number(s.minTemp);
    if (s.maxTemp !== '' && s.maxTemp !== undefined && s.maxTemp !== null) clean.maxTemp = Number(s.maxTemp);
  }
  if (stepType === 'multi_choice') {
    clean.options = parseChoiceOptions(s.options ?? s.optionsText ?? []);
    clean.allowMultiple = Boolean(s.allowMultiple);
  }
  if (stepType === 'yes_no') {
    if (s.requireNoteOn === 'yes' || s.requireNoteOn === 'no') clean.requireNoteOn = s.requireNoteOn;
  }
  if (stepType === 'text') {
    if (s.minLength !== '' && s.minLength !== undefined && s.minLength !== null) {
      clean.minLength = Math.max(0, Math.floor(Number(s.minLength) || 0));
    }
    clean.multiline = s.multiline !== false;
  }
  if (stepType === 'timer') {
    clean.durationSec = Math.max(10, Math.floor(Number(s.durationSec) || 60));
  }
  if (stepType === 'rating') {
    clean.ratingScale = Number(s.ratingScale) === 10 ? 10 : 5;
    if (s.requireNoteBelow !== '' && s.requireNoteBelow !== undefined && s.requireNoteBelow !== null) {
      clean.requireNoteBelow = Number(s.requireNoteBelow);
    }
  }
  return clean;
}

/** Normalize attached photos for a step (supports legacy single photo_url and multi-photo arrays). */
export function getStepPhotos(entry = {}) {
  if (!entry || typeof entry !== 'object') return [];
  if (Array.isArray(entry.photos) && entry.photos.length > 0) {
    return entry.photos
      .filter((p) => p && (p.url || typeof p === 'string'))
      .map((p) => (typeof p === 'string' ? { url: p, path: '' } : { url: p.url, path: p.path || '', ts: p.ts || null }));
  }
  if (Array.isArray(entry.photo_urls) && entry.photo_urls.length > 0) {
    return entry.photo_urls
      .filter(Boolean)
      .map((url, idx) => ({
        url,
        path: Array.isArray(entry.photo_paths) ? entry.photo_paths[idx] || '' : '',
      }));
  }
  if (entry.photo_url) {
    return [{ url: entry.photo_url, path: entry.photo_path || '', ts: entry.ts || null }];
  }
  return [];
}

/** Validate whether a step entry has all required input/evidence data populated */
export function isDynamicStepReady(step, entry = {}) {
  const type = step?.stepType || 'check';
  const hasPhoto = getStepPhotos(entry).length > 0 || Boolean(entry.evidence_url);
  const reqPhotoOk = !step?.requirePhoto || hasPhoto;

  switch (type) {
    case 'check':
      return reqPhotoOk;
    case 'yes_no': {
      if (entry.answer !== 'yes' && entry.answer !== 'no') return false;
      if (step.requireNoteOn === entry.answer && !String(entry.note || '').trim()) return false;
      return reqPhotoOk;
    }
    case 'text': {
      const txt = String(entry.text_value || '').trim();
      const minLen = Number(step.minLength || 0);
      if (!txt || txt.length < minLen) return false;
      return reqPhotoOk;
    }
    case 'number': {
      const hasVal = entry.number_value !== '' && entry.number_value !== undefined && entry.number_value !== null;
      return hasVal && Number.isFinite(Number(entry.number_value)) && reqPhotoOk;
    }
    case 'multi_choice': {
      const arr = Array.isArray(entry.choices) ? entry.choices : entry.choice ? [entry.choice] : [];
      return arr.length > 0 && reqPhotoOk;
    }
    case 'photo':
      return hasPhoto;
    case 'video':
      return Boolean(entry.video_url || entry.evidence_url) && reqPhotoOk;
    case 'file':
      return Boolean(entry.file_url || entry.evidence_url) && reqPhotoOk;
    case 'inventory': {
      const hasOpen = entry.opening_count !== '' && entry.opening_count !== undefined && entry.opening_count !== null;
      const hasClose = entry.closing_count !== '' && entry.closing_count !== undefined && entry.closing_count !== null;
      return hasOpen && hasClose && reqPhotoOk;
    }
    case 'signature':
      return Boolean(entry.signature_data || String(entry.signed_name || '').trim()) && reqPhotoOk;
    case 'timer': {
      const target = Math.max(1, Number(step.durationSec) || 60);
      const elapsed = Number(entry.elapsed_sec || 0);
      return (Boolean(entry.timer_done) || elapsed >= target) && reqPhotoOk;
    }
    case 'approval':
      return Boolean(entry.approval_requested || entry.approval_status === 'approved' || entry.done);
    case 'datetime':
      return Boolean(entry.datetime_value) && reqPhotoOk;
    case 'rating': {
      const r = Number(entry.rating_value);
      if (!Number.isFinite(r) || r <= 0) return false;
      if (step.requireNoteBelow !== undefined && r <= Number(step.requireNoteBelow) && !String(entry.note || '').trim()) {
        return false;
      }
      return reqPhotoOk;
    }
    case 'cash': {
      const counts = entry.cash_counts || {};
      const hasEnteredCount = CASH_DENOMINATIONS.some((d) => {
        const val = counts[d] ?? counts[String(d)];
        return val !== '' && val !== null && val !== undefined && Number.isFinite(Number(val)) && Number(val) >= 0;
      });
      return hasEnteredCount && reqPhotoOk;
    }
    case 'temperature':
      return entry.temp_c !== '' && entry.temp_c !== undefined && entry.temp_c !== null && reqPhotoOk;
    case 'expiry':
      return Boolean(entry.expiry_date) && reqPhotoOk;
    default:
      return reqPhotoOk;
  }
}

export function getStepValidationMessage(step, entry = {}) {
  const type = step?.stepType || 'check';
  if (step?.requirePhoto && type !== 'photo' && getStepPhotos(entry).length === 0) {
    return 'Photo proof is required for this step.';
  }
  switch (type) {
    case 'yes_no':
      if (entry.answer !== 'yes' && entry.answer !== 'no') return 'Select Yes or No first.';
      if (step.requireNoteOn === entry.answer) return `Add a note explaining "${entry.answer === 'yes' ? 'Yes' : 'No'}".`;
      break;
    case 'text':
      return step.minLength > 0
        ? `Enter at least ${step.minLength} characters.`
        : 'Enter your response first.';
    case 'number':
      return 'Enter a valid number first.';
    case 'multi_choice':
      return 'Select at least one option first.';
    case 'photo':
      return 'Upload or take a photo first.';
    case 'video':
      return 'Upload or record a short video first.';
    case 'file':
      return 'Attach a file or document first.';
    case 'inventory':
      return 'Enter both opening and closing counts first.';
    case 'signature':
      return 'Sign or type your name to acknowledge first.';
    case 'timer':
      return 'Complete the timer before finishing this step.';
    case 'datetime':
      return 'Select date and time first.';
    case 'rating':
      if (Number(entry.rating_value) > 0 && step.requireNoteBelow !== undefined) {
        return `Add a comment for ratings of ${step.requireNoteBelow} or below.`;
      }
      return 'Select a rating score first.';
    case 'cash':
      return 'Enter bill or coin counts first.';
    case 'temperature':
      return 'Enter the temperature reading first.';
    case 'expiry':
      return 'Pick the expiry date first.';
    default:
      break;
  }
  return 'Complete this step first.';
}

/** Upload photo, video, file, or signature evidence safely with graceful fallback */
export async function uploadEvidenceFile({ workerId, sopId, stepId, file, kind = 'file' }) {
  const MAX_MB = kind === 'video' ? 25 : kind === 'file' ? 10 : 5;
  if (file.size > MAX_MB * 1024 * 1024) {
    return { error: new Error(`File must be under ${MAX_MB}MB.`), url: null, path: null };
  }

  const ext = (file.name?.split('.').pop() || (kind === 'video' ? 'mp4' : kind === 'photo' ? 'jpg' : 'bin')).toLowerCase();
  const path = `${workerId}/${sopId}/${stepId}/${Date.now()}-${kind}.${ext}`;
  const buckets = kind === 'photo' ? ['sop-evidence', 'sop-photos'] : ['sop-evidence'];

  for (const bucket of buckets) {
    const { error: uploadErr } = await supabase.storage
      .from(bucket)
      .upload(path, file, { upsert: true, contentType: file.type || undefined });
    if (!uploadErr) {
      const { data: signed } = await supabase.storage.from(bucket).createSignedUrl(path, 60 * 60 * 24);
      if (signed?.signedUrl) {
        return { error: null, url: signed.signedUrl, path, bucket, fileName: file.name, mimeType: file.type, size: file.size };
      }
    }
  }

  // Fallback to inline data URL for small files/images when sop-evidence bucket isn't provisioned yet
  if (file.size <= 2 * 1024 * 1024) {
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });
      return {
        error: null,
        url: dataUrl,
        path: `local:${path}`,
        bucket: 'local',
        fileName: file.name,
        mimeType: file.type,
        size: file.size,
      };
    } catch (err) {
      return { error: err, url: null, path: null };
    }
  }

  return {
    error: new Error('Run the dynamic SOP storage migration in Supabase to upload large files/videos.'),
    url: null,
    path: null,
  };
}

/** Upload optional reference image or document for a step in the SOP Builder */
export async function uploadReferenceFile({ restaurantId, sopId, file }) {
  const MAX_MB = 8;
  if (file.size > MAX_MB * 1024 * 1024) {
    return { error: new Error(`Reference file must be under ${MAX_MB}MB.`), url: null };
  }
  const ext = (file.name?.split('.').pop() || 'bin').toLowerCase();
  const path = `${restaurantId}/refs/${sopId || 'draft'}/${Date.now()}.${ext}`;
  const { error: uploadErr } = await supabase.storage
    .from('sop-evidence')
    .upload(path, file, { upsert: true, contentType: file.type || undefined });
  if (!uploadErr) {
    const { data: signed } = await supabase.storage.from('sop-evidence').createSignedUrl(path, 60 * 60 * 24 * 7);
    if (signed?.signedUrl) {
      return { error: null, url: signed.signedUrl, name: file.name, type: file.type || '' };
    }
  }
  if (file.size <= 1.5 * 1024 * 1024) {
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });
      return { error: null, url: dataUrl, name: file.name, type: file.type || '' };
    } catch (err) {
      return { error: err, url: null };
    }
  }
  return { error: new Error('Storage bucket sop-evidence not ready for large reference files.'), url: null };
}

// ============================================================================
// SOP Metadata Fallback (category, verification_mode, priority, schedule_trigger)
// Ensures new dynamic fields persist immediately even before migration runs.
// ============================================================================
function readMetaMap() {
  try {
    const raw = localStorage.getItem(SOP_META_FALLBACK_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveSopMetaFallback(sopId, meta) {
  if (!sopId) return;
  try {
    const map = readMetaMap();
    map[sopId] = { ...(map[sopId] || {}), ...meta };
    localStorage.setItem(SOP_META_FALLBACK_KEY, JSON.stringify(map));
  } catch {
    // ignore storage limits
  }
}

export function deleteSopMetaFallback(sopId) {
  if (!sopId) return;
  try {
    const map = readMetaMap();
    delete map[sopId];
    localStorage.setItem(SOP_META_FALLBACK_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function getSopMeta(sop) {
  const local = sop?.id ? readMetaMap()[sop.id] || {} : {};
  const fallbackTrigger = sop?.type === 'onetime' ? 'once' : 'daily';
  return {
    category: sop?.category || local.category || '',
    verification_mode: sop?.verification_mode || local.verification_mode || 'manager_approval',
    priority: sop?.priority || local.priority || 'normal',
    schedule_trigger: sop?.schedule_trigger || local.schedule_trigger || fallbackTrigger,
    schedule_config: sop?.schedule_config || local.schedule_config || {},
    completion_mode: sop?.completion_mode || local.completion_mode || 'all',
    target_role: sop?.target_role || local.target_role || 'worker',
    current_version: Number(sop?.current_version || local.current_version || 1),
  };
}

/** Save an immutable SOP version snapshot into sop_versions + sop_steps (best-effort until migrated) */
export async function recordSopVersionSnapshot({ sop, steps, userId }) {
  if (!sop?.id || !Array.isArray(steps)) return;
  try {
    const { data: latest } = await supabase
      .from('sop_versions')
      .select('version_number')
      .eq('sop_id', sop.id)
      .order('version_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    const nextVersion = (latest?.version_number || 0) + 1;
    const { data: versionRow, error: verErr } = await supabase
      .from('sop_versions')
      .insert({
        sop_id: sop.id,
        version_number: nextVersion,
        status: 'published',
        origin: 'manual',
        title: sop.title,
        description: sop.description || '',
        category: sop.category || null,
        verification_mode: sop.verification_mode || 'manager_approval',
        priority: sop.priority || 'normal',
        created_by: userId || null,
      })
      .select('id')
      .single();

    if (verErr || !versionRow?.id) return;

    await supabase.from('sop_steps').insert(
      steps.map((s, idx) => ({
        sop_version_id: versionRow.id,
        step_key: s.id,
        position: idx,
        step_type: s.stepType || 'check',
        label: s.text || '',
        instructions: s.instructions || null,
        expected_outcome: s.expectedOutcome || null,
        is_required: s.isRequired !== false,
        require_evidence: Boolean(s.requirePhoto || s.stepType === 'photo' || s.stepType === 'video' || s.stepType === 'file' || s.stepType === 'signature'),
        verification_mode: s.verificationMode || null,
        config: s,
        reference_media: s.referenceUrl ? [{ url: s.referenceUrl, name: s.referenceName || '', type: s.referenceType || '' }] : [],
      }))
    );

    saveSopMetaFallback(sop.id, { current_version: nextVersion });
  } catch {
    // Gracefully skip if sop_versions table has not been created yet
  }
}

/** Check if an error is due to missing additive SOP metadata columns */
export function isMissingDynamicSopColumnError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    /category|verification_mode|priority|schedule_trigger|current_version|is_template|schema cache|column .* does not exist/i.test(msg)
  );
}
