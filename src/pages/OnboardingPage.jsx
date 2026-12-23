import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { isMockSupabase } from '../lib/supabase.js';
import { applyThemeColor } from '../lib/themeColor.js';
import {
  COMMON_COUNTRIES,
  INDUSTRY_BLUEPRINTS,
  detectTimezone,
  getIndustryBlueprint,
  onboardOrganization,
  sanitizePhoneDigits,
} from '../lib/onboarding.js';
import { SAAS_PLANS, formatInr } from '../lib/admin.js';

const STEP_LABELS = ['Organization', 'Branches', 'Owner account', 'Starter checklists'];

export default function OnboardingPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { signIn } = useAuth();

  const initialIndustry = useMemo(() => {
    const param = searchParams.get('industry');
    return INDUSTRY_BLUEPRINTS.some((b) => b.id === param) ? param : 'restaurant';
  }, [searchParams]);

  const initialPlanTier = useMemo(() => {
    const param = (searchParams.get('plan') || '').toLowerCase();
    return SAAS_PLANS.some((p) => p.id === param) ? param : 'growth';
  }, [searchParams]);

  const [step, setStep] = useState(0);
  const [orgName, setOrgName] = useState('');
  const [industry, setIndustry] = useState(initialIndustry);
  const [planTier] = useState(initialPlanTier);
  const selectedPlan = useMemo(
    () => SAAS_PLANS.find((p) => p.id === planTier) || SAAS_PLANS[1],
    [planTier]
  );
  const [country, setCountry] = useState('India');
  const [timezone, setTimezone] = useState(() => detectTimezone());

  const [outlets, setOutlets] = useState([
    { id: 'b-1', name: 'Main Branch', address: '', radiusMeters: 150 },
  ]);

  const [ownerName, setOwnerName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(true);

  const blueprint = useMemo(() => getIndustryBlueprint(industry), [industry]);
  const [selectedSopKeys, setSelectedSopKeys] = useState(() =>
    getIndustryBlueprint(initialIndustry).starterSops.map((s) => s.key)
  );

  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    applyThemeColor('#f7f8fc');
    document.documentElement.classList.add('mkt-html-active');
    return () => {
      document.documentElement.classList.remove('mkt-html-active');
    };
  }, []);

  const handleIndustryChange = (nextIndustry) => {
    setIndustry(nextIndustry);
    const nextBp = getIndustryBlueprint(nextIndustry);
    setSelectedSopKeys(nextBp.starterSops.map((s) => s.key));
    setOutlets((prev) =>
      prev.length === 1 && /Main (Branch|Outlet|Store|Property|Clinic|Hub)/.test(prev[0].name)
        ? [{ ...prev[0], name: `Main ${nextBp.branchNoun}` }]
        : prev
    );
  };

  const addOutlet = () => {
    if (outlets.length >= 25) return;
    setOutlets((prev) => [
      ...prev,
      {
        id: `b-${Date.now()}-${prev.length}`,
        name: `${blueprint.branchNoun} ${prev.length + 1}`,
        address: '',
        radiusMeters: 150,
      },
    ]);
  };

  const updateOutlet = (id, patch) => {
    setOutlets((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  };

  const removeOutlet = (id) => {
    if (outlets.length <= 1) return;
    setOutlets((prev) => prev.filter((o) => o.id !== id));
  };

  const toggleSopKey = (key) => {
    setSelectedSopKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const validateCurrentStep = () => {
    setError('');
    if (step === 0) {
      if (!orgName.trim()) {
        setError('Please enter your organization or company name.');
        return false;
      }
      return true;
    }
    if (step === 1) {
      const valid = outlets.filter((o) => o.name.trim().length > 0);
      if (valid.length === 0) {
        setError(`Add at least one ${blueprint.branchNoun.toLowerCase()} name to continue.`);
        return false;
      }
      return true;
    }
    if (step === 2) {
      if (!ownerName.trim()) {
        setError('Please enter the owner full name.');
        return false;
      }
      const digits = sanitizePhoneDigits(ownerPhone);
      if (digits.length < 7 || digits.length > 15) {
        setError('Enter a valid phone number (7–15 digits, numbers only).');
        return false;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return false;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return false;
      }
      if (!acceptedPrivacy) {
        setError('Please accept the Privacy Policy to create your workspace.');
        return false;
      }
      return true;
    }
    return true;
  };

  const goNext = () => {
    if (!validateCurrentStep()) return;
    setStep((s) => Math.min(STEP_LABELS.length - 1, s + 1));
  };

  const goBack = () => {
    setError('');
    setStep((s) => Math.max(0, s - 1));
  };

  const handleSubmit = async () => {
    if (!validateCurrentStep()) return;
    setBusy(true);
    setError('');

    const { data, error: onboardErr } = await onboardOrganization({
      orgName,
      industry,
      country,
      timezone,
      ownerName,
      ownerPhone,
      password,
      outlets,
      starterSopKeys: selectedSopKeys,
      planTier,
    });

    if (onboardErr) {
      setBusy(false);
      setError(onboardErr.message || 'Could not create workspace.');
      return;
    }

    const cleanPhone = sanitizePhoneDigits(ownerPhone);
    const { error: signInErr } = await signIn(cleanPhone, password);
    setBusy(false);

    if (signInErr) {
      setError(
        `Your organization "${data?.organizationName || orgName}" was created, but auto sign-in failed. Please sign in manually.`
      );
      navigate('/login');
      return;
    }

    navigate('/');
  };

  const validOutletsCount = outlets.filter((o) => o.name.trim()).length;

  return (
    <div className="ob-page">
      <header className="ob-header">
        <div className="ob-header-inner">
          <Link to="/" className="mkt-brand">
            Churmuri Task
          </Link>
          <div className="ob-header-right">
            <span className="ob-header-prompt">Already have an account?</span>
            <Link to="/login" className="mkt-text-link">
              Sign in
            </Link>
          </div>
        </div>
      </header>

      <main className="ob-main">
        <div className="ob-shell">
          {/* Progress Rail */}
          <aside className="ob-aside" aria-label="Setup steps">
            <p className="mkt-kicker">Self-onboarding</p>
            <h1 className="ob-aside-title">Set up your organization</h1>
            <p className="ob-aside-sub">
              Create your isolated multi-branch workspace in a few quick steps.
            </p>

            <ol className="ob-stepper">
              {STEP_LABELS.map((label, idx) => {
                const isDone = idx < step;
                const isCurrent = idx === step;
                return (
                  <li
                    key={label}
                    className={`ob-stepper-item ${isCurrent ? 'is-current' : ''} ${isDone ? 'is-done' : ''}`}
                  >
                    <button
                      type="button"
                      className="ob-stepper-btn"
                      disabled={idx > step}
                      onClick={() => {
                        if (idx <= step) {
                          setError('');
                          setStep(idx);
                        }
                      }}
                    >
                      <span className="ob-step-index">
                        {isDone ? <Check size={14} strokeWidth={2.8} /> : idx + 1}
                      </span>
                      <span className="ob-step-label">{label}</span>
                    </button>
                  </li>
                );
              })}
            </ol>

            {isMockSupabase && (
              <p className="ob-preview-note">
                Preview mode active — workspaces created here are saved locally in your browser so you can explore everything right away.
              </p>
            )}
          </aside>

          {/* Active Step Card */}
          <section className="ob-card">
            {step === 0 && (
              <div>
                <h2 className="ob-card-title">Tell us about your organization</h2>
                <p className="ob-card-sub">
                  Pick the sector closest to your business so we can tailor departments and starter checklists.
                </p>

                <div className="ob-field">
                  <label className="ob-label" htmlFor="ob-org-name">
                    Organization or brand name
                  </label>
                  <input
                    id="ob-org-name"
                    className="ob-input"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="e.g. Harbor Hotels Group or Sunrise Retail"
                    maxLength={120}
                  />
                </div>

                <div className="ob-field">
                  <div className="ob-label">Industry / organization type</div>
                  <div className="ob-industry-grid">
                    {INDUSTRY_BLUEPRINTS.map((bp) => {
                      const active = bp.id === industry;
                      return (
                        <button
                          key={bp.id}
                          type="button"
                          className={`ob-industry-option ${active ? 'is-active' : ''}`}
                          onClick={() => handleIndustryChange(bp.id)}
                        >
                          <span className="ob-industry-opt-title">{bp.label}</span>
                          <span className="ob-industry-opt-sub">
                            {bp.branchNounPlural} · {bp.departments.slice(0, 3).join(', ')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="ob-row-2">
                  <div className="ob-field">
                    <label className="ob-label" htmlFor="ob-country">
                      Country / region
                    </label>
                    <select
                      id="ob-country"
                      className="ob-input"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                    >
                      {COMMON_COUNTRIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="ob-field">
                    <label className="ob-label" htmlFor="ob-timezone">
                      Default timezone
                    </label>
                    <input
                      id="ob-timezone"
                      className="ob-input"
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      placeholder="UTC"
                    />
                  </div>
                </div>
              </div>
            )}

            {step === 1 && (
              <div>
                <h2 className="ob-card-title">
                  Add your {blueprint.branchNounPlural.toLowerCase()}
                </h2>
                <p className="ob-card-sub">
                  Start with your main location or add multiple branches now. You can add more or configure GPS pins anytime inside settings.
                </p>

                <div className="ob-outlets-list">
                  {outlets.map((outlet, idx) => (
                    <div key={outlet.id} className="ob-outlet-row">
                      <div className="ob-outlet-row-head">
                        <span className="ob-outlet-tag">
                          {blueprint.branchNoun} {idx + 1}
                          {idx === 0 ? ' · Primary' : ''}
                        </span>
                        {outlets.length > 1 && (
                          <button
                            type="button"
                            className="ob-remove-btn"
                            onClick={() => removeOutlet(outlet.id)}
                            aria-label={`Remove ${outlet.name || blueprint.branchNoun}`}
                          >
                            <Trash2 size={15} />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>

                      <div className="ob-row-2">
                        <div className="ob-field" style={{ marginBottom: 0 }}>
                          <label className="ob-label" htmlFor={`outlet-name-${outlet.id}`}>
                            Name
                          </label>
                          <input
                            id={`outlet-name-${outlet.id}`}
                            className="ob-input"
                            value={outlet.name}
                            onChange={(e) => updateOutlet(outlet.id, { name: e.target.value })}
                            placeholder={`e.g. Downtown ${blueprint.branchNoun}`}
                            maxLength={100}
                          />
                        </div>
                        <div className="ob-field" style={{ marginBottom: 0 }}>
                          <label className="ob-label" htmlFor={`outlet-addr-${outlet.id}`}>
                            City / address (optional)
                          </label>
                          <input
                            id={`outlet-addr-${outlet.id}`}
                            className="ob-input"
                            value={outlet.address}
                            onChange={(e) => updateOutlet(outlet.id, { address: e.target.value })}
                            placeholder="City, street, or neighborhood"
                            maxLength={200}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {outlets.length < 25 && (
                  <button type="button" className="ob-add-branch-btn" onClick={addOutlet}>
                    <Plus size={16} />
                    <span>Add another {blueprint.branchNoun.toLowerCase()}</span>
                  </button>
                )}
              </div>
            )}

            {step === 2 && (
              <div>
                <h2 className="ob-card-title">Create your owner account</h2>
                <p className="ob-card-sub">
                  You will use your phone number and password to sign in and manage all {blueprint.branchNounPlural.toLowerCase()}.
                </p>

                <div className="ob-field">
                  <label className="ob-label" htmlFor="ob-owner-name">
                    Owner full name
                  </label>
                  <input
                    id="ob-owner-name"
                    className="ob-input"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="e.g. Priya Sharma"
                    autoComplete="name"
                    maxLength={100}
                  />
                </div>

                <div className="ob-field">
                  <label className="ob-label" htmlFor="ob-owner-phone">
                    Phone number (used for sign-in)
                  </label>
                  <input
                    id="ob-owner-phone"
                    className="ob-input ob-mono-num"
                    value={ownerPhone}
                    onChange={(e) => setOwnerPhone(e.target.value)}
                    placeholder="e.g. 9876543210 or country code + number"
                    inputMode="tel"
                    autoComplete="tel"
                  />
                </div>

                <div className="ob-row-2">
                  <div className="ob-field">
                    <label className="ob-label" htmlFor="ob-password">
                      Password (min 8 characters)
                    </label>
                    <input
                      id="ob-password"
                      className="ob-input"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a strong password"
                      autoComplete="new-password"
                    />
                  </div>
                  <div className="ob-field">
                    <label className="ob-label" htmlFor="ob-confirm-password">
                      Confirm password
                    </label>
                    <input
                      id="ob-confirm-password"
                      className="ob-input"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat password"
                      autoComplete="new-password"
                    />
                  </div>
                </div>

                <label className="ob-checkbox-row">
                  <input
                    type="checkbox"
                    checked={acceptedPrivacy}
                    onChange={(e) => setAcceptedPrivacy(e.target.checked)}
                  />
                  <span>
                    I agree to the{' '}
                    <Link to="/privacy" className="mkt-text-link">
                      Privacy Policy
                    </Link>{' '}
                    and confirm I am authorized to create this workspace.
                  </span>
                </label>
              </div>
            )}

            {step === 3 && (
              <div>
                <h2 className="ob-card-title">Choose starter checklists & launch</h2>
                <p className="ob-card-sub">
                  Select which ready-made checklists to load into your workspace. You can edit, assign, or delete them anytime.
                </p>

                <div className="ob-sop-list">
                  {blueprint.starterSops.map((sop) => {
                    const checked = selectedSopKeys.includes(sop.key);
                    return (
                      <label
                        key={sop.key}
                        className={`ob-sop-item ${checked ? 'is-checked' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSopKey(sop.key)}
                        />
                        <div className="ob-sop-item-body">
                          <div className="ob-sop-item-title">{sop.title}</div>
                          <div className="ob-sop-item-meta">
                            {sop.department} · {sop.steps.length} steps · Due {sop.due_time}
                          </div>
                          <div className="ob-sop-item-desc">{sop.description}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>

                <div className="ob-summary">
                  <div className="ob-summary-row">
                    <span className="ob-summary-label">Organization</span>
                    <span className="ob-summary-value">{orgName}</span>
                  </div>
                  <div className="ob-summary-row">
                    <span className="ob-summary-label">Industry</span>
                    <span className="ob-summary-value">{blueprint.label}</span>
                  </div>
                  <div className="ob-summary-row">
                    <span className="ob-summary-label">{blueprint.branchNounPlural}</span>
                    <span className="ob-summary-value ob-mono-num">
                      {validOutletsCount} ({outlets.filter((o) => o.name.trim()).map((o) => o.name.trim()).join(', ')})
                    </span>
                  </div>
                  <div className="ob-summary-row">
                    <span className="ob-summary-label">Selected plan</span>
                    <span className="ob-summary-value ob-mono-num">
                      {selectedPlan.name} ·{' '}
                      {selectedPlan.priceLabel === 'Custom'
                        ? 'Custom (from ₹1,499/outlet/mo)'
                        : `${formatInr(selectedPlan.pricePerOutletInr)}/outlet/mo + GST`}{' '}
                      (14-day free trial)
                    </span>
                  </div>
                  <div className="ob-summary-row">
                    <span className="ob-summary-label">Owner</span>
                    <span className="ob-summary-value">
                      {ownerName} · {sanitizePhoneDigits(ownerPhone)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {error && (
              <div className="ob-error" role="alert">
                {error}
              </div>
            )}

            <div className="ob-actions">
              {step > 0 ? (
                <button
                  type="button"
                  className="mkt-btn mkt-btn-secondary"
                  onClick={goBack}
                  disabled={busy}
                >
                  <ArrowLeft size={16} />
                  <span>Back</span>
                </button>
              ) : (
                <Link to="/" className="mkt-btn mkt-btn-secondary">
                  <ArrowLeft size={16} />
                  <span>Back to website</span>
                </Link>
              )}

              {step < STEP_LABELS.length - 1 ? (
                <button type="button" className="mkt-btn mkt-btn-primary" onClick={goNext}>
                  <span>Continue</span>
                  <ArrowRight size={16} />
                </button>
              ) : (
                <button
                  type="button"
                  className="mkt-btn mkt-btn-primary"
                  onClick={handleSubmit}
                  disabled={busy}
                >
                  <span>{busy ? 'Creating workspace...' : 'Create workspace & sign in'}</span>
                  <ArrowRight size={16} />
                </button>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
