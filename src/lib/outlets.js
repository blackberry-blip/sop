import { supabase } from './supabase.js';

const OUTLETS_LOCAL_KEY = 'sop_fast_outlets_local_v1';
const ACTIVE_OUTLET_KEY = 'sop_fast_active_outlet_v1';
const ENTITY_OUTLET_MAP_KEY = 'sop_fast_entity_outlet_map_v1';
export const OUTLETS_CHANGED_EVENT = 'sop-fast-outlets-changed';

const makeId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });

function isMissingOutletsTableError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    /schema cache|could not find the table|relation .*outlets.* does not exist/i.test(msg)
  );
}

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(key, val, emit = false) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore storage quota errors
  }
  if (emit && typeof window !== 'undefined') {
    window.dispatchEvent(new Event(OUTLETS_CHANGED_EVENT));
  }
}

export function getActiveOutletId(restaurantId) {
  const map = readJson(ACTIVE_OUTLET_KEY, {});
  return map[restaurantId] || 'all';
}

export function setActiveOutletId(restaurantId, outletId) {
  const map = readJson(ACTIVE_OUTLET_KEY, {});
  map[restaurantId] = outletId || 'all';
  writeJson(ACTIVE_OUTLET_KEY, map, true);
}

export async function listOutlets(restaurantId, defaultName = 'Main Outlet') {
  const { data, error } = await supabase
    .from('outlets')
    .select('*')
    .eq('restaurant_id', restaurantId)
    .order('created_at', { ascending: true });

  if (!error) {
    if ((data || []).length > 0) return { data, error: null };
    // Auto-create a primary outlet when table is empty
    const created = await createOutlet({
      restaurantId,
      name: `${defaultName} — Main`,
      isPrimary: true,
    });
    return { data: created.data ? [created.data] : [], error: null };
  }

  if (!isMissingOutletsTableError(error)) {
    return { data: [], error };
  }

  const allLocal = readJson(OUTLETS_LOCAL_KEY, []);
  const mine = allLocal.filter((o) => o.restaurant_id === restaurantId);
  if (mine.length > 0) return { data: mine, error: null };

  const primary = {
    id: `outlet-primary-${restaurantId}`,
    restaurant_id: restaurantId,
    name: `${defaultName} — Main`,
    address: '',
    lat: null,
    lng: null,
    radius_meters: 150,
    is_primary: true,
    created_at: new Date().toISOString(),
  };
  writeJson(OUTLETS_LOCAL_KEY, [...allLocal, primary]);
  return { data: [primary], error: null };
}

export async function createOutlet({
  restaurantId,
  name,
  address = '',
  lat = null,
  lng = null,
  radiusMeters = 150,
  isPrimary = false,
}) {
  const payload = {
    restaurant_id: restaurantId,
    name: String(name || '').trim() || 'New Outlet',
    address: String(address || '').trim() || null,
    lat: lat === '' || lat === null || lat === undefined ? null : Number(lat),
    lng: lng === '' || lng === null || lng === undefined ? null : Number(lng),
    radius_meters: Math.max(25, Number(radiusMeters) || 150),
    is_primary: Boolean(isPrimary),
  };

  const { data, error } = await supabase.from('outlets').insert(payload).select().single();
  if (!error) {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(OUTLETS_CHANGED_EVENT));
    return { data, error: null };
  }
  if (!isMissingOutletsTableError(error)) return { data: null, error };

  const row = {
    id: makeId(),
    ...payload,
    created_at: new Date().toISOString(),
  };
  const all = readJson(OUTLETS_LOCAL_KEY, []);
  writeJson(OUTLETS_LOCAL_KEY, [...all, row], true);
  return { data: row, error: null };
}

export async function updateOutlet(outletId, patch) {
  const cleanPatch = {
    ...(patch.name !== undefined ? { name: String(patch.name).trim() } : {}),
    ...(patch.address !== undefined ? { address: String(patch.address || '').trim() || null } : {}),
    ...(patch.lat !== undefined ? { lat: patch.lat === '' || patch.lat === null ? null : Number(patch.lat) } : {}),
    ...(patch.lng !== undefined ? { lng: patch.lng === '' || patch.lng === null ? null : Number(patch.lng) } : {}),
    ...(patch.radius_meters !== undefined
      ? { radius_meters: Math.max(25, Number(patch.radius_meters) || 150) }
      : {}),
  };

  const { data, error } = await supabase
    .from('outlets')
    .update(cleanPatch)
    .eq('id', outletId)
    .select()
    .single();
  if (!error) {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(OUTLETS_CHANGED_EVENT));
    return { data, error: null };
  }
  if (!isMissingOutletsTableError(error)) return { data: null, error };

  const all = readJson(OUTLETS_LOCAL_KEY, []);
  let updated = null;
  const next = all.map((o) => {
    if (o.id !== outletId) return o;
    updated = { ...o, ...cleanPatch };
    return updated;
  });
  writeJson(OUTLETS_LOCAL_KEY, next, true);
  return { data: updated, error: null };
}

export async function deleteOutlet(outletId) {
  const { error } = await supabase.from('outlets').delete().eq('id', outletId);
  if (!error) {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(OUTLETS_CHANGED_EVENT));
    return { error: null };
  }
  if (!isMissingOutletsTableError(error)) return { error };

  const all = readJson(OUTLETS_LOCAL_KEY, []);
  writeJson(
    OUTLETS_LOCAL_KEY,
    all.filter((o) => o.id !== outletId),
    true
  );
  return { error: null };
}

export function getEntityOutletId(entityType, entity, fallbackOutletId = null) {
  if (entity?.outlet_id) return entity.outlet_id;
  if (!entity?.id) return fallbackOutletId;
  const map = readJson(ENTITY_OUTLET_MAP_KEY, {});
  return map[`${entityType}:${entity.id}`] || fallbackOutletId;
}

export function saveEntityOutletFallback(entityType, entityId, outletId) {
  if (!entityId) return;
  const map = readJson(ENTITY_OUTLET_MAP_KEY, {});
  if (outletId && outletId !== 'all') {
    map[`${entityType}:${entityId}`] = outletId;
  } else {
    delete map[`${entityType}:${entityId}`];
  }
  writeJson(ENTITY_OUTLET_MAP_KEY, map);
}

export function matchesOutletFilter(entityType, entity, activeOutletId, primaryOutletId) {
  if (!activeOutletId || activeOutletId === 'all') return true;
  const assigned = getEntityOutletId(entityType, entity, primaryOutletId);
  return assigned === activeOutletId;
}
