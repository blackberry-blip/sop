import { supabase, isMockSupabase } from './supabase.js';

const STORAGE_KEY = 'churmuri_site_settings_v1';
export const SITE_SETTINGS_UPDATED_EVENT = 'churmuri-site-settings-updated';

export const DEFAULT_SITE_SETTINGS = {
  brandName: 'Churmuri Task',
  tagline: 'Daily checklists, photo proof, cash counts, and QR attendance for multi-branch teams.',
  address: '100 Feet Road, Indiranagar, Bengaluru, Karnataka 560038, India',
  email: 'support@churmuritask.app',
  phone: '+91 98765 43210',
  whatsapp: '919876543210',
  hours: 'Mon – Sat · 9:00 AM – 7:00 PM IST',
};

function sanitizeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    brandName: String(src.brandName ?? DEFAULT_SITE_SETTINGS.brandName).trim() || DEFAULT_SITE_SETTINGS.brandName,
    tagline: String(src.tagline ?? DEFAULT_SITE_SETTINGS.tagline).trim() || DEFAULT_SITE_SETTINGS.tagline,
    address: String(src.address ?? DEFAULT_SITE_SETTINGS.address).trim(),
    email: String(src.email ?? DEFAULT_SITE_SETTINGS.email).trim(),
    phone: String(src.phone ?? DEFAULT_SITE_SETTINGS.phone).trim(),
    whatsapp: String(src.whatsapp ?? DEFAULT_SITE_SETTINGS.whatsapp).replace(/\D/g, ''),
    hours: String(src.hours ?? DEFAULT_SITE_SETTINGS.hours).trim(),
  };
}

export function readLocalSiteSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SITE_SETTINGS };
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SITE_SETTINGS };
  }
}

export function writeLocalSiteSettings(settings) {
  const clean = sanitizeSettings(settings);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SITE_SETTINGS_UPDATED_EVENT, { detail: clean }));
  }
  return clean;
}

export async function loadSiteSettings() {
  const local = readLocalSiteSettings();
  if (isMockSupabase) return local;
  try {
    const { data, error } = await supabase
      .from('platform_settings')
      .select('value')
      .eq('key', 'public_contact')
      .maybeSingle();
    if (!error && data?.value) {
      const merged = writeLocalSiteSettings({ ...local, ...data.value });
      return merged;
    }
  } catch {
    // Graceful fallback when platform_settings table does not exist yet
  }
  return local;
}

export async function saveSiteSettings(nextSettings) {
  const clean = writeLocalSiteSettings(nextSettings);
  if (isMockSupabase) {
    return { data: clean, error: null, localOnly: true };
  }
  try {
    const { error } = await supabase.from('platform_settings').upsert(
      {
        key: 'public_contact',
        value: clean,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );
    if (error) {
      const msg = String(error.message || '');
      if (
        error.code === 'PGRST205' ||
        error.code === '42P01' ||
        /schema cache|relation .*platform_settings.* does not exist/i.test(msg)
      ) {
        return { data: clean, error: null, localOnly: true };
      }
      return { data: clean, error };
    }
    return { data: clean, error: null, localOnly: false };
  } catch {
    return { data: clean, error: null, localOnly: true };
  }
}

export function formatWhatsAppLink(whatsappDigits, text = '') {
  const digits = String(whatsappDigits || '').replace(/\D/g, '');
  if (!digits) return '';
  const query = text ? `?text=${encodeURIComponent(text)}` : '';
  return `https://wa.me/${digits}${query}`;
}
