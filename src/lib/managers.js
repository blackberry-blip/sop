import { createClient } from '@supabase/supabase-js';
import { supabase, phoneToEmail } from './supabase.js';
import { getSopMeta, saveSopMetaFallback } from './sopEngine.js';

const MANAGER_OUTLETS_KEY = 'sop_fast_manager_outlets_v1';
export const MANAGERS_CHANGED_EVENT = 'sop-fast-managers-changed';

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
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
    window.dispatchEvent(new Event(MANAGERS_CHANGED_EVENT));
  }
}

function isMissingColumnErr(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    /assigned_outlet_ids|target_role|schema cache|column .* does not exist/i.test(msg)
  );
}

/**
 * Returns the assigned outlet IDs for a manager profile.
 * Empty array means the manager has access to all outlets (backward compatible).
 */
export function getManagerOutletIds(profile) {
  if (!profile) return [];
  if (profile.role === 'owner') return [];
  if (Array.isArray(profile.assigned_outlet_ids) && profile.assigned_outlet_ids.length > 0) {
    return profile.assigned_outlet_ids.filter(Boolean);
  }
  const map = readJson(MANAGER_OUTLETS_KEY, {});
  const local = map[profile.id];
  return Array.isArray(local) ? local.filter(Boolean) : [];
}

/** Check if a manager profile can access a specific outlet ID. */
export function managerCanAccessOutlet(profile, outletId) {
  if (!profile || profile.role === 'owner') return true;
  const ids = getManagerOutletIds(profile);
  if (ids.length === 0) return true;
  if (!outletId || outletId === 'all') return true;
  return ids.includes(outletId);
}

/** Save assigned outlet IDs for a manager (writes to Supabase + localStorage fallback). */
export async function saveManagerOutletIds(managerId, outletIds = []) {
  const clean = Array.from(new Set((outletIds || []).filter((id) => id && id !== 'all')));
  const map = readJson(MANAGER_OUTLETS_KEY, {});
  map[managerId] = clean;
  writeJson(MANAGER_OUTLETS_KEY, map, true);

  try {
    const { error } = await supabase
      .from('profiles')
      .update({ assigned_outlet_ids: clean })
      .eq('id', managerId);
    if (error && !isMissingColumnErr(error)) {
      return { error, localOnly: false };
    }
    return { error: null, localOnly: Boolean(error) };
  } catch (err) {
    return { error: err, localOnly: true };
  }
}

/** Detect whether an SOP is targeted at managers (Owner -> Manager checklist). */
export function isManagerSop(sop, managers = []) {
  if (!sop) return false;
  if (sop.target_role === 'manager') return true;
  const meta = getSopMeta(sop);
  if (meta.target_role === 'manager') return true;
  const assigned = Array.isArray(sop.assigned_to) ? sop.assigned_to : [];
  if (assigned.length > 0 && Array.isArray(managers) && managers.length > 0) {
    const managerSet = new Set(managers.map((m) => m.id));
    if (assigned.every((id) => managerSet.has(id))) return true;
  }
  return false;
}

/** Tag an SOP locally (and best-effort in DB) as targeted at managers or workers. */
export async function tagSopTargetRole(sopId, targetRole = 'manager') {
  if (!sopId) return;
  saveSopMetaFallback(sopId, { target_role: targetRole });
  try {
    await supabase.from('sops').update({ target_role: targetRole }).eq('id', sopId);
  } catch {
    // Graceful fallback if target_role column hasn't been migrated yet
  }
}

/**
 * Create a new manager account (role = 'manager') for the owner's restaurant
 * using an isolated Supabase auth client so the owner stays signed in.
 */
export async function createManagerAccount({
  restaurantId,
  name,
  phone,
  password,
  assignedOutletIds = [],
  title = 'Outlet Manager',
}) {
  const cleanName = String(name || '').trim();
  const cleanPhone = String(phone || '').replace(/\D/g, '');
  const cleanPass = String(password || '');
  const cleanOutlets = Array.from(new Set((assignedOutletIds || []).filter((id) => id && id !== 'all')));
  const cleanTitle = String(title || 'Outlet Manager').trim();

  if (!cleanName) return { error: new Error('Enter manager full name.') };
  if (cleanPhone.length < 8) return { error: new Error('Enter a valid phone number.') };
  if (cleanPass.length < 6) return { error: new Error('Password must be at least 6 characters.') };

  // 1. Prefer server-side create-worker Edge Function (admin API with email_confirm: true, no rate limit)
  try {
    const { data, error } = await supabase.functions.invoke('create-worker', {
      body: {
        name: cleanName,
        phone: cleanPhone,
        password: cleanPass,
        workerRole: cleanTitle,
        role: 'manager',
        assignedOutletIds: cleanOutlets,
      },
    });
    if (!error && (data?.managerId || data?.workerId)) {
      const createdId = data.managerId || data.workerId;
      let createdProfile = data?.profile || null;

      // Always verify/promote in case an older deployed create-worker ignored role: 'manager'
      if (!data?.managerId) {
        const promoPatch = {
          role: 'manager',
          worker_role: cleanTitle,
          assigned_outlet_ids: cleanOutlets,
        };
        let promoRes = await supabase
          .from('profiles')
          .update(promoPatch)
          .eq('id', createdId)
          .select()
          .maybeSingle();
        if (promoRes.error && isMissingColumnErr(promoRes.error)) {
          const { assigned_outlet_ids: _ignored, ...rest } = promoPatch;
          promoRes = await supabase
            .from('profiles')
            .update(rest)
            .eq('id', createdId)
            .select()
            .maybeSingle();
        }
        if (promoRes.data) createdProfile = promoRes.data;
        if (promoRes.error || createdProfile?.role !== 'manager') {
          return {
            error: new Error(
              'The deployed create-worker Edge Function is outdated and created a staff profile instead of a manager. Redeploy supabase/functions/create-worker/index.ts with role="manager" support, or promote this user in Supabase.'
            ),
          };
        }
      }

      if (!createdProfile) {
        const { data: fetched } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', createdId)
          .maybeSingle();
        createdProfile = fetched || {
          id: createdId,
          restaurant_id: restaurantId,
          role: 'manager',
          full_name: cleanName,
          phone: cleanPhone,
          worker_role: cleanTitle,
          assigned_outlet_ids: cleanOutlets,
          created_at: new Date().toISOString(),
        };
      }

      const map = readJson(MANAGER_OUTLETS_KEY, {});
      map[createdId] = cleanOutlets;
      writeJson(MANAGER_OUTLETS_KEY, map, true);
      return { data: createdProfile, error: null };
    }
    if (error) {
      let detail = String(error.message || '');
      try {
        const ctx = await error.context?.json();
        if (ctx?.error) detail = String(ctx.error);
      } catch {
        // ignore JSON parse errors
      }
      const isOldWorkerOnlyFn =
        /Only (owners or )?managers can create workers/i.test(detail);
      const isFetchError =
        error.name === 'FunctionsFetchError' ||
        /Failed to send a request to the Edge Function|not found|404/i.test(detail);
      if (!isFetchError && !isOldWorkerOnlyFn) {
        if (/already been registered|already exists/i.test(detail)) {
          return {
            error: new Error(
              'This phone already has a login in Supabase Auth. Delete that unlinked user in Authentication → Users (or confirm/link it in SQL) and try again.'
            ),
          };
        }
        return { error: new Error(detail || 'Could not create manager account.') };
      }
    }
  } catch {
    // Fall back to client-side creation if Edge Function isn't deployed yet
  }

  // 2. Fallback: isolated client-side signUp (may hit Supabase email rate limit if Confirm Email is ON)
  const url =
    import.meta.env.VITE_SUPABASE_URL ||
    import.meta.env.NEXT_PUBLIC_SUPABASE_URL ||
    import.meta.env.SUPABASE_URL;

  const anonKey =
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    import.meta.env.SUPABASE_ANON_KEY;

  if (!url || !anonKey) return { error: new Error('Missing Supabase environment variables.') };

  const email = phoneToEmail(cleanPhone);

  const tempClient = createClient(url, anonKey, {
    auth: { persistSession: false },
  });

  const { data: authData, error: signUpErr } = await tempClient.auth.signUp({
    email,
    password: cleanPass,
  });

  if (signUpErr) {
    if (/rate limit/i.test(String(signUpErr.message || ''))) {
      return {
        error: new Error(
          'Email rate limit exceeded. Turn OFF "Confirm email" in Supabase Auth → Providers → Email (or deploy the updated create-worker Edge Function).'
        ),
      };
    }
    return { error: new Error(signUpErr.message) };
  }
  const newUserId = authData?.user?.id;
  if (!newUserId) {
    return { error: new Error('Could not create manager login account.') };
  }

  const baseProfile = {
    id: newUserId,
    restaurant_id: restaurantId,
    role: 'manager',
    full_name: cleanName,
    phone: cleanPhone,
    worker_role: cleanTitle,
  };

  let insertRes = await supabase
    .from('profiles')
    .insert({ ...baseProfile, assigned_outlet_ids: cleanOutlets })
    .select()
    .single();

  if (insertRes.error && isMissingColumnErr(insertRes.error)) {
    insertRes = await supabase.from('profiles').insert(baseProfile).select().single();
  }

  if (insertRes.error) {
    return { error: new Error(`Failed to create manager profile: ${insertRes.error.message}`) };
  }

  const map = readJson(MANAGER_OUTLETS_KEY, {});
  map[newUserId] = cleanOutlets;
  writeJson(MANAGER_OUTLETS_KEY, map, true);

  return { data: insertRes.data, error: null };
}

/** Update a manager's basic profile info & assigned outlets. */
export async function updateManagerProfile({ managerId, fullName, title, assignedOutletIds }) {
  if (!managerId) return { error: new Error('Missing manager ID.') };
  const cleanOutlets = Array.isArray(assignedOutletIds)
    ? Array.from(new Set(assignedOutletIds.filter((id) => id && id !== 'all')))
    : undefined;

  const patch = {};
  if (fullName !== undefined) patch.full_name = String(fullName).trim();
  if (title !== undefined) patch.worker_role = String(title).trim() || 'Outlet Manager';
  if (cleanOutlets !== undefined) patch.assigned_outlet_ids = cleanOutlets;

  let res = await supabase.from('profiles').update(patch).eq('id', managerId).select().single();
  if (res.error && isMissingColumnErr(res.error) && cleanOutlets !== undefined) {
    const { assigned_outlet_ids: _ignored, ...rest } = patch;
    res = await supabase.from('profiles').update(rest).eq('id', managerId).select().single();
  }

  if (cleanOutlets !== undefined) {
    const map = readJson(MANAGER_OUTLETS_KEY, {});
    map[managerId] = cleanOutlets;
    writeJson(MANAGER_OUTLETS_KEY, map, true);
  } else if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(MANAGERS_CHANGED_EVENT));
  }

  return { data: res.data || null, error: res.error || null };
}

/** Remove a manager profile from the restaurant. */
export async function removeManagerProfile(managerId) {
  if (!managerId) return { error: new Error('Missing manager ID.') };
  const { error } = await supabase.from('profiles').delete().eq('id', managerId);
  if (!error) {
    const map = readJson(MANAGER_OUTLETS_KEY, {});
    delete map[managerId];
    writeJson(MANAGER_OUTLETS_KEY, map, true);
  }
  return { error: error || null };
}
