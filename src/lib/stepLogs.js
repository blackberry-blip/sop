export const STEP_TYPES = [
  { id: 'check', label: 'Checklist' },
  { id: 'cash', label: 'Cash count' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'temperature', label: 'Temperature' },
  { id: 'expiry', label: 'Expiry date' },
];

export const CASH_DENOMINATIONS = [500, 200, 100, 50, 20, 10, 5, 2, 1];

export function getStepType(step) {
  return step?.stepType || 'check';
}

export function calcCashTotal(counts = {}) {
  return CASH_DENOMINATIONS.reduce((sum, denom) => {
    const qty = Number(counts?.[denom] ?? counts?.[String(denom)] ?? 0);
    return sum + (Number.isFinite(qty) && qty > 0 ? Math.floor(qty) * denom : 0);
  }, 0);
}

export function formatCashAmount(amount) {
  const n = Number(amount) || 0;
  return `₹${n.toLocaleString('en-IN')}`;
}

export function calcInventoryDiff(openingVal, closingVal) {
  const hasOpen = openingVal !== '' && openingVal !== null && openingVal !== undefined;
  const hasClose = closingVal !== '' && closingVal !== null && closingVal !== undefined;
  if (!hasOpen || !hasClose) return null;
  const o = Number(openingVal);
  const c = Number(closingVal);
  if (!Number.isFinite(o) || !Number.isFinite(c)) return null;
  return Number((o - c).toFixed(2));
}

export function evaluateTemperature(value, minTemp, maxTemp) {
  if (value === '' || value === null || value === undefined) return { ok: null, label: '' };
  const t = Number(value);
  if (!Number.isFinite(t)) return { ok: null, label: '' };
  const hasMin = minTemp !== '' && minTemp !== null && minTemp !== undefined && Number.isFinite(Number(minTemp));
  const hasMax = maxTemp !== '' && maxTemp !== null && maxTemp !== undefined && Number.isFinite(Number(maxTemp));
  if (hasMin && t < Number(minTemp)) return { ok: false, label: `Too cold (< ${minTemp}°C)` };
  if (hasMax && t > Number(maxTemp)) return { ok: false, label: `Too warm (> ${maxTemp}°C)` };
  if (hasMin || hasMax) return { ok: true, label: 'In safe range' };
  return { ok: true, label: 'Logged' };
}

export function evaluateExpiry(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return { status: 'none', label: '' };
  const [y, m, d] = dateStr.split('-').map(Number);
  const exp = new Date(y, m - 1, d);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const diffDays = Math.round((exp.getTime() - now.getTime()) / 86400000);
  if (diffDays < 0) return { status: 'expired', label: `Expired ${Math.abs(diffDays)}d ago` };
  if (diffDays === 0) return { status: 'soon', label: 'Expires today' };
  if (diffDays <= 3) return { status: 'soon', label: `Expires in ${diffDays}d` };
  return { status: 'ok', label: `${diffDays}d left` };
}

export function isStepDataReady(step, entry = {}) {
  const type = getStepType(step);
  if (type === 'cash') {
    const counts = entry.cash_counts || {};
    return CASH_DENOMINATIONS.some((d) => Number(counts[d] || counts[String(d)] || 0) > 0);
  }
  if (type === 'inventory') {
    const hasOpen = entry.opening_count !== '' && entry.opening_count !== undefined && entry.opening_count !== null;
    const hasClose = entry.closing_count !== '' && entry.closing_count !== undefined && entry.closing_count !== null;
    return hasOpen && hasClose;
  }
  if (type === 'temperature') {
    return entry.temp_c !== '' && entry.temp_c !== undefined && entry.temp_c !== null;
  }
  if (type === 'expiry') {
    return Boolean(entry.expiry_date);
  }
  return true;
}
