import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  CalendarClock,
  Check,
  Clock,
  Globe,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { isMockSupabase } from '../lib/supabase.js';
import { applyThemeColor } from '../lib/themeColor.js';
import {
  DEFAULT_SITE_SETTINGS,
  loadSiteSettings,
  saveSiteSettings,
} from '../lib/siteSettings.js';
import {
  MODULAR_ADDONS_INR,
  SAAS_PLANS,
  addDaysToIso,
  checkSuperAdmin,
  deleteOrganization,
  estimateOrgMonthlyInr,
  formatInr,
  formatShortDate,
  getDaysRemaining,
  getOrgStatusMeta,
  getOrganizationDetail,
  listAllOrganizations,
  updateOrganization,
} from '../lib/admin.js';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'all', label: 'Organizations', icon: Building2 },
  { id: 'pending', label: 'Pending approvals', icon: Clock },
  { id: 'expiring', label: 'Expiring soon', icon: CalendarClock },
  { id: 'pricing', label: 'Pricing guide', icon: IndianRupee },
  { id: 'site', label: 'Site & contact', icon: Globe },
];

const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'trial', label: 'Trial' },
  { id: 'active', label: 'Active' },
  { id: 'expiring', label: 'Expiring soon' },
  { id: 'suspended', label: 'Suspended' },
];

function toDateInputValue(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function dateInputToEndIso(dateStr) {
  if (!dateStr) return null;
  const parsed = new Date(`${dateStr}T23:59:59.000Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function AdminSignInCard({ onSignedIn }) {
  const { signIn } = useAuth();
  const [phone, setPhone] = useState(isMockSupabase ? '9000000001' : '');
  const [password, setPassword] = useState(isMockSupabase ? 'password' : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    const { error: err } = await signIn(phone.trim(), password);
    setBusy(false);
    if (err) {
      setError(err.message || 'Sign in failed.');
      return;
    }
    if (onSignedIn) onSignedIn();
  };

  return (
    <div className="adm-auth-shell">
      <div className="adm-auth-card">
        <div className="adm-auth-brand">
          <Link to="/" className="adm-brand-link">Churmuri Task</Link>
          <span className="adm-brand-sub">Platform console</span>
        </div>
        <h1 className="adm-auth-title">Supervisor sign in</h1>
        <p className="adm-auth-desc">
          Manage client organizations, approve new signups, set plans, and control subscription durations.
        </p>

        <form onSubmit={handleSubmit} className="adm-auth-form">
          <div className="adm-field">
            <label className="adm-label" htmlFor="adm-login-phone">Admin phone number</label>
            <input
              id="adm-login-phone"
              className="adm-input adm-num"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone number"
              autoComplete="tel"
              required
            />
          </div>

          <div className="adm-field">
            <label className="adm-label" htmlFor="adm-login-pass">Password</label>
            <input
              id="adm-login-pass"
              className="adm-input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              autoComplete="current-password"
              required
            />
          </div>

          {error && (
            <div className="adm-error" role="alert">{error}</div>
          )}

          <button type="submit" className="adm-btn adm-btn-primary adm-btn-full" disabled={busy}>
            {busy ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        {isMockSupabase && (
          <div className="adm-demo-hint">
            <div className="adm-demo-hint-title">Local preview credentials</div>
            <div className="adm-demo-hint-line">
              Phone: <strong className="adm-num">9000000001</strong> · Password: <strong>password</strong>
            </div>
          </div>
        )}

        <div className="adm-auth-footer">
          <Link to="/" className="adm-quiet-link">Back to website</Link>
          <Link to="/login" className="adm-quiet-link">Client sign in</Link>
        </div>
      </div>
    </div>
  );
}

function OrgManageDrawer({
  org,
  onClose,
  onSaved,
  onDeleted,
}) {
  const [status, setStatus] = useState(org.account_status || 'active');
  const [planTier, setPlanTier] = useState(org.plan_tier || 'growth');
  const [billingCycle, setBillingCycle] = useState(org.billing_cycle || 'monthly');
  const [planPriceInr, setPlanPriceInr] = useState(String(org.plan_price_inr ?? 1799));
  const [maxOutlets, setMaxOutlets] = useState(String(org.max_outlets ?? 5));
  const [expiryDate, setExpiryDate] = useState(toDateInputValue(org.subscription_ends_at));
  const [notes, setNotes] = useState(org.admin_notes || '');

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [error, setError] = useState('');

  const [drawerTab, setDrawerTab] = useState('subscription');
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setStatus(org.account_status || 'active');
    setPlanTier(org.plan_tier || 'growth');
    setBillingCycle(org.billing_cycle || 'monthly');
    setPlanPriceInr(String(org.plan_price_inr ?? 1799));
    setMaxOutlets(String(org.max_outlets ?? 5));
    setExpiryDate(toDateInputValue(org.subscription_ends_at));
    setNotes(org.admin_notes || '');
    setSaveMessage('');
    setError('');
    setDeleteConfirmText('');
    setDrawerTab('subscription');
  }, [org]);

  useEffect(() => {
    let active = true;
    setDetailLoading(true);
    setDetailError('');
    getOrganizationDetail(org.id).then(({ data, error: err }) => {
      if (!active) return;
      setDetailLoading(false);
      if (err) {
        setDetailError(err.message || 'Could not load organization details.');
      } else {
        setDetail(data);
      }
    });
    return () => {
      active = false;
    };
  }, [org.id]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const applyPlanPreset = (tierId) => {
    setPlanTier(tierId);
    const plan = SAAS_PLANS.find((p) => p.id === tierId);
    if (plan) {
      setPlanPriceInr(String(plan.pricePerOutletInr));
      setMaxOutlets(String(plan.maxOutletsDefault));
    }
  };

  const applyQuickExtend = (days) => {
    const currentIso = dateInputToEndIso(expiryDate);
    const nextIso = addDaysToIso(currentIso, days);
    setExpiryDate(toDateInputValue(nextIso));
    setSaveMessage('');
  };

  const persistPatch = async (overridePatch = {}, successLabel = 'Saved changes') => {
    setSaving(true);
    setError('');
    setSaveMessage('');

    const parsedPrice = Math.max(0, Number(planPriceInr) || 0);
    const parsedMax = Math.max(1, Math.round(Number(maxOutlets) || 1));

    const payload = {
      account_status: status,
      plan_tier: planTier,
      billing_cycle: billingCycle,
      plan_price_inr: parsedPrice,
      max_outlets: parsedMax,
      subscription_ends_at: dateInputToEndIso(expiryDate),
      admin_notes: notes.trim(),
      ...overridePatch,
    };

    const { data, error: err } = await updateOrganization(org.id, payload);
    setSaving(false);

    if (err) {
      setError(err.message || 'Could not update organization.');
      return;
    }

    if (data?.organization) {
      setStatus(data.organization.account_status || payload.account_status);
      setExpiryDate(toDateInputValue(data.organization.subscription_ends_at));
    }
    setSaveMessage(successLabel);
    if (onSaved) onSaved();
  };

  const handleDelete = async () => {
    if (deleteConfirmText.trim() !== org.name.trim()) return;
    setDeleting(true);
    setError('');
    const { error: err } = await deleteOrganization(org.id);
    setDeleting(false);
    if (err) {
      setError(err.message || 'Could not delete organization.');
      return;
    }
    if (onDeleted) onDeleted(org.id);
  };

  const statusMeta = getOrgStatusMeta({ ...org, account_status: status, subscription_ends_at: dateInputToEndIso(expiryDate) });
  const daysLeft = getDaysRemaining(dateInputToEndIso(expiryDate));
  const projectedMrr = estimateOrgMonthlyInr({
    account_status: status,
    outlet_count: org.outlet_count,
    plan_price_inr: Number(planPriceInr) || 0,
    billing_cycle: billingCycle,
  });

  const outletsList = detail?.outlets || [];
  const membersList = detail?.members || [];
  const sopsList = detail?.sops || [];

  return (
    <div className="adm-drawer-backdrop" onClick={onClose} role="presentation">
      <aside
        className="adm-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`Manage ${org.name}`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="adm-drawer-head">
          <div className="adm-drawer-head-main">
            <div className="adm-drawer-eyebrow">
              <span>{org.industry || 'General'}</span>
              <span>·</span>
              <span className={`adm-status-text is-${statusMeta.tone}`}>{statusMeta.label}</span>
            </div>
            <h2 className="adm-drawer-title">{org.name}</h2>
            <p className="adm-drawer-sub">
              Owner: {org.owner_name || 'Unassigned'}
              {org.owner_phone ? ` · ${org.owner_phone}` : ''}
              {org.country ? ` · ${org.country}` : ''}
            </p>
          </div>
          <button
            type="button"
            className="adm-icon-btn"
            onClick={onClose}
            aria-label="Close panel"
          >
            <X size={18} />
          </button>
        </header>

        <div className="adm-drawer-stats">
          <div className="adm-drawer-stat">
            <span className="adm-drawer-stat-label">Outlets</span>
            <span className="adm-drawer-stat-val adm-num">{org.outlet_count ?? 1} / {maxOutlets || 1}</span>
          </div>
          <div className="adm-drawer-stat">
            <span className="adm-drawer-stat-label">Staff</span>
            <span className="adm-drawer-stat-val adm-num">{org.staff_count ?? 0}</span>
          </div>
          <div className="adm-drawer-stat">
            <span className="adm-drawer-stat-label">Checklists</span>
            <span className="adm-drawer-stat-val adm-num">{org.sop_count ?? 0}</span>
          </div>
          <div className="adm-drawer-stat">
            <span className="adm-drawer-stat-label">Est. MRR</span>
            <span className="adm-drawer-stat-val adm-num">{formatInr(projectedMrr)}</span>
          </div>
        </div>

        <nav className="adm-drawer-tabs" aria-label="Organization sections">
          {[
            { id: 'subscription', label: 'Plan & access' },
            { id: 'outlets', label: `Outlets (${outletsList.length || org.outlet_count || 0})` },
            { id: 'members', label: `Team (${membersList.length || org.staff_count || 0})` },
            { id: 'sops', label: `SOPs (${sopsList.length || org.sop_count || 0})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              className={`adm-drawer-tab ${drawerTab === t.id ? 'is-active' : ''}`}
              onClick={() => setDrawerTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <div className="adm-drawer-body">
          {drawerTab === 'subscription' && (
            <div className="adm-drawer-stack">
              {/* Quick approval / status actions */}
              <div className="adm-panel-block">
                <div className="adm-block-title">Client access</div>
                <div className="adm-quick-row">
                  <button
                    type="button"
                    className="adm-btn adm-btn-primary"
                    disabled={saving}
                    onClick={() => {
                      const nextEnd =
                        expiryDate && getDaysRemaining(dateInputToEndIso(expiryDate)) > 0
                          ? dateInputToEndIso(expiryDate)
                          : addDaysToIso(null, 30);
                      persistPatch(
                        { account_status: 'active', subscription_ends_at: nextEnd },
                        'Approved and activated client'
                      );
                    }}
                  >
                    <Check size={15} />
                    <span>Approve &amp; activate</span>
                  </button>

                  <button
                    type="button"
                    className="adm-btn adm-btn-secondary"
                    disabled={saving}
                    onClick={() => {
                      const trialEnd = addDaysToIso(null, 14);
                      persistPatch(
                        { account_status: 'trial', subscription_ends_at: trialEnd },
                        'Started 14-day free trial'
                      );
                    }}
                  >
                    14-day trial
                  </button>

                  {status === 'suspended' ? (
                    <button
                      type="button"
                      className="adm-btn adm-btn-secondary"
                      disabled={saving}
                      onClick={() => persistPatch({ account_status: 'active' }, 'Reactivated client')}
                    >
                      Reactivate
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="adm-btn adm-btn-danger-ghost"
                      disabled={saving}
                      onClick={() => persistPatch({ account_status: 'suspended' }, 'Client suspended')}
                    >
                      Suspend
                    </button>
                  )}
                </div>

                <div className="adm-field" style={{ marginTop: 14 }}>
                  <label className="adm-label" htmlFor="adm-status-select">Status override</label>
                  <select
                    id="adm-status-select"
                    className="adm-input"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    <option value="pending">Pending approval</option>
                    <option value="trial">Trial</option>
                    <option value="active">Active</option>
                    <option value="expired">Expired</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
              </div>

              {/* Subscription Duration */}
              <div className="adm-panel-block">
                <div className="adm-block-head-row">
                  <div className="adm-block-title">Subscription duration</div>
                  <span className="adm-block-meta adm-num">
                    {daysLeft === null
                      ? 'No expiry set'
                      : daysLeft < 0
                      ? `Expired ${Math.abs(daysLeft)}d ago`
                      : `${daysLeft}d remaining`}
                  </span>
                </div>

                <div className="adm-extend-row">
                  {[7, 14, 30, 90, 365].map((days) => (
                    <button
                      key={days}
                      type="button"
                      className="adm-extend-btn adm-num"
                      onClick={() => applyQuickExtend(days)}
                    >
                      +{days}d
                    </button>
                  ))}
                </div>

                <div className="adm-field" style={{ marginTop: 12 }}>
                  <label className="adm-label" htmlFor="adm-expiry-date">Access valid until</label>
                  <input
                    id="adm-expiry-date"
                    type="date"
                    className="adm-input adm-num"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                  />
                </div>
              </div>

              {/* Plan & Billing */}
              <div className="adm-panel-block">
                <div className="adm-block-title">Plan &amp; pricing</div>
                <div className="adm-grid-2">
                  <div className="adm-field">
                    <label className="adm-label" htmlFor="adm-plan-select">Plan tier</label>
                    <select
                      id="adm-plan-select"
                      className="adm-input"
                      value={planTier}
                      onChange={(e) => applyPlanPreset(e.target.value)}
                    >
                      <option value="starter">Starter (₹999/outlet)</option>
                      <option value="growth">Growth (₹1,799/outlet)</option>
                      <option value="chain">Chain (₹1,499/outlet)</option>
                      <option value="custom">Custom</option>
                    </select>
                  </div>

                  <div className="adm-field">
                    <label className="adm-label" htmlFor="adm-cycle-select">Billing cycle</label>
                    <select
                      id="adm-cycle-select"
                      className="adm-input"
                      value={billingCycle}
                      onChange={(e) => setBillingCycle(e.target.value)}
                    >
                      <option value="monthly">Monthly</option>
                      <option value="quarterly">Quarterly (10% off)</option>
                      <option value="yearly">Yearly (20% off)</option>
                    </select>
                  </div>

                  <div className="adm-field">
                    <label className="adm-label" htmlFor="adm-price-input">Price per outlet (₹/mo)</label>
                    <input
                      id="adm-price-input"
                      type="number"
                      min="0"
                      step="1"
                      className="adm-input adm-num"
                      value={planPriceInr}
                      onChange={(e) => setPlanPriceInr(e.target.value)}
                    />
                  </div>

                  <div className="adm-field">
                    <label className="adm-label" htmlFor="adm-max-outlets">Max outlets allowed</label>
                    <input
                      id="adm-max-outlets"
                      type="number"
                      min="1"
                      step="1"
                      className="adm-input adm-num"
                      value={maxOutlets}
                      onChange={(e) => setMaxOutlets(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {/* Admin Notes */}
              <div className="adm-panel-block">
                <label className="adm-label" htmlFor="adm-notes">Internal notes</label>
                <textarea
                  id="adm-notes"
                  className="adm-input adm-textarea"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Billing contact, GSTIN, renewal notes, onboarding call notes..."
                />
              </div>

              {error && <div className="adm-error" role="alert">{error}</div>}
              {saveMessage && <div className="adm-success" role="status">{saveMessage}</div>}

              <div className="adm-save-bar">
                <button
                  type="button"
                  className="adm-btn adm-btn-primary"
                  disabled={saving}
                  onClick={() => persistPatch({}, 'Organization settings saved')}
                >
                  {saving ? 'Saving...' : 'Save changes'}
                </button>
              </div>

              {/* Danger Zone */}
              <div className="adm-panel-block adm-danger-block">
                <div className="adm-block-title">Delete organization</div>
                <p className="adm-danger-desc">
                  Removes this organization, its outlets, staff profiles, and checklists permanently. Type <strong>{org.name}</strong> to confirm.
                </p>
                <div className="adm-danger-controls">
                  <input
                    className="adm-input"
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder={`Type "${org.name}"`}
                  />
                  <button
                    type="button"
                    className="adm-btn adm-btn-danger"
                    disabled={deleting || deleteConfirmText.trim() !== org.name.trim()}
                    onClick={handleDelete}
                  >
                    <Trash2 size={15} />
                    <span>{deleting ? 'Deleting...' : 'Delete'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {drawerTab !== 'subscription' && (
            <div className="adm-drawer-stack">
              {detailLoading && <p className="adm-muted-note">Loading records...</p>}
              {detailError && <div className="adm-error" role="alert">{detailError}</div>}

              {!detailLoading && !detailError && drawerTab === 'outlets' && (
                outletsList.length === 0 ? (
                  <p className="adm-muted-note">No separate outlet records returned yet.</p>
                ) : (
                  <div className="adm-detail-list">
                    {outletsList.map((o) => (
                      <div key={o.id} className="adm-detail-row">
                        <div className="adm-detail-main">
                          <div className="adm-detail-title">{o.name}</div>
                          <div className="adm-detail-sub">{o.address || 'Address not added'}</div>
                        </div>
                        <div className="adm-detail-meta adm-num">
                          {o.radius_meters ? `${o.radius_meters}m GPS` : 'Standard'}
                        </div>
                      </div>
                    ))}
                  </div>
                )
              )}

              {!detailLoading && !detailError && drawerTab === 'members' && (
                membersList.length === 0 ? (
                  <p className="adm-muted-note">No team members found for this organization.</p>
                ) : (
                  <div className="adm-detail-list">
                    {membersList.map((m) => (
                      <div key={m.id} className="adm-detail-row">
                        <div className="adm-detail-main">
                          <div className="adm-detail-title">{m.full_name || 'Unnamed'}</div>
                          <div className="adm-detail-sub adm-num">
                            {m.phone || 'No phone'}
                            {m.department ? ` · ${m.department}` : ''}
                          </div>
                        </div>
                        <div className="adm-detail-meta adm-capitalize">{m.role}</div>
                      </div>
                    ))}
                  </div>
                )
              )}

              {!detailLoading && !detailError && drawerTab === 'sops' && (
                sopsList.length === 0 ? (
                  <p className="adm-muted-note">No checklists created yet.</p>
                ) : (
                  <div className="adm-detail-list">
                    {sopsList.map((s) => (
                      <div key={s.id} className="adm-detail-row">
                        <div className="adm-detail-main">
                          <div className="adm-detail-title">{s.title}</div>
                          <div className="adm-detail-sub">
                            {s.department || 'General'} · {s.schedule_type || 'daily'}
                            {s.due_time ? ` · Due ${s.due_time}` : ''}
                          </div>
                        </div>
                        <div className="adm-detail-meta adm-num">
                          {Array.isArray(s.steps) ? `${s.steps.length} steps` : s.archived ? 'Archived' : 'Active'}
                        </div>
                      </div>
                    ))}
                  </div>
                )
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

function PricingGuideView() {
  const [simOutlets, setSimOutlets] = useState(15);
  const [simAvgPrice, setSimAvgPrice] = useState(1499);
  const [simYearlyMix, setSimYearlyMix] = useState(30);

  const estimatedMrr = useMemo(() => {
    const monthlyShare = (100 - simYearlyMix) / 100;
    const yearlyShare = simYearlyMix / 100;
    return Math.round(
      simOutlets * simAvgPrice * (monthlyShare + yearlyShare * 0.8)
    );
  }, [simOutlets, simAvgPrice, simYearlyMix]);

  const estimatedArr = estimatedMrr * 12;

  return (
    <div className="adm-pricing-view">
      <div className="adm-section-head">
        <h2 className="adm-page-title">India pricing guide</h2>
        <p className="adm-page-sub">
          Recommended ₹ per-outlet pricing positioned cleanly below full POS suites while capturing high-value multi-outlet chains. All prices exclude 18% GST.
        </p>
      </div>

      <div className="adm-pricing-grid">
        {SAAS_PLANS.map((plan) => (
          <div
            key={plan.id}
            className={`adm-pricing-card ${plan.recommended ? 'is-recommended' : ''}`}
          >
            <div className="adm-pricing-name">
              {plan.name}
              {plan.recommended && <span className="adm-rec-tag">Recommended</span>}
            </div>
            <div className="adm-pricing-amount adm-num">
              {plan.priceLabel === 'Custom'
                ? 'Custom'
                : formatInr(plan.pricePerOutletInr)}
            </div>
            <div className="adm-pricing-unit">
              {plan.priceLabel === 'Custom'
                ? `Suggested ${formatInr(plan.pricePerOutletInr)}/outlet/mo for 5+ outlets`
                : 'per outlet / month (+ 18% GST)'}
            </div>
            <p className="adm-pricing-desc">{plan.tagline}</p>
            <ul className="adm-pricing-list">
              {plan.features.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="adm-sim-grid">
        <div className="adm-card">
          <div className="adm-card-title">Revenue simulator</div>
          <p className="adm-card-sub">
            Model expected monthly and annual recurring revenue across paying outlets in India.
          </p>

          <div className="adm-sim-controls">
            <label className="adm-sim-slider-row">
              <div className="adm-sim-label-row">
                <span>Paying outlets</span>
                <strong className="adm-num">{simOutlets} outlets</strong>
              </div>
              <input
                type="range"
                min="1"
                max="200"
                value={simOutlets}
                onChange={(e) => setSimOutlets(Number(e.target.value))}
              />
            </label>

            <label className="adm-sim-slider-row">
              <div className="adm-sim-label-row">
                <span>Average price per outlet</span>
                <strong className="adm-num">{formatInr(simAvgPrice)} / mo</strong>
              </div>
              <input
                type="range"
                min="799"
                max="2999"
                step="50"
                value={simAvgPrice}
                onChange={(e) => setSimAvgPrice(Number(e.target.value))}
              />
            </label>

            <label className="adm-sim-slider-row">
              <div className="adm-sim-label-row">
                <span>Share on yearly plan (20% off)</span>
                <strong className="adm-num">{simYearlyMix}%</strong>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={simYearlyMix}
                onChange={(e) => setSimYearlyMix(Number(e.target.value))}
              />
            </label>
          </div>

          <div className="adm-sim-outputs">
            <div className="adm-sim-output">
              <span>Est. MRR (excl. GST)</span>
              <strong className="adm-num">{formatInr(estimatedMrr)}</strong>
            </div>
            <div className="adm-sim-output">
              <span>Est. ARR (excl. GST)</span>
              <strong className="adm-num">{formatInr(estimatedArr)}</strong>
            </div>
          </div>
        </div>

        <div className="adm-card">
          <div className="adm-card-title">Modular add-ons</div>
          <p className="adm-card-sub">
            Offer these separately for Starter customers who only need specific workflows.
          </p>
          <div className="adm-addon-table">
            {MODULAR_ADDONS_INR.map((a) => (
              <div key={a.name} className="adm-addon-row">
                <div className="adm-addon-name">{a.name}</div>
                <div className="adm-addon-price adm-num">
                  {formatInr(a.price)} <span>{a.note}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function SiteSettingsView({ onSaved }) {
  const [form, setForm] = useState(DEFAULT_SITE_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    loadSiteSettings().then((settings) => {
      if (!active) return;
      setForm(settings);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const update = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    const { data, error: saveErr, localOnly } = await saveSiteSettings(form);
    setSaving(false);
    if (saveErr) {
      setError(saveErr.message || 'Could not save site contact settings.');
      return;
    }
    setForm(data);
    onSaved(
      localOnly
        ? 'Footer contact details saved (preview/local mode)'
        : 'Footer contact details updated live'
    );
  };

  if (loading) {
    return <div className="adm-loading-text">Loading website settings...</div>;
  }

  return (
    <div>
      <div className="adm-section-head">
        <h1 className="adm-page-title">Site &amp; contact details</h1>
        <p className="adm-page-sub">
          Update the address, email, phone, and WhatsApp details shown in the public website footer.
        </p>
      </div>

      <form className="adm-pricing-bottom" onSubmit={handleSave}>
        <div className="adm-card">
          <div className="adm-card-title">Footer contact information</div>
          <p className="adm-card-sub">
            Changes appear immediately on the marketing website footer.
          </p>

          <div className="adm-field">
            <label className="adm-label" htmlFor="site-brand-name">Brand name</label>
            <input
              id="site-brand-name"
              className="adm-input"
              value={form.brandName}
              onChange={(e) => update('brandName', e.target.value)}
              placeholder="Churmuri Task"
              maxLength={80}
            />
          </div>

          <div className="adm-field">
            <label className="adm-label" htmlFor="site-tagline">Short tagline</label>
            <textarea
              id="site-tagline"
              className="adm-input"
              rows={2}
              value={form.tagline}
              onChange={(e) => update('tagline', e.target.value)}
              placeholder="Daily checklists, photo proof, and attendance for multi-branch teams."
              maxLength={220}
            />
          </div>

          <div className="adm-field">
            <label className="adm-label" htmlFor="site-address">Office address</label>
            <textarea
              id="site-address"
              className="adm-input"
              rows={2}
              value={form.address}
              onChange={(e) => update('address', e.target.value)}
              placeholder="Street, Area, City, State, PIN Code"
              maxLength={280}
            />
          </div>

          <div className="adm-row-2">
            <div className="adm-field">
              <label className="adm-label" htmlFor="site-email">Support email</label>
              <input
                id="site-email"
                type="email"
                className="adm-input"
                value={form.email}
                onChange={(e) => update('email', e.target.value)}
                placeholder="support@churmuritask.app"
              />
            </div>
            <div className="adm-field">
              <label className="adm-label" htmlFor="site-phone">Contact phone</label>
              <input
                id="site-phone"
                className="adm-input adm-num"
                value={form.phone}
                onChange={(e) => update('phone', e.target.value)}
                placeholder="+91 98765 43210"
              />
            </div>
          </div>

          <div className="adm-row-2">
            <div className="adm-field">
              <label className="adm-label" htmlFor="site-whatsapp">WhatsApp number (digits with country code)</label>
              <input
                id="site-whatsapp"
                className="adm-input adm-num"
                value={form.whatsapp}
                onChange={(e) => update('whatsapp', e.target.value.replace(/\D/g, ''))}
                placeholder="919876543210"
              />
            </div>
            <div className="adm-field">
              <label className="adm-label" htmlFor="site-hours">Support hours</label>
              <input
                id="site-hours"
                className="adm-input"
                value={form.hours}
                onChange={(e) => update('hours', e.target.value)}
                placeholder="Mon – Sat · 9:00 AM – 7:00 PM IST"
              />
            </div>
          </div>

          {error && <div className="adm-error" role="alert">{error}</div>}

          <div className="adm-site-actions">
            <button type="submit" className="adm-btn adm-btn-primary" disabled={saving}>
              <Check size={15} />
              <span>{saving ? 'Saving...' : 'Save footer details'}</span>
            </button>
          </div>
        </div>

        <div className="adm-card">
          <div className="adm-card-title">Live footer preview</div>
          <p className="adm-card-sub">
            How visitors see your contact block at the bottom of the website.
          </p>
          <div className="adm-footer-preview">
            <div className="adm-footer-preview-brand">{form.brandName || 'Churmuri Task'}</div>
            <p className="adm-footer-preview-tag">{form.tagline}</p>
            <div className="adm-footer-preview-list">
              {form.address && <div><strong>Address:</strong> {form.address}</div>}
              {form.email && <div><strong>Email:</strong> {form.email}</div>}
              {form.phone && <div><strong>Phone:</strong> {form.phone}</div>}
              {form.whatsapp && <div><strong>WhatsApp:</strong> +{form.whatsapp}</div>}
              {form.hours && <div><strong>Hours:</strong> {form.hours}</div>}
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}

export default function AdminDashboard() {
  const { session, loading: authLoading, signOut } = useAuth();

  const [checking, setChecking] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [adminUser, setAdminUser] = useState(null);
  const [gateError, setGateError] = useState('');

  const [orgs, setOrgs] = useState([]);
  const [orgsLoading, setOrgsLoading] = useState(false);
  const [orgsError, setOrgsError] = useState('');

  const [activeSection, setActiveSection] = useState('overview');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedOrgId, setSelectedOrgId] = useState(null);
  const [toast, setToast] = useState('');

  useEffect(() => {
    applyThemeColor('#f7f6f2');
    document.documentElement.classList.add('mkt-html-active');
    return () => {
      document.documentElement.classList.remove('mkt-html-active');
    };
  }, []);

  const flash = useCallback((msg) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3200);
  }, []);

  const loadOrgs = useCallback(async () => {
    setOrgsLoading(true);
    setOrgsError('');
    const { data, error } = await listAllOrganizations();
    setOrgsLoading(false);
    if (error) {
      setOrgsError(error.message || 'Could not load organizations.');
      return;
    }
    setOrgs(Array.isArray(data?.organizations) ? data.organizations : []);
  }, []);

  const verifyAccess = useCallback(async () => {
    if (!session?.user) {
      setIsSuperAdmin(false);
      setAdminUser(null);
      setGateError('');
      return;
    }
    setChecking(true);
    setGateError('');
    const { data, error } = await checkSuperAdmin();
    setChecking(false);
    if (error || !data?.isSuperAdmin) {
      setIsSuperAdmin(false);
      setAdminUser(null);
      setGateError(error?.message || 'This account does not have supervisor access.');
      return;
    }
    setIsSuperAdmin(true);
    setAdminUser(data.admin || null);
    loadOrgs();
  }, [session?.user, loadOrgs]);

  useEffect(() => {
    if (!authLoading) {
      verifyAccess();
    }
  }, [authLoading, verifyAccess]);

  const metrics = useMemo(() => {
    const total = orgs.length;
    const pending = orgs.filter((o) => o.account_status === 'pending').length;
    const activeOrTrial = orgs.filter((o) => o.account_status === 'active' || o.account_status === 'trial').length;
    const totalOutlets = orgs.reduce((sum, o) => sum + (Number(o.outlet_count) || 1), 0);
    const totalStaff = orgs.reduce((sum, o) => sum + (Number(o.staff_count) || 0), 0);
    const expiring = orgs.filter((o) => {
      const d = getDaysRemaining(o.subscription_ends_at);
      return d !== null && d >= 0 && d <= 7 && (o.account_status === 'active' || o.account_status === 'trial');
    }).length;
    const estMrr = orgs.reduce((sum, o) => sum + estimateOrgMonthlyInr(o), 0);
    return { total, pending, activeOrTrial, totalOutlets, totalStaff, expiring, estMrr };
  }, [orgs]);

  const handleNavClick = (id) => {
    setActiveSection(id);
    if (id === 'pending') setStatusFilter('pending');
    else if (id === 'expiring') setStatusFilter('expiring');
    else if (id === 'all' || id === 'overview') setStatusFilter('all');
  };

  const filteredOrgs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orgs.filter((o) => {
      const meta = getOrgStatusMeta(o);
      if (statusFilter === 'pending' && o.account_status !== 'pending') return false;
      if (statusFilter === 'trial' && o.account_status !== 'trial') return false;
      if (statusFilter === 'active' && o.account_status !== 'active') return false;
      if (statusFilter === 'suspended' && o.account_status !== 'suspended') return false;
      if (statusFilter === 'expiring') {
        const d = getDaysRemaining(o.subscription_ends_at);
        if (d === null || d < 0 || d > 7 || (o.account_status !== 'active' && o.account_status !== 'trial')) {
          return false;
        }
      }
      if (!q) return true;
      const haystack = [
        o.name,
        o.owner_name,
        o.owner_phone,
        o.industry,
        o.country,
        o.plan_tier,
        meta.label,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [orgs, search, statusFilter]);

  const selectedOrg = useMemo(
    () => orgs.find((o) => o.id === selectedOrgId) || null,
    [orgs, selectedOrgId]
  );

  const handleQuickApprove = async (org) => {
    const nextEnd = addDaysToIso(org.subscription_ends_at, 30);
    const { error } = await updateOrganization(org.id, {
      account_status: 'active',
      subscription_ends_at: nextEnd,
    });
    if (error) {
      flash(error.message || 'Could not approve organization.');
      return;
    }
    flash(`Approved ${org.name} for 30 days`);
    loadOrgs();
  };

  if (authLoading || checking) {
    return (
      <div className="adm-auth-shell">
        <div className="adm-loading-text">Checking supervisor access...</div>
      </div>
    );
  }

  if (!session) {
    return <AdminSignInCard onSignedIn={verifyAccess} />;
  }

  if (!isSuperAdmin) {
    return (
      <div className="adm-auth-shell">
        <div className="adm-auth-card">
          <div className="adm-denied-icon">
            <ShieldAlert size={22} />
          </div>
          <h1 className="adm-auth-title">Supervisor access required</h1>
          <p className="adm-auth-desc">
            {gateError || 'This account is not listed as a platform administrator.'}
          </p>
          <div className="adm-denied-actions">
            <Link to="/" className="adm-btn adm-btn-secondary">Back to workspace</Link>
            <button type="button" className="adm-btn adm-btn-primary" onClick={signOut}>
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const sectionLabel = NAV_ITEMS.find((n) => n.id === activeSection)?.label || 'Overview';

  return (
    <div className="adm-shell">
      <aside className="adm-sidebar">
        <div className="adm-sidebar-brand">
          <Link to="/" className="adm-brand-link">Churmuri Task</Link>
          <span className="adm-brand-sub">Supervisor</span>
        </div>

        <nav className="adm-nav" aria-label="Admin sections">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            const badge =
              item.id === 'pending' && metrics.pending > 0
                ? metrics.pending
                : item.id === 'expiring' && metrics.expiring > 0
                ? metrics.expiring
                : null;
            return (
              <button
                key={item.id}
                type="button"
                className={`adm-nav-item ${active ? 'is-active' : ''}`}
                onClick={() => handleNavClick(item.id)}
              >
                <Icon size={16} />
                <span className="adm-nav-label">{item.label}</span>
                {badge !== null && <span className="adm-nav-count adm-num">{badge}</span>}
              </button>
            );
          })}
        </nav>

        <div className="adm-sidebar-foot">
          <div className="adm-admin-who">
            <div className="adm-admin-name">{adminUser?.name || 'Platform Admin'}</div>
            <div className="adm-admin-phone adm-num">{adminUser?.phone || ''}</div>
          </div>
          <div className="adm-foot-links">
            <Link to="/website" className="adm-quiet-link">Website</Link>
            <button type="button" className="adm-quiet-btn" onClick={signOut}>
              <LogOut size={14} />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </aside>

      <div className="adm-main-col">
        <header className="adm-topbar">
          <div className="adm-breadcrumb">
            <span className="adm-crumb-root">Admin</span>
            <span className="adm-crumb-sep">/</span>
            <span className="adm-crumb-cur">{sectionLabel}</span>
          </div>

          <div className="adm-topbar-actions">
            <button
              type="button"
              className="adm-btn adm-btn-secondary adm-btn-sm"
              onClick={loadOrgs}
              disabled={orgsLoading}
            >
              <RefreshCw size={14} />
              <span>{orgsLoading ? 'Refreshing' : 'Refresh'}</span>
            </button>
            <Link to="/website" className="adm-btn adm-btn-secondary adm-btn-sm">
              Open website
            </Link>
          </div>
        </header>

        {/* Mobile section strip */}
        <div className="adm-mobile-nav">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`adm-mobile-tab ${activeSection === item.id ? 'is-active' : ''}`}
              onClick={() => handleNavClick(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <main className="adm-content">
          {toast && <div className="adm-toast" role="status">{toast}</div>}
          {orgsError && <div className="adm-error" role="alert">{orgsError}</div>}

          {activeSection === 'pricing' ? (
            <PricingGuideView />
          ) : activeSection === 'site' ? (
            <SiteSettingsView onSaved={(msg) => flash(msg)} />
          ) : (
            <>
              <div className="adm-section-head">
                <h1 className="adm-page-title">
                  {activeSection === 'pending'
                    ? 'Pending approvals'
                    : activeSection === 'expiring'
                    ? 'Expiring within 7 days'
                    : activeSection === 'all'
                    ? 'All organizations'
                    : 'Platform overview'}
                </h1>
                <p className="adm-page-sub">
                  Accept new client workspaces, extend or set access durations, and track outlets across India.
                </p>
              </div>

              {/* KPI Strip */}
              <section className="adm-kpi-grid" aria-label="Platform metrics">
                <div className="adm-kpi-card">
                  <div className="adm-kpi-label">Organizations</div>
                  <div className="adm-kpi-value adm-num">{metrics.total}</div>
                  <div className="adm-kpi-meta adm-num">{metrics.activeOrTrial} active or trial</div>
                </div>
                <div className="adm-kpi-card">
                  <div className="adm-kpi-label">Pending approvals</div>
                  <div className="adm-kpi-value adm-num">{metrics.pending}</div>
                  <div className="adm-kpi-meta">Waiting for review</div>
                </div>
                <div className="adm-kpi-card">
                  <div className="adm-kpi-label">Outlets managed</div>
                  <div className="adm-kpi-value adm-num">{metrics.totalOutlets}</div>
                  <div className="adm-kpi-meta adm-num">{metrics.totalStaff} total staff</div>
                </div>
                <div className="adm-kpi-card">
                  <div className="adm-kpi-label">Estimated MRR</div>
                  <div className="adm-kpi-value adm-num">{formatInr(metrics.estMrr)}</div>
                  <div className="adm-kpi-meta">Excl. 18% GST</div>
                </div>
              </section>

              {/* Pending Approval Callout Row when on overview */}
              {activeSection === 'overview' && metrics.pending > 0 && (
                <section className="adm-attention-bar">
                  <div>
                    <div className="adm-attention-title">
                      {metrics.pending} {metrics.pending === 1 ? 'new organization is' : 'new organizations are'} waiting for approval
                    </div>
                    <div className="adm-attention-sub">
                      Review details and approve to activate their team workspace.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="adm-btn adm-btn-secondary adm-btn-sm"
                    onClick={() => handleNavClick('pending')}
                  >
                    Review pending
                  </button>
                </section>
              )}

              {/* Organizations Table Card */}
              <section className="adm-table-card">
                <div className="adm-toolbar">
                  <div className="adm-search-wrap">
                    <Search size={15} className="adm-search-icon" />
                    <input
                      className="adm-search-input"
                      placeholder="Search organization, owner, phone, or city..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>

                  <div className="adm-filter-row" role="tablist" aria-label="Filter by status">
                    {STATUS_FILTERS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        role="tab"
                        aria-selected={statusFilter === f.id}
                        className={`adm-filter-btn ${statusFilter === f.id ? 'is-active' : ''}`}
                        onClick={() => setStatusFilter(f.id)}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="adm-table-scroll">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th>Organization</th>
                        <th>Owner</th>
                        <th>Status</th>
                        <th>Plan</th>
                        <th className="adm-align-right">Outlets / Staff</th>
                        <th>Valid until</th>
                        <th className="adm-align-right">Est. MRR</th>
                        <th className="adm-align-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOrgs.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="adm-empty-cell">
                            {orgsLoading ? 'Loading organizations...' : 'No organizations match this filter.'}
                          </td>
                        </tr>
                      ) : (
                        filteredOrgs.map((org) => {
                          const meta = getOrgStatusMeta(org);
                          const daysLeft = getDaysRemaining(org.subscription_ends_at);
                          const mrr = estimateOrgMonthlyInr(org);
                          return (
                            <tr
                              key={org.id}
                              className="adm-row"
                              onClick={() => setSelectedOrgId(org.id)}
                            >
                              <td>
                                <div className="adm-org-name">{org.name}</div>
                                <div className="adm-org-sub">
                                  {org.industry || 'General'}
                                  {org.country ? ` · ${org.country}` : ''}
                                </div>
                              </td>
                              <td>
                                <div className="adm-cell-main">{org.owner_name || 'Unassigned'}</div>
                                <div className="adm-org-sub adm-num">{org.owner_phone || '—'}</div>
                              </td>
                              <td>
                                <span className={`adm-status-text is-${meta.tone}`}>{meta.label}</span>
                              </td>
                              <td>
                                <div className="adm-cell-main adm-capitalize">{org.plan_tier || 'growth'}</div>
                                <div className="adm-org-sub adm-num">
                                  {formatInr(org.plan_price_inr)}/outlet · {org.billing_cycle || 'monthly'}
                                </div>
                              </td>
                              <td className="adm-align-right adm-num">
                                <div className="adm-cell-main">
                                  {org.outlet_count ?? 1} / {org.staff_count ?? 0}
                                </div>
                                <div className="adm-org-sub">{org.sop_count ?? 0} SOPs</div>
                              </td>
                              <td>
                                <div className="adm-cell-main adm-num">
                                  {formatShortDate(org.subscription_ends_at)}
                                </div>
                                <div className="adm-org-sub adm-num">
                                  {daysLeft === null
                                    ? 'Open-ended'
                                    : daysLeft < 0
                                    ? `${Math.abs(daysLeft)}d overdue`
                                    : `${daysLeft}d left`}
                                </div>
                              </td>
                              <td className="adm-align-right adm-num">
                                <div className="adm-cell-main">{formatInr(mrr)}</div>
                              </td>
                              <td
                                className="adm-align-right"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="adm-row-actions">
                                  {org.account_status === 'pending' && (
                                    <button
                                      type="button"
                                      className="adm-btn adm-btn-primary adm-btn-xs"
                                      onClick={() => handleQuickApprove(org)}
                                    >
                                      Accept
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="adm-btn adm-btn-secondary adm-btn-xs"
                                    onClick={() => setSelectedOrgId(org.id)}
                                  >
                                    Manage
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="adm-table-foot adm-num">
                  Showing {filteredOrgs.length} of {orgs.length} organizations
                </div>
              </section>
            </>
          )}
        </main>
      </div>

      {selectedOrg && (
        <OrgManageDrawer
          org={selectedOrg}
          onClose={() => setSelectedOrgId(null)}
          onSaved={() => {
            flash(`Updated ${selectedOrg.name}`);
            loadOrgs();
          }}
          onDeleted={(deletedId) => {
            setSelectedOrgId(null);
            setOrgs((prev) => prev.filter((o) => o.id !== deletedId));
            flash('Organization removed');
          }}
        />
      )}
    </div>
  );
}
