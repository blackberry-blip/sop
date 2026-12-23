import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, MessageCircle, X } from 'lucide-react';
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

function getTimezoneOptions(detected) {
  const set = new Set(COMMON_TIMEZONES);
  if (detected) set.add(detected);
  return Array.from(set);
}

export function OnboardingFormCard({
  initialIndustry = 'restaurant',
  planTier = 'growth',
  onClose,
  standalone = false,
}) {
  const detectedTz = useMemo(() => detectTimezone(), []);
  const timezoneOptions = useMemo(() => getTimezoneOptions(detectedTz), [detectedTz]);

  const validInitialIndustry = INDUSTRY_BLUEPRINTS.some((b) => b.id === initialIndustry)
    ? initialIndustry
    : 'restaurant';

  const [orgName, setOrgName] = useState('');
  const [industry, setIndustry] = useState(validInitialIndustry);
  const [country, setCountry] = useState('India');
  const [timezone, setTimezone] = useState(detectedTz || 'Asia/Kolkata');
  const [city, setCity] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(null);

  useEffect(() => {
    if (INDUSTRY_BLUEPRINTS.some((b) => b.id === initialIndustry)) {
      setIndustry(initialIndustry);
    }
  }, [initialIndustry]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const trimmedOrg = orgName.trim();
    const trimmedCity = city.trim();
    const trimmedOwner = ownerName.trim();
    const digits = sanitizePhoneDigits(ownerPhone);

    if (!trimmedOrg) {
      setError('Please enter your organization name.');
      return;
    }
    if (!trimmedCity) {
      setError('Please enter your city.');
      return;
    }
    if (!trimmedOwner) {
      setError('Please enter the owner name.');
      return;
    }
    if (digits.length < 7 || digits.length > 15) {
      setError('Enter a valid WhatsApp / phone number (7–15 digits).');
      return;
    }
    if (password.length < 8) {
      setError('Create a password with at least 8 characters.');
      return;
    }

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
      {onClose && (
        <button type="button" className="obm-close" onClick={onClose} aria-label="Close popup">
          <X size={18} />
        </button>
      )}

      <div className="obm-head">
        <h2 id="obm-heading" className="obm-title">Request access</h2>
        <p className="obm-sub">
          Share your basic details — our supervisor admin handles the rest.
        </p>
      </div>

      <form className="obm-form" onSubmit={handleSubmit}>
        <div className="obm-grid-2">
          <div className="obm-field">
            <label className="obm-label" htmlFor="obm-org-name">Organization name</label>
            <input
              id="obm-org-name"
              className="obm-input"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder="e.g. Churmuri Cafe"
              maxLength={120}
              required
            />
          </div>

          <div className="obm-field">
            <label className="obm-label" htmlFor="obm-org-type">Organization type</label>
            <select
              id="obm-org-type"
              className="obm-input"
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
            >
              {INDUSTRY_BLUEPRINTS.map((bp) => (
                <option key={bp.id} value={bp.id}>
                  {bp.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="obm-grid-3">
          <div className="obm-field">
            <label className="obm-label" htmlFor="obm-country">Country</label>
            <select
              id="obm-country"
              className="obm-input"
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

          <div className="obm-field">
            <label className="obm-label" htmlFor="obm-timezone">Time zone</label>
            <select
              id="obm-timezone"
              className="obm-input"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
            >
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
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g. Bengaluru"
              maxLength={80}
              required
            />
          </div>
        </div>

        <div className="obm-divider">Owner details</div>

        <div className="obm-grid-2">
          <div className="obm-field">
            <label className="obm-label" htmlFor="obm-owner-name">Owner full name</label>
            <input
              id="obm-owner-name"
              className="obm-input"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="e.g. Priya Sharma"
              autoComplete="name"
              maxLength={100}
              required
            />
          </div>

          <div className="obm-field">
            <label className="obm-label" htmlFor="obm-owner-phone">WhatsApp / phone number</label>
            <input
              id="obm-owner-phone"
              className="obm-input obm-mono"
              value={ownerPhone}
              onChange={(e) => setOwnerPhone(e.target.value)}
              placeholder="e.g. 9876543210"
              inputMode="tel"
              autoComplete="tel"
              required
            />
          </div>
        </div>

        <div className="obm-field">
          <label className="obm-label" htmlFor="obm-password">Login password (min 8 chars)</label>
          <input
            id="obm-password"
            type="password"
            className="obm-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Used to sign in after approval"
            autoComplete="new-password"
            required
          />
        </div>

        {error && (
          <div className="obm-error" role="alert">
            {error}
          </div>
        )}

        <button type="submit" className="mkt-btn mkt-btn-primary mkt-btn-full" disabled={busy}>
          <span>{busy ? 'Sending request...' : 'Send approval request'}</span>
          <ArrowRight size={15} />
        </button>

        <p className="obm-footnote">
          <MessageCircle size={13} />
          <span>Confirmation will be sent to you via WhatsApp.</span>
        </p>
      </form>
    </div>
  );
}

export default function OnboardingModal({ open, onClose, initialIndustry = 'restaurant', planTier = 'growth' }) {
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
        initialIndustry={initialIndustry}
        planTier={planTier}
        onClose={onClose}
      />
    </div>
  );
}
