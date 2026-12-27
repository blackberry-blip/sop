import { supabase } from './supabase.js';

const OPEN_TO_WORK_LOCAL_KEY = 'sop_fast_open_to_work_v1';
export const OPEN_TO_WORK_EVENT = 'sop-fast-open-to-work-changed';

export function isMissingOpenToWorkColumnError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    /open_to_work|schema cache|column .* does not exist/i.test(msg)
  );
}

function readLocalMap() {
  try {
    const raw = localStorage.getItem(OPEN_TO_WORK_LOCAL_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalMap(map) {
  try {
    localStorage.setItem(OPEN_TO_WORK_LOCAL_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(OPEN_TO_WORK_EVENT));
  }
}

/**
 * Returns the transparent Open-to-Work status for a staff profile.
 * Intentionally readable by both the worker and their current manager/owner.
 */
export function getOpenToWorkStatus(profile) {
  if (!profile) return { openToWork: false, updatedAt: null };
  if (typeof profile.open_to_work === 'boolean') {
    return {
      openToWork: profile.open_to_work,
      updatedAt: profile.open_to_work_updated_at || null,
    };
  }
  if (!profile.id) return { openToWork: false, updatedAt: null };
  const map = readLocalMap();
  const entry = map[profile.id];
  if (entry && typeof entry.openToWork === 'boolean') {
    return {
      openToWork: entry.openToWork,
      updatedAt: entry.updatedAt || null,
    };
  }
  return { openToWork: false, updatedAt: null };
}

export async function saveOpenToWorkStatus(workerId, openToWork) {
  if (!workerId) return { error: new Error('Missing worker ID.') };
  const enabled = Boolean(openToWork);
  const nowIso = new Date().toISOString();

  const map = readLocalMap();
  map[workerId] = { openToWork: enabled, updatedAt: nowIso };
  writeLocalMap(map);

  const { error } = await supabase
    .from('profiles')
    .update({ open_to_work: enabled, open_to_work_updated_at: nowIso })
    .eq('id', workerId);

  if (error && !isMissingOpenToWorkColumnError(error)) {
    return { error };
  }
  return { error: null, localFallback: Boolean(error), updatedAt: nowIso };
}

function clampText(raw, maxLen = 60) {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function clampPct(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function clampStar(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.max(1, Math.min(5, Number(n.toFixed(1))));
}

function toMonthKey(iso) {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function formatTenureShort(joinMonthKey, locale = undefined) {
  if (!joinMonthKey || !/^\d{4}-\d{2}$/.test(joinMonthKey)) return '';
  const [y, m] = joinMonthKey.split('-').map(Number);
  const start = new Date(y, m - 1, 1);
  if (Number.isNaN(start.getTime())) return '';
  const monthLabel = start.toLocaleDateString(locale, { month: 'short', year: 'numeric' });
  const now = new Date();
  const months = Math.max(
    1,
    (now.getFullYear() - y) * 12 + (now.getMonth() - (m - 1)) + 1
  );
  if (months < 12) return `Since ${monthLabel} · ${months} mo`;
  const yrs = Math.floor(months / 12);
  const rem = months % 12;
  return rem > 0
    ? `Since ${monthLabel} · ${yrs}y ${rem}m`
    : `Since ${monthLabel} · ${yrs}y`;
}

/**
 * Returns the staff member's actual job position / role rather than generic "Staff".
 */
export function resolveStaffPosition(profile, deptFallback = '') {
  const role = clampText(profile?.worker_role || profile?.position || '', 40);
  if (role && role.toLowerCase() !== 'staff') return role;
  const dept = clampText(profile?.department || deptFallback || '', 40);
  if (dept && dept.toLowerCase() !== 'general' && dept.toLowerCase() !== 'staff') return dept;
  if (dept) return dept;
  if (role) return role;
  return 'Team Member';
}

/**
 * A staff member earns the Verified Work Passport badge once they have at least
 * one real tracked attendance or task completion record on Churmuri Task.
 */
export function hasVerifiedWorkPassport({
  presentDays = 0,
  ratedDays = 0,
  workerId = null,
  attendanceLogs = [],
  completions = [],
} = {}) {
  if (Number(presentDays) > 0 || Number(ratedDays) > 0) return true;
  if (workerId) {
    if (attendanceLogs.some((l) => l?.worker_id === workerId)) return true;
    if (
      completions.some(
        (c) =>
          c?.worker_id === workerId &&
          (c?.completed_at ||
            Object.values(c?.step_completions || {}).some((s) => Boolean(s?.done)))
      )
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Builds a privacy-safe verified work passport snapshot.
 * Excludes phone numbers, internal SOP names, complaint logs, and evidence photos.
 */
export function buildWorkPassportSnapshot({
  profile,
  ratingTrend30d,
  metrics,
  attendanceLogs = [],
  restaurantName = '',
  deptFallback = '',
  includeWorkplace = true,
  openToWork = false,
}) {
  const idFrag = String(profile?.id || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 8)
    .toUpperCase();

  // Compute 30-day attendance rate from real logs/completions minus leave days
  const leaveSet = new Set(Array.isArray(metrics?.leaveDates) ? metrics.leaveDates : []);
  const presentSet = new Set(Array.isArray(metrics?.presentDates) ? metrics.presentDates : []);
  attendanceLogs.forEach((l) => {
    if (l?.day_key) presentSet.add(l.day_key);
  });

  const now = new Date();
  const joinDt = profile?.created_at ? new Date(profile.created_at) : null;
  const joinStr =
    joinDt && !Number.isNaN(joinDt.getTime())
      ? `${joinDt.getFullYear()}-${String(joinDt.getMonth() + 1).padStart(2, '0')}-${String(
          joinDt.getDate()
        ).padStart(2, '0')}`
      : null;

  let tracked30 = 0;
  let present30 = 0;
  for (let offset = 0; offset < 30; offset += 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
    if (joinStr && key < joinStr) continue;
    if (leaveSet.has(key)) continue;
    tracked30 += 1;
    if (presentSet.has(key)) present30 += 1;
  }

  // If account is new and has present days recorded earlier than tracked30, keep consistent
  const attendancePct =
    tracked30 > 0 && presentSet.size > 0
      ? Math.max(0, Math.min(100, Math.round((present30 / tracked30) * 100)))
      : presentSet.size > 0
      ? 100
      : null;

  const today = new Date();
  const issuedDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(today.getDate()).padStart(2, '0')}`;

  const positionLabel = resolveStaffPosition(profile, deptFallback);
  const deptLabel = clampText(profile?.department || deptFallback || '', 40);
  const qualityPct = clampPct(ratingTrend30d?.qualityAvg);
  const qualityStars =
    qualityPct !== null
      ? clampStar((qualityPct / 100) * 5)
      : 5.0;

  return {
    v: 2,
    ref: idFrag ? `CT-${idFrag}` : 'CT-LOCAL',
    name: clampText(profile?.full_name || 'Team Member', 60),
    role: positionLabel,
    dept: deptLabel,
    org: includeWorkplace ? clampText(restaurantName, 60) : '',
    joined: toMonthKey(profile?.created_at),
    openToWork: Boolean(openToWork),
    score: clampPct(ratingTrend30d?.avgScore),
    stars: qualityStars,
    ratedDays: Math.max(0, Math.min(365, Math.round(Number(ratingTrend30d?.ratedDaysCount || 0)))),
    attendancePct,
    tasksPct: clampPct(ratingTrend30d?.tasksAvg),
    punctualityPct: clampPct(ratingTrend30d?.punctualityAvg),
    qualityPct,
    presentDays: Math.max(0, Math.round(Number(presentSet.size || metrics?.presentDays || 0))),
    issued: issuedDate,
  };
}

function utf8ToBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUtf8(b64url) {
  const norm = String(b64url || '')
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const padded = norm + '='.repeat((4 - (norm.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function getPublicAppOrigin() {
  const configured =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_PUBLIC_APP_URL
      ? String(import.meta.env.VITE_PUBLIC_APP_URL).trim().replace(/\/+$/, '')
      : '';
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return '';
}

/**
 * Compact v2 positional array encoding shrinks QR payload ~45% compared to JSON
 * objects so phone cameras, WhatsApp, and Google Lens scan reliably and quickly.
 */
export function encodeWorkPassport(snapshot) {
  try {
    const arr = [
      2,
      clampText(snapshot.ref, 16),
      clampText(snapshot.name, 48),
      clampText(snapshot.role, 32),
      clampText(snapshot.dept, 28),
      clampText(snapshot.org, 40),
      /^\d{4}-\d{2}$/.test(snapshot.joined || '') ? snapshot.joined : '',
      snapshot.openToWork ? 1 : 0,
      snapshot.score ?? '',
      snapshot.stars ?? '',
      snapshot.ratedDays ?? 0,
      snapshot.attendancePct ?? '',
      snapshot.tasksPct ?? '',
      snapshot.punctualityPct ?? '',
      snapshot.qualityPct ?? '',
      snapshot.presentDays ?? 0,
      /^\d{4}-\d{2}-\d{2}$/.test(snapshot.issued || '') ? snapshot.issued : '',
    ];
    return utf8ToBase64Url(JSON.stringify(arr));
  } catch {
    return '';
  }
}

export function decodeWorkPassport(encoded) {
  if (!encoded || typeof encoded !== 'string' || encoded.length > 2048) return null;
  try {
    const parsed = JSON.parse(base64UrlToUtf8(encoded));
    // v2 compact positional array
    if (Array.isArray(parsed) && parsed[0] === 2) {
      const name = clampText(parsed[2], 60);
      if (!name) return null;
      return {
        v: 2,
        ref: clampText(parsed[1] || 'CT-VERIFIED', 20),
        name,
        role: clampText(parsed[3] || 'Team Member', 40),
        dept: clampText(parsed[4] || '', 40),
        org: clampText(parsed[5] || '', 60),
        joined: /^\d{4}-\d{2}$/.test(parsed[6] || '') ? parsed[6] : '',
        openToWork: Boolean(parsed[7]),
        score: clampPct(parsed[8]),
        stars: clampStar(parsed[9]),
        ratedDays: Math.max(0, Math.min(365, Math.round(Number(parsed[10] || 0)))),
        attendancePct: clampPct(parsed[11]),
        tasksPct: clampPct(parsed[12]),
        punctualityPct: clampPct(parsed[13]),
        qualityPct: clampPct(parsed[14]),
        presentDays: Math.max(0, Math.min(3650, Math.round(Number(parsed[15] || 0)))),
        issued: /^\d{4}-\d{2}-\d{2}$/.test(parsed[16] || '') ? parsed[16] : '',
      };
    }
    // Backward-compatible v1 object format
    if (!parsed || typeof parsed !== 'object' || parsed.v !== 1) return null;
    const name = clampText(parsed.n, 60);
    if (!name) return null;
    return {
      v: 1,
      ref: clampText(parsed.id || 'CT-VERIFIED', 20),
      name,
      role: clampText(parsed.r || 'Team Member', 40),
      dept: clampText(parsed.d || '', 40),
      org: clampText(parsed.o || '', 60),
      joined: /^\d{4}-\d{2}$/.test(parsed.j || '') ? parsed.j : '',
      openToWork: Boolean(parsed.ow),
      score: clampPct(parsed.sc),
      stars: clampStar(parsed.st),
      ratedDays: Math.max(0, Math.min(365, Math.round(Number(parsed.rd || 0)))),
      attendancePct: clampPct(parsed.ap),
      tasksPct: clampPct(parsed.tk),
      punctualityPct: clampPct(parsed.pu),
      qualityPct: clampPct(parsed.qu),
      presentDays: Math.max(0, Math.min(3650, Math.round(Number(parsed.pd || 0)))),
      issued: /^\d{4}-\d{2}-\d{2}$/.test(parsed.is || '') ? parsed.is : '',
    };
  } catch {
    return null;
  }
}

export function getWorkPassportUrl(snapshot) {
  const token = encodeWorkPassport(snapshot);
  const origin = getPublicAppOrigin();
  if (!token || !origin) return '';
  return `${origin}/passport?d=${token}`;
}

export function formatPassportShareText(snapshot, url) {
  const qualityStars =
    snapshot.qualityPct !== null && snapshot.qualityPct !== undefined
      ? Math.max(1, Math.min(5, (snapshot.qualityPct / 100) * 5))
      : 5.0;
  const lines = [
    `${snapshot.name} — Verified Work Passport (Churmuri Task)`,
    snapshot.role + (snapshot.dept && snapshot.dept !== snapshot.role ? ` · ${snapshot.dept}` : ''),
    `Rating: ★ ${qualityStars.toFixed(1)} / 5`,
  ];
  const stats = [];
  if (snapshot.attendancePct !== null) stats.push(`Attendance ${snapshot.attendancePct}%`);
  if (snapshot.qualityPct !== null) stats.push(`First-try ${snapshot.qualityPct}%`);
  if (snapshot.punctualityPct !== null) {
    const rel =
      snapshot.punctualityPct >= 92
        ? 'Rock solid'
        : snapshot.punctualityPct >= 82
        ? 'Dependable'
        : snapshot.punctualityPct >= 68
        ? 'Steady'
        : snapshot.punctualityPct >= 50
        ? 'Mixed'
        : 'Needs focus';
    stats.push(`Reliability: ${rel}`);
  }
  if (stats.length) lines.push(stats.join(' · '));
  if (url) lines.push('', url);
  return lines.join('\n');
}
