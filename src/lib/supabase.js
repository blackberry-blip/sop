import { createClient } from '@supabase/supabase-js';
import { createMockSupabase } from './supabaseMock.js';

const url =
  import.meta.env.VITE_SUPABASE_URL ||
  import.meta.env.NEXT_PUBLIC_SUPABASE_URL ||
  import.meta.env.SUPABASE_URL;

const anonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  import.meta.env.SUPABASE_ANON_KEY;

export const isMockSupabase = !url || !anonKey;

if (isMockSupabase) {
  console.warn(
    '[Churmuri Task] Supabase env vars not configured — running with local in-memory mock data. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to connect to Supabase.'
  );
}

export const supabase = isMockSupabase
  ? createMockSupabase()
  : createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false
      }
    });

// Convert a phone number into the fake email we use for Supabase Auth.
// See ARCHITECTURE.md for the rationale.
export const phoneToEmail = (phone) => `${phone.replace(/\D/g, '')}@sopfast.app`;
