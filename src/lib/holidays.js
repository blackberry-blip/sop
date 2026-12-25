import { supabase } from './supabase.js';
import { notifyHolidayPush } from './pushNotifications.js';

const HOLIDAYS_LOCAL_KEY = 'sop_fast_holidays_local_v1';
export const HOLIDAYS_CHANGED_EVENT = 'sop-fast-holidays-changed';

const makeId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });

function isMissingHolidaysTableError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    /schema cache|could not find the table|relation .*holidays.* does not exist/i.test(msg)
  );
}

function readLocal() {
  try {
    const raw = localStorage.getItem(HOLIDAYS_LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal(rows) {
  try {
    localStorage.setItem(HOLIDAYS_LOCAL_KEY, JSON.stringify(rows));
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(HOLIDAYS_CHANGED_EVENT));
  }
}

function sortByDate(rows) {
  return [...rows].sort((a, b) => String(a.holiday_date || '').localeCompare(String(b.holiday_date || '')));
}

export function formatHolidayDate(dateStr, locale = undefined) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export async function listHolidays(restaurantId) {
  const { data, error } = await supabase
    .from('holidays')
    .select('*')
    .eq('restaurant_id', restaurantId)
    .order('holiday_date', { ascending: true });

  if (!error) {
    return { data: sortByDate(data || []), error: null };
  }
  if (!isMissingHolidaysTableError(error)) {
    return { data: [], error };
  }
  const local = readLocal().filter((h) => h.restaurant_id === restaurantId);
  return { data: sortByDate(local), error: null };
}

export async function createHoliday({ restaurantId, createdBy, title, holidayDate, details }) {
  const payload = {
    restaurant_id: restaurantId,
    created_by: createdBy,
    title: title.trim(),
    holiday_date: holidayDate,
    details: details?.trim() || null,
  };

  const { data, error } = await supabase.from('holidays').insert(payload).select().single();
  if (!error) {
    if (data?.id) notifyHolidayPush(data.id);
    return { data, error: null };
  }
  if (!isMissingHolidaysTableError(error)) return { data: null, error };

  const newRow = {
    id: makeId(),
    ...payload,
    created_at: new Date().toISOString(),
  };
  writeLocal(sortByDate([...readLocal(), newRow]));
  return { data: newRow, error: null };
}

export async function deleteHoliday(holidayId) {
  const { error } = await supabase.from('holidays').delete().eq('id', holidayId);
  if (!error) return { error: null };
  if (!isMissingHolidaysTableError(error)) return { error };

  writeLocal(readLocal().filter((h) => h.id !== holidayId));
  return { error: null };
}
