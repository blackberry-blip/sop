const SOP_DEPT_FALLBACK_KEY = 'sop_fast_departments_v1';
const CUSTOM_DEPTS_KEY = 'sop_fast_custom_departments_v1';

export const DEFAULT_DEPARTMENTS = [
  'Kitchen',
  'Service',
  'Cleaning',
  'Bar',
  'Storage',
  'General',
];

function readJsonMap(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage errors
  }
}

export function isMissingDepartmentColumnError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    /department|schema cache|column .* does not exist/i.test(msg)
  );
}

export function normalizeDepartment(value) {
  const clean = String(value || '').trim();
  return clean || 'General';
}

export function getSopDepartment(sop) {
  if (sop?.department && String(sop.department).trim()) {
    return String(sop.department).trim();
  }
  if (sop?.id) {
    const map = readJsonMap(SOP_DEPT_FALLBACK_KEY);
    if (map[sop.id] && String(map[sop.id]).trim()) {
      return String(map[sop.id]).trim();
    }
  }
  return 'General';
}

export function saveSopDepartmentFallback(sopId, dept) {
  if (!sopId) return;
  const clean = String(dept || '').trim();
  const map = readJsonMap(SOP_DEPT_FALLBACK_KEY);
  if (clean) {
    map[sopId] = clean;
    addCustomDepartment(clean);
  } else {
    delete map[sopId];
  }
  writeJson(SOP_DEPT_FALLBACK_KEY, map);
}

export function deleteSopDepartmentFallback(sopId) {
  if (!sopId) return;
  const map = readJsonMap(SOP_DEPT_FALLBACK_KEY);
  if (sopId in map) {
    delete map[sopId];
    writeJson(SOP_DEPT_FALLBACK_KEY, map);
  }
}

export function getKnownDepartments(sops = []) {
  const seen = new Set(DEFAULT_DEPARTMENTS);
  try {
    const raw = localStorage.getItem(CUSTOM_DEPTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) {
      parsed.forEach((d) => {
        const clean = String(d || '').trim();
        if (clean) seen.add(clean);
      });
    }
  } catch {
    // ignore
  }
  sops.forEach((s) => {
    const d = getSopDepartment(s);
    if (d) seen.add(d);
  });
  return Array.from(seen);
}

export function addCustomDepartment(dept) {
  const clean = String(dept || '').trim();
  if (!clean) return;
  if (DEFAULT_DEPARTMENTS.some((d) => d.toLowerCase() === clean.toLowerCase())) return;
  try {
    const raw = localStorage.getItem(CUSTOM_DEPTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed) ? parsed : [];
    if (!list.some((d) => String(d).toLowerCase() === clean.toLowerCase())) {
      list.push(clean);
      writeJson(CUSTOM_DEPTS_KEY, list);
    }
  } catch {
    // ignore
  }
}

const WORKER_DEPT_FALLBACK_KEY = 'sop_fast_worker_departments_v1';

export function inferDepartmentFromRole(role) {
  const text = String(role || '').toLowerCase();
  if (!text) return 'General';
  if (/cook|chef|grill|prep|kitchen|bakery|baker|pastry/.test(text)) return 'Kitchen';
  if (/server|waiter|waitress|host|dining|front|cashier|runner/.test(text)) return 'Service';
  if (/clean|janitor|housekeep|dish|steward/.test(text)) return 'Cleaning';
  if (/bar|mixolog|barista|drink|beverage/.test(text)) return 'Bar';
  if (/store|stock|inventory|warehouse|purchas/.test(text)) return 'Storage';
  return 'General';
}

export function getWorkerDepartment(worker) {
  if (worker?.department && String(worker.department).trim()) {
    return String(worker.department).trim();
  }
  if (worker?.id) {
    const map = readJsonMap(WORKER_DEPT_FALLBACK_KEY);
    if (map[worker.id] && String(map[worker.id]).trim()) {
      return String(map[worker.id]).trim();
    }
  }
  return inferDepartmentFromRole(worker?.worker_role);
}

export function saveWorkerDepartmentFallback(workerId, dept) {
  if (!workerId) return;
  const clean = String(dept || '').trim();
  const map = readJsonMap(WORKER_DEPT_FALLBACK_KEY);
  if (clean) {
    map[workerId] = clean;
    addCustomDepartment(clean);
  } else {
    delete map[workerId];
  }
  writeJson(WORKER_DEPT_FALLBACK_KEY, map);
}

export function deleteWorkerDepartmentFallback(workerId) {
  if (!workerId) return;
  const map = readJsonMap(WORKER_DEPT_FALLBACK_KEY);
  if (workerId in map) {
    delete map[workerId];
    writeJson(WORKER_DEPT_FALLBACK_KEY, map);
  }
}

