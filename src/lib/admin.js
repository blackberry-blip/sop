import { supabase } from './supabase.js';

// ============================================================================
// SaaS Super-Admin API & India Pricing Definitions
// ============================================================================

export const SAAS_PLANS = [
  {
    id: 'starter',
    name: 'Starter',
    tagline: 'For single shops, cafes, or small teams moving off paper.',
    pricePerOutletInr: 999,
    yearlyDiscountPct: 20,
    maxOutletsDefault: 3,
    staffLimit: 'Up to 15 staff per outlet',
    features: [
      'Daily & one-time checklists',
      'Photo proof on any step',
      'QR code check-in & check-out',
      'Redo requests & manager approval',
      'Basic notice board & holiday list',
    ],
  },
  {
    id: 'growth',
    name: 'Growth',
    tagline: 'For busy restaurants, hotels, and growing retail chains.',
    pricePerOutletInr: 1799,
    yearlyDiscountPct: 20,
    maxOutletsDefault: 10,
    staffLimit: 'Unlimited staff per outlet',
    recommended: true,
    features: [
      'Everything in Starter',
      'All 16 step types (cash count, temp, stock, expiry, signatures)',
      'Instant phone push alerts & overdue reminders',
      'Exact check-in/out time alerts for managers',
      'Two-way staff issue inbox & read acknowledgements',
      'GPS check-in radius per branch',
    ],
  },
  {
    id: 'chain',
    name: 'Chain',
    tagline: 'For 5+ branches, franchises, hotel groups, and enterprises.',
    pricePerOutletInr: 1499,
    priceLabel: 'Custom',
    yearlyDiscountPct: 20,
    maxOutletsDefault: 50,
    staffLimit: 'Unlimited staff & branch managers',
    features: [
      'Everything in Growth',
      'Multi-city owner rollup across all outlets',
      'Custom SOP templates loaded for your brand',
      'Priority WhatsApp & onboarding setup call',
      'Volume pricing for 5, 10, or 25+ outlets',
    ],
  },
];

export const MODULAR_ADDONS_INR = [
  { name: 'Cash drawer denomination counter', price: 249, note: 'per outlet / mo' },
  { name: 'Fridge & cold-chain temp logs', price: 199, note: 'per outlet / mo' },
  { name: 'Inventory opening / closing diff', price: 299, note: 'per outlet / mo' },
  { name: 'Instant push & overdue reminders', price: 249, note: 'per outlet / mo' },
  { name: 'Custom SOP setup & staff training', price: 2499, note: 'one-time per brand' },
];

export function formatInr(amount) {
  const n = Math.round(Number(amount) || 0);
  return `₹${n.toLocaleString('en-IN')}`;
}

export function getDaysRemaining(isoDate) {
  if (!isoDate) return null;
  const end = new Date(isoDate).getTime();
  if (!Number.isFinite(end)) return null;
  return Math.ceil((end - Date.now()) / (24 * 60 * 60 * 1000));
}

export function formatShortDate(isoDate) {
  if (!isoDate) return 'No expiry';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return 'No expiry';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function getOrgStatusMeta(org) {
  const status = org?.account_status || 'active';
  const daysLeft = getDaysRemaining(org?.subscription_ends_at);
  if (status === 'pending') return { key: 'pending', label: 'Pending approval', tone: 'warn' };
  if (status === 'suspended') return { key: 'suspended', label: 'Suspended', tone: 'danger' };
  if (status === 'expired' || (daysLeft !== null && daysLeft < 0 && status !== 'active')) {
    return { key: 'expired', label: 'Expired', tone: 'danger' };
  }
  if (status === 'trial') return { key: 'trial', label: 'Trial', tone: 'info' };
  if (daysLeft !== null && daysLeft <= 7) {
    return { key: 'expiring', label: `Active · ${daysLeft}d left`, tone: 'warn' };
  }
  return { key: 'active', label: 'Active', tone: 'good' };
}

export function estimateOrgMonthlyInr(org) {
  if (!org) return 0;
  if (org.account_status !== 'active' && org.account_status !== 'trial') return 0;
  const outlets = Math.max(1, Number(org.outlet_count) || 1);
  const unit = Number(org.plan_price_inr) || 0;
  const cycleMultiplier =
    org.billing_cycle === 'yearly' ? 0.8 : org.billing_cycle === 'quarterly' ? 0.9 : 1;
  return Math.round(outlets * unit * cycleMultiplier);
}

async function invokeAdmin(payload) {
  let accessToken = null;
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    accessToken = sessionData?.session?.access_token || null;
    if (!accessToken) {
      const { data: refreshed } = await supabase.auth.refreshSession();
      accessToken = refreshed?.session?.access_token || null;
    }
  } catch {
    // mock mode handles session directly
  }

  const options = {
    body: payload,
    ...(accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : {}),
  };

  const { data, error } = await supabase.functions.invoke('platform-admin', options);
  if (error) {
    let message = error.message || 'Admin request failed.';
    try {
      if (error.context && typeof error.context.json === 'function') {
        const errBody = await error.context.json();
        if (errBody?.error) message = errBody.error;
      }
    } catch {
      // ignore parse errors
    }
    if (/Failed to send a request|404|not found/i.test(message)) {
      message =
        'Admin backend function (platform-admin) is not deployed yet. Run the SaaS migration and deploy platform-admin to manage live clients.';
    }
    return { data: null, error: new Error(message) };
  }
  if (data?.error) {
    return { data: null, error: new Error(data.error) };
  }
  return { data, error: null };
}

export async function checkSuperAdmin() {
  return invokeAdmin({ action: 'me' });
}

export async function listAllOrganizations() {
  return invokeAdmin({ action: 'list_organizations' });
}

export async function getOrganizationDetail(organizationId) {
  return invokeAdmin({ action: 'get_organization_detail', organizationId });
}

export async function updateOrganization(organizationId, patch) {
  return invokeAdmin({ action: 'update_organization', organizationId, ...patch });
}

export async function deleteOrganization(organizationId) {
  return invokeAdmin({ action: 'delete_organization', organizationId });
}

export function addDaysToIso(baseIso, days) {
  const baseMs = baseIso ? new Date(baseIso).getTime() : Date.now();
  const start = Number.isFinite(baseMs) && baseMs > Date.now() ? baseMs : Date.now();
  return new Date(start + days * 24 * 60 * 60 * 1000).toISOString();
}
