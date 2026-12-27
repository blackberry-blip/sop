import { createClient } from '@supabase/supabase-js';
import { supabase, phoneToEmail } from './supabase';
import { isDynamicStepReady } from './sopEngine.js';

// ============================================================================
// Day key helpers
// ============================================================================
// For recurring SOPs, we use today's date in the user's local timezone.
// For one-time SOPs, we use the literal string 'once' so there's only ever
// one completion record per (sop, worker).
export const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const dayKeyFor = (sopType) => (sopType === 'recurring' ? todayKey() : 'once');

// ============================================================================
// Progress helpers
// ============================================================================
export const computeProgress = (sop, completion) => {
  const steps = sop.steps || [];
  const total = steps.length;
  const stepsDone = completion?.step_completions || {};
  const done = steps.filter(s => stepsDone[s.id]?.done).length;
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
};

export const isFullyComplete = (sop, completion) => {
  const steps = sop.steps || [];
  const stepsDone = completion?.step_completions || {};
  return steps.every((s) => {
    // Optional steps never block submitting the task
    if (s.isRequired === false) return true;
    const cs = stepsDone[s.id];
    if (!cs?.done) return false;
    if (!isDynamicStepReady(s, cs)) return false;
    return true;
  });
};

// ============================================================================
// Client-side fallback for worker creation
// ============================================================================
// Used if the create-worker Edge Function is not deployed or unreachable.
// Uses an isolated Supabase client without session persistence so the
// manager's active auth session is preserved.
const createWorkerClientSide = async ({ name, phone, password, workerRole }) => {
  const url =
    import.meta.env.VITE_SUPABASE_URL ||
    import.meta.env.NEXT_PUBLIC_SUPABASE_URL ||
    import.meta.env.SUPABASE_URL;

  const anonKey =
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    import.meta.env.SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return { error: new Error('Missing Supabase environment variables') };
  }

  // Get current user's profile to retrieve restaurant_id and verify manager role
  const { data: { user }, error: userErr } = await supabase.auth.getUser();
  if (userErr || !user) {
    return { error: new Error('Not signed in') };
  }

  const { data: profile, error: profileErr } = await supabase
    .from('profiles')
    .select('restaurant_id, role')
    .eq('id', user.id)
    .single();

  if (profileErr || !profile) {
    return { error: new Error('Caller profile not found') };
  }
  if (profile.role !== 'manager' && profile.role !== 'owner') {
    return { error: new Error('Only managers or owners can create workers') };
  }

  const cleanPhone = String(phone).replace(/\D/g, '');
  const email = phoneToEmail(cleanPhone);

  // Standalone Supabase client with persistSession: false
  // so creating the auth account does NOT sign out the manager
  const tempClient = createClient(url, anonKey, {
    auth: { persistSession: false }
  });

  const { data: authData, error: signUpErr } = await tempClient.auth.signUp({
    email,
    password,
  });

  if (signUpErr) {
    return { error: new Error(signUpErr.message) };
  }
  if (!authData?.user) {
    return { error: new Error('Failed to create auth user') };
  }

  const newUserId = authData.user.id;

  // Insert profile row using the manager's authenticated supabase client
  const { error: insertErr } = await supabase.from('profiles').insert({
    id: newUserId,
    restaurant_id: profile.restaurant_id,
    role: 'worker',
    full_name: name,
    phone: cleanPhone,
    worker_role: workerRole || null,
  });

  if (insertErr) {
    return { error: new Error(`Failed to create worker profile: ${insertErr.message}`) };
  }

  return { error: null, workerId: newUserId };
};

// ============================================================================
// Worker creation
// ============================================================================
// Calls the create-worker Edge Function which atomically:
//   1. Creates the auth user (using service role, no session side effects)
//   2. Inserts the profile row in the same restaurant as the calling manager
// Falls back to client-side creation if the Edge Function is not deployed/unreachable.
export const createWorker = async ({ name, phone, password, workerRole }) => {
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    return { error: new Error('Not signed in') };
  }

  try {
    const { data, error } = await supabase.functions.invoke('create-worker', {
      body: { name, phone, password, workerRole },
    });

    if (!error) {
      return { error: null, workerId: data?.workerId };
    }

    // Check if error is due to Edge Function missing / network fetch failure
    const isFetchError =
      error.name === 'FunctionsFetchError' ||
      error.message?.includes('Failed to send a request to the Edge Function');

    if (isFetchError) {
      console.warn('Edge Function create-worker unreachable, falling back to client-side worker creation');
      return await createWorkerClientSide({ name, phone, password, workerRole });
    }

    // Surface specific error returned by the Edge Function
    let detail = error.message;
    try {
      const ctx = await error.context?.json();
      if (ctx?.error) detail = ctx.error;
    } catch { /* ignore */ }
    return { error: new Error(detail) };
  } catch (err) {
    console.warn('Edge Function invoke error, falling back to client-side worker creation:', err);
    return await createWorkerClientSide({ name, phone, password, workerRole });
  }
};

// ============================================================================
// Photo upload to Supabase Storage
// ============================================================================
export const uploadStepPhoto = async ({ workerId, sopId, stepId, file }) => {
  // Guardrails for public deployment
  const MAX_SIZE = 5 * 1024 * 1024; // 5MB
  const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic"];

  if (file.size > MAX_SIZE) {
    return {
      error: new Error("Photo must be under 5MB. Try a smaller image."),
      url: null,
    };
  }
  if (!ALLOWED_TYPES.includes(file.type)) {
    return {
      error: new Error("Only JPG, PNG, WebP, or HEIC images allowed."),
      url: null,
    };
  }

  const ext = file.name.split(".").pop() || "jpg";
  const path = `${workerId}/${sopId}/${stepId}/${Date.now()}.${ext}`;
  const { error: uploadError } = await supabase.storage
    .from("sop-photos")
    .upload(path, file, { upsert: true });
  if (uploadError) return { error: uploadError, url: null };

  // For private buckets, get a signed URL (1 day expiry, refreshed on each load)
  const { data: signed, error: signError } = await supabase.storage
    .from("sop-photos")
    .createSignedUrl(path, 60 * 60 * 24);
  if (signError) return { error: signError, url: null };
  return { error: null, url: signed.signedUrl, path };
};

// Generate a fresh signed URL for a stored path (URLs expire)
export const getSignedPhotoUrl = async (path) => {
  const { data, error } = await supabase.storage
    .from('sop-photos')
    .createSignedUrl(path, 60 * 60 * 24);
  return { url: data?.signedUrl, error };
};

export const generateTempPassword = (length = 8) => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(length);
    crypto.getRandomValues(arr);
    for (let i = 0; i < length; i += 1) out += chars[arr[i] % chars.length];
    return out;
  }
  for (let i = 0; i < length; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
};

export const resetWorkerPassword = async ({ workerId, newPassword }) => {
  const cleanPass = String(newPassword || '');
  if (!workerId) return { error: new Error('Missing staff member ID.') };
  if (cleanPass.length < 6) {
    return { error: new Error('Temporary password must be at least 6 characters.') };
  }
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData?.session?.access_token) {
    return { error: new Error('Not signed in.') };
  }
  try {
    const { data, error } = await supabase.functions.invoke('reset-worker-password', {
      body: { workerId, newPassword: cleanPass },
    });
    if (!error) return { error: null, data };
    let detail = error.message || 'Could not reset password.';
    try {
      const ctx = await error.context?.json();
      if (ctx?.error) detail = ctx.error;
    } catch { /* ignore */ }
    if (
      error.name === 'FunctionsFetchError' ||
      /Failed to send a request to the Edge Function|not found|404/i.test(detail)
    ) {
      return {
        error: new Error(
          'Deploy the reset-worker-password Edge Function to enable password resets on live Supabase.'
        ),
      };
    }
    return { error: new Error(detail) };
  } catch (err) {
    return { error: new Error(err?.message || 'Could not reset password.') };
  }
};

export const uid = () => Math.random().toString(36).slice(2, 11);
