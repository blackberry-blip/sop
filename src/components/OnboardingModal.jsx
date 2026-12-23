import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, MessageCircle, X } from 'lucide-react';
import {
  COMMON_COUNTRIES,
  INDUSTRY_BLUEPRINTS,
  detectTimezone,
  onboardOrganization,
  sanitizePhoneDigits,
} from '../lib/onboarding.js';

const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Kuala_Lumpur',
  'Asia/Jakarta',
  'Asia/Riyadh',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Australia/Sydney',
  'UTC',
];

const STEPS = [
  { id: 1, label: 'Organization', subtitle: 'Tell us about your business.' },
  { id: 2, label: 'Location', subtitle: 'Where is your business based?' },
  { id: 3, label: 'Owner details', subtitle: 'Create your owner login.' },
];

function getTimezoneOptions(detected) {
  const set = new Set(COMMON_TIMEZONES);
  if (detected) set.add(detected);
  return Array.from(set);
}

export function OnboardingFormCard({
  planTier = 'growth',
  onClose,
  standalone = false,
}) {
  const detectedTz = useMemo(() => detectTimezone(), []);
  const timezoneOptions = useMemo(() => getTimezoneOptions(detectedTz), [detectedTz]);

  const [step, setStep] = useState(1);

  // All fields start completely empty — including dropdowns
  const [orgName, setOrgName] = useState('');
  const [industry, setIndustry] = useState('');
  const [country, setCountry] = useState('');
  const [timezone, setTimezone] = useState('');
  const [city, setCity] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [password, setPassword] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(null);

  const currentStep = STEPS[step - 1];
  const progressPct = Math.round((step / STEPS.length) * 100);

  const validateStep = (s) => {
    if (s === 1) {
      if (!orgName.trim()) {
        setError('Please enter your organization name.');
        return false;
      }
      if (!industry) {
        setError('Please select your organization type.');
        return false;
      }
      return true;
    }
    if (s === 2) {
      if (!country) {
        setError('Please select your country.');
        return false;
      }
      if (!timezone) {
        setError('Please select your time zone.');
        return false;
      }
      if (!city.trim()) {
        setError('Please enter your city.');
        return false;
      }
      return true;
    }
    if (s === 3) {
      if (!ownerName.trim()) {
        setError('Please enter the owner full name.');
        return false;
      }
      const digits = sanitizePhoneDigits(ownerPhone);
      if (digits.length < 7 || digits.length > 15) {
        setError('Enter a valid WhatsApp / phone number (7–15 digits).');
        return false;
      }
      if (password.length < 8) {
        setError('Create a password with at least 8 characters.');
        return false;
      }
      return true;
    }
    return true;
  };

  const handleNext = () => {
    setError('');
    if (!validateStep(step)) return;
    setStep((prev) => Math.min(STEPS.length, prev + 1));
  };

  const handleBack = () => {
    setError('');
    setStep((prev) => Math.max(1, prev - 1));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (step < STEPS.length) {
      handleNext();
      return;
    }

    if (!validateStep(3)) return;

    const trimmedOrg = orgName.trim();
    const trimmedCity = city.trim();
    const trimmedOwner = ownerName.trim();
    const digits = sanitizePhoneDigits(ownerPhone);

    setBusy(true);
    const { data, error: reqErr } = await onboardOrganization({
      orgName: trimmedOrg,
      industry,
      country,
      timezone,
      ownerName: trimmedOwner,
      ownerPhone: digits,
      password,
      planTier,
      outlets: [
        {
          name: `${trimmedOrg} — ${trimmedCity}`,
          address: `${trimmedCity}, ${country}`,
          radiusMeters: 150,
        },
      ],
      starterSopKeys: [],
    });
    setBusy(false);

    if (reqErr) {
      setError(reqErr.message || 'Could not send approval request.');
      return;
    }

    setSubmitted({
      orgName: data?.organizationName || trimmedOrg,
      ownerName: trimmedOwner,
      ownerPhone: digits,
      city: trimmedCity,
    });
  };

  if (submitted) {
    return (
      <div className={`obm-card ${standalone ? 'is-standalone' : ''}`} role="dialog" aria-modal={!standalone}>
        {onClose && (
          <button type="button" className="obm-close" onClick={onClose} aria-label="Close popup">
            <X size={18} />
          </button>
        )}
        <div className="obm-success">
          <div className="obm-success-icon">
            <CheckCircle2 size={30} strokeWidth={2.2} />
          </div>
          <h2 className="obm-title">Approval request sent</h2>
          <p className="obm-sub">
            Thanks, <strong>{submitted.ownerName}</strong>! We received the request for{' '}
            <strong>{submitted.orgName}</strong> ({submitted.city}).
          </p>
          <div className="obm-whatsapp-note">
            <MessageCircle size={18} />
            <span>
              <strong>Confirmation will be sent to you via WhatsApp</strong> on{' '}
              <span className="mkt-num">{submitted.ownerPhone}</span> once our supervisor admin sets up your workspace.
            </span>
          </div>
          <div className="obm-success-actions">
            {onClose ? (
              <button type="button" className="mkt-btn mkt-btn-primary mkt-btn-full" onClick={onClose}>
                Done
              </button>
            ) : (
              <Link to="/" className="mkt-btn mkt-btn-primary mkt-btn-full">
                Back to website
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`obm-card ${standalone ? 'is-standalone' : ''}`}
      role={standalone ? 'region' : 'dialog'}
      aria-modal={!standalone ? 'true' : undefined}
      aria-labelledby="obm-heading"
    >
      <div className="obm-head">
        <div className="obm-head-text">
          <h2 id="obm-heading" className="obm-title">Request access</h2>
          <p className="obm-sub">{currentStep.subtitle}</p>
        </div>
        {onClose && (
          <button type="button" className="obm-close" onClick={onClose} aria-label="Close popup">
            <X size={18} />
          </button>
        )}
      </div>

      {/* Progress Bar */}
      <div className="obm-progress-wrap" aria-label={`Step ${step} of ${STEPS.length}`}>
        <div className="obm-progress-meta">
          <span className="obm-progress-step">Step {step} of {STEPS.length}</span>
          <span className="obm-progress-label">{currentStep.label}</span>
        </div>
        <div
          className="obm-progress-track"
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="obm-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      <form className="obm-form" onSubmit={handleSubmit} noValidate>
        <div className="obm-body">
          {step === 1 && (
            <div className="obm-step-fields">
              <div className="obm-field">
                <label className="obm-label" htmlFor="obm-org-name">Organization name</label>
                <input
                  id="obm-org-name"
                  className="obm-input"
                  value={orgName}
                  onChange={(e) => {
                    setOrgName(e.target.value);
                    if (error) setError('');
                  }}
                  maxLength={120}
                />
              </div>

              <div className="obm-field">
                <label className="obm-label" htmlFor="obm-org-type">Organization type</label>
                <select
                  id="obm-org-type"
                  className={`obm-input ${!industry ? 'is-placeholder' : ''}`}
                  value={industry}
                  onChange={(e) => {
                    setIndustry(e.target.value);
                    if (error) setError('');
                  }}
                >
                  <option value="" disabled />
                  {INDUSTRY_BLUEPRINTS.map((bp) => (
                    <option key={bp.id} value={bp.id}>
                      {bp.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="obm-step-fields">
              <div className="obm-field">
                <label className="obm-label" htmlFor="obm-country">Country</label>
                <select
                  id="obm-country"
                  className={`obm-input ${!country ? 'is-placeholder' : ''}`}
                  value={country}
                  onChange={(e) => {
                    setCountry(e.target.value);
                    if (error) setError('');
                  }}
                >
                  <option value="" disabled />
                  {COMMON_COUNTRIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="obm-field">
                <label className="obm-label" htmlFor="obm-timezone">Time zone</label>
                <select
                  id="obm-timezone"
                  className={`obm-input ${!timezone ? 'is-placeholder' : ''}`}
                  value={timezone}
                  onChange={(e) => {
                    setTimezone(e.target.value);
                    if (error) setError('');
                  }}
                >
                  <option value="" disabled />
                  {timezoneOptions.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>

              <div className="obm-field">
                <label className="obm-label" htmlFor="obm-city">City</label>
                <input
                  id="obm-city"
                  className="obm-input"
                  value={city}
                  onChange={(e) => {
                    setCity(e.target.value);
                    if (error) setError('');
                  }}
                  maxLength={80}
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="obm-step-fields">
              <div className="obm-field">
                <label className="obm-label" htmlFor="obm-owner-name">Owner full name</label>
                <input
                  id="obm-owner-name"
                  className="obm-input"
                  value={ownerName}
                  onChange={(e) => {
                    setOwnerName(e.target.value);
                    if (error) setError('');
                  }}
                  autoComplete="name"
                  maxLength={100}
                />
              </div>

              <div className="obm-field">
                <label className="obm-label" htmlFor="obm-owner-phone">WhatsApp / phone number</label>
                <input
                  id="obm-owner-phone"
                  className="obm-input obm-mono"
                  value={ownerPhone}
                  onChange={(e) => {
                    setOwnerPhone(e.target.value);
                    if (error) setError('');
                  }}
                  inputMode="tel"
                  autoComplete="tel"
                />
              </div>

              <div className="obm-field">
                <label className="obm-label" htmlFor="obm-password">Login password (min 8 chars)</label>
                <input
                  id="obm-password"
                  type="password"
                  className="obm-input"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError('');
                  }}
                  autoComplete="new-password"
                />
              </div>
            </div>
          )}

          {error && (
            <div className="obm-error" role="alert">
              {error}
            </div>
          )}
        </div>

        <div className="obm-footer">
          <div className={`obm-footer-actions ${step > 1 ? 'has-back' : ''}`}>
            {step > 1 && (
              <button
                type="button"
                className="mkt-btn mkt-btn-secondary obm-back-btn"
                onClick={handleBack}
                disabled={busy}
              >
                <ArrowLeft size={15} />
                <span>Back</span>
              </button>
            )}

            {step < STEPS.length ? (
              <button
                type="button"
                className="mkt-btn mkt-btn-primary obm-submit"
                onClick={handleNext}
              >
                <span>Continue</span>
                <ArrowRight size={15} />
              </button>
            ) : (
              <button
                type="submit"
                className="mkt-btn mkt-btn-primary obm-submit"
                disabled={busy}
              >
                <span>{busy ? 'Sending request...' : 'Send approval request'}</span>
                <ArrowRight size={15} />
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}

export default function OnboardingModal({ open, onClose, planTier = 'growth' }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="obm-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <OnboardingFormCard
        planTier={planTier}
        onClose={onClose}
      />
    </div>
  );
}
