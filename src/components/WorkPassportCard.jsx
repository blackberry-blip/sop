import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  ChevronLeft,
  ChevronRight,
  Share2,
  QrCode,
  Copy,
  Check,
  X,
  Star,
  ShieldCheck,
  Building2,
  Calendar,
} from 'lucide-react';
import {
  formatPassportShareText,
  formatTenureShort,
  hasVerifiedWorkPassport,
} from '../lib/workPassport.js';
import VerifiedBadge from './VerifiedBadge.jsx';

function getStatusText(value) {
  if (value === null || value === undefined) return 'Building';
  if (value >= 90) return 'Excellent';
  if (value >= 80) return 'Great';
  if (value >= 60) return 'Good';
  if (value >= 45) return 'Okay';
  return 'Needs work';
}

function getQualityStarRating(qualityPct) {
  if (qualityPct === null || qualityPct === undefined) return 5.0;
  return Number(Math.max(1, Math.min(5, (qualityPct / 100) * 5)).toFixed(1));
}

function getQualityLabel(stars, hasReviews) {
  if (!hasReviews) return 'Starts at 5.0';
  if (stars >= 4.7) return 'Top quality';
  if (stars >= 4.2) return 'Strong work';
  if (stars >= 3.5) return 'Solid work';
  if (stars >= 2.8) return 'Fair work';
  return 'Needs care';
}

function getReliabilityInfo(punctualityPct, attendancePct) {
  const hasP = punctualityPct !== null && punctualityPct !== undefined;
  const hasA = attendancePct !== null && attendancePct !== undefined;
  if (!hasP && !hasA) {
    return {
      label: 'New',
      sub: 'Still building record',
      detail: 'Tracks how consistently this worker shows up on schedule via QR check-ins.',
    };
  }
  const rel =
    hasP && hasA
      ? Math.round(punctualityPct * 0.65 + attendancePct * 0.35)
      : hasP
      ? punctualityPct
      : attendancePct;
  const parts = [];
  if (hasP) parts.push(`${punctualityPct}% on time`);
  if (hasA) parts.push(`${attendancePct}% attendance`);
  const summary = parts.join(' · ');

  if (rel >= 92) {
    return {
      label: 'Rock solid',
      sub: 'Almost always on time',
      detail: `Very dependable staff member (${summary}).`,
    };
  }
  if (rel >= 82) {
    return {
      label: 'Dependable',
      sub: 'Usually on time',
      detail: `Shows up consistently with rare delays (${summary}).`,
    };
  }
  if (rel >= 68) {
    return {
      label: 'Steady',
      sub: 'Mostly on schedule',
      detail: `Generally on schedule with occasional delays (${summary}).`,
    };
  }
  if (rel >= 50) {
    return {
      label: 'Mixed',
      sub: 'Late sometimes',
      detail: `Sometimes arrives late or misses shifts (${summary}).`,
    };
  }
  return {
    label: 'Needs focus',
    sub: 'Often late or absent',
    detail: `Has frequent late check-ins or absences (${summary}).`,
  };
}

function formatIssued(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/* Bold, playful flat-vector illustrations inspired by the reference UI */
function AttendanceArt() {
  return (
    <svg viewBox="0 0 112 96" className="wp2-art" aria-hidden="true">
      {/* Main calendar bag/block in cobalt blue */}
      <rect x="10" y="20" width="54" height="62" rx="14" fill="#1659e6" />
      <rect x="19" y="34" width="8" height="36" rx="4" fill="#ffa6c9" opacity="0.92" />
      <rect x="33" y="34" width="8" height="36" rx="4" fill="#ffa6c9" opacity="0.92" />
      <rect x="47" y="34" width="8" height="36" rx="4" fill="#ffa6c9" opacity="0.92" />
      <rect x="26" y="10" width="22" height="14" rx="6" fill="none" stroke="#1659e6" strokeWidth="4.5" />
      {/* Green verified pass card */}
      <rect x="52" y="46" width="48" height="36" rx="8" fill="#10b981" />
      <rect x="42" y="54" width="20" height="28" rx="4" fill="#141414" />
      <circle cx="72" cy="64" r="9" fill="#ffffff" opacity="0.28" />
      <path d="M68 64.5l3 3 6-6.5" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      {/* Sparkles */}
      <path d="M84 22l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#1659e6" />
      <path d="M100 18l4 8-4 8-4-8z" fill="#10b981" />
      <circle cx="72" cy="14" r="3" fill="none" stroke="#ffa6c9" strokeWidth="2.5" />
    </svg>
  );
}

function TasksArt() {
  return (
    <svg viewBox="0 0 112 96" className="wp2-art" aria-hidden="true">
      {/* Checklist glass/board */}
      <rect x="16" y="14" width="46" height="68" rx="10" fill="#ffffff" />
      <rect x="25" y="28" width="28" height="6" rx="3" fill="#141414" opacity="0.16" />
      <rect x="25" y="42" width="28" height="6" rx="3" fill="#141414" opacity="0.16" />
      <rect x="25" y="56" width="18" height="6" rx="3" fill="#141414" opacity="0.16" />
      {/* Green completed badge */}
      <circle cx="29" cy="31" r="6" fill="#22c55e" />
      <path d="M26.5 31l1.8 1.8 3.5-3.6" fill="none" stroke="#141414" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {/* Warm coral card overlapping */}
      <rect x="44" y="42" width="46" height="40" rx="9" fill="#ffffff" />
      <rect x="49" y="48" width="36" height="29" rx="5" fill="#f96a4b" />
      <circle cx="67" cy="62" r="9" fill="#facc15" />
      <path d="M63 62.5l3 3 5.5-6" fill="none" stroke="#141414" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      {/* Sparkles */}
      <path d="M84 14l2.8 7.5 7.5 2.8-7.5 2.8L84 34.6l-2.8-7.5-7.5-2.8 7.5-2.8z" fill="#22c55e" />
      <path d="M12 58l3.5 7-3.5 7-3.5-7z" fill="#f96a4b" />
      <circle cx="68" cy="24" r="3" fill="none" stroke="#facc15" strokeWidth="2.5" />
    </svg>
  );
}

function QualityArt() {
  return (
    <svg viewBox="0 0 112 96" className="wp2-art" aria-hidden="true">
      {/* Bold layered badge card (pink + yellow + white stripes like reference card) */}
      <rect x="12" y="20" width="84" height="58" rx="12" fill="#ffa6c9" />
      <rect x="12" y="34" width="84" height="10" fill="#141414" />
      <rect x="12" y="44" width="84" height="11" fill="#fde047" />
      {/* Diagonal crisp white gloss */}
      <path d="M40 20h14L30 78H16z" fill="#ffffff" opacity="0.88" />
      <path d="M62 20h8L46 78h-8z" fill="#ffffff" opacity="0.65" />
      {/* Blue award star/squiggle */}
      <path
        d="M22 65c8-10 14 6 20-4s12 8 18-3 10 4 16 1"
        fill="none"
        stroke="#1659e6"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Top star */}
      <path d="M84 12l2.6 6.2 6.6.6-5 4.3 1.5 6.5-5.7-3.5-5.7 3.5 1.5-6.5-5-4.3 6.6-.6z" fill="#fde047" />
    </svg>
  );
}

function PunctualityArt() {
  return (
    <svg viewBox="0 0 112 96" className="wp2-art" aria-hidden="true">
      {/* Bold clock body */}
      <circle cx="52" cy="52" r="32" fill="#141414" />
      <circle cx="52" cy="52" r="24" fill="#ffffff" />
      {/* Bells */}
      <path d="M24 26c4-6 12-7 16-3" fill="none" stroke="#fde047" strokeWidth="6" strokeLinecap="round" />
      <path d="M80 26c-4-6-12-7-16-3" fill="none" stroke="#fde047" strokeWidth="6" strokeLinecap="round" />
      {/* Hands */}
      <path d="M52 52V37" stroke="#141414" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M52 52l12 7" stroke="#1659e6" strokeWidth="4.5" strokeLinecap="round" />
      <circle cx="52" cy="52" r="4" fill="#ffa6c9" />
      {/* Sparkles */}
      <path d="M90 42l2.5 6.5 6.5 2.5-6.5 2.5L90 60l-2.5-6.5-6.5-2.5 6.5-2.5z" fill="#fde047" />
      <path d="M16 74l3.2 6-3.2 6-3.2-6z" fill="#ffa6c9" />
    </svg>
  );
}

export default function WorkPassportCard({
  snapshot,
  shareUrl = '',
  avatarUrl = '',
  locale = undefined,
  onBack = null,
  footerSlot = null,
  isPublicPage = false,
}) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrOpen, setQrOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shareNote, setShareNote] = useState('');
  const [expandedKey, setExpandedKey] = useState(null);

  useEffect(() => {
    let active = true;
    if (!shareUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(shareUrl, {
      width: 512,
      margin: 4,
      errorCorrectionLevel: 'L',
      color: { dark: '#000000', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [shareUrl]);

  if (!snapshot) return null;

  const tenureText = formatTenureShort(snapshot.joined, locale);
  const issuedText = formatIssued(snapshot.issued);
  const isVerified = hasVerifiedWorkPassport({
    presentDays: snapshot.presentDays,
    ratedDays: snapshot.ratedDays,
  });

  const displayRole = snapshot.role || snapshot.dept || 'Team Member';
  const showDeptSeparately =
    snapshot.dept &&
    snapshot.dept.toLowerCase() !== displayRole.toLowerCase() &&
    snapshot.dept.toLowerCase() !== 'general';

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = shareUrl;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        // ignore copy errors
      }
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    const shareText = formatPassportShareText(snapshot, shareUrl);
    if (typeof navigator !== 'undefined' && navigator.share) {
      // Try attaching the worker's face photo so the share sheet shows them instead of a logo
      if (avatarUrl && typeof navigator.canShare === 'function') {
        try {
          const resp = await fetch(avatarUrl);
          const blob = await resp.blob();
          if (blob && blob.type.startsWith('image/')) {
            const ext = blob.type.includes('png') ? 'png' : 'jpg';
            const fileName = `${String(snapshot.name || 'profile')
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')}.${ext}`;
            const file = new File([blob], fileName, { type: blob.type });
            const filePayload = {
              title: `${snapshot.name} — Work Passport`,
              text: shareText,
              url: shareUrl || undefined,
              files: [file],
            };
            if (navigator.canShare(filePayload)) {
              await navigator.share(filePayload);
              return;
            }
          }
        } catch (err) {
          if (err?.name === 'AbortError') return;
        }
      }
      try {
        await navigator.share({
          title: `${snapshot.name} — Work Passport`,
          text: shareText,
          url: shareUrl || undefined,
        });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    await handleCopyLink();
    setShareNote('Link copied — paste to share');
    window.setTimeout(() => setShareNote(''), 2200);
  };

  const hasReviews = snapshot.qualityPct !== null && snapshot.qualityPct !== undefined;
  const qualityRating = getQualityStarRating(snapshot.qualityPct);
  const reliability = getReliabilityInfo(snapshot.punctualityPct, snapshot.attendancePct);

  const cards = [
    {
      key: 'attendance',
      label: 'Attendance',
      display: snapshot.attendancePct !== null ? `${snapshot.attendancePct}%` : '—',
      unit: '',
      isText: false,
      status: getStatusText(snapshot.attendancePct),
      detail: `${snapshot.presentDays} total ${snapshot.presentDays === 1 ? 'day' : 'days'} worked`,
      theme: 'is-white',
      Art: AttendanceArt,
    },
    {
      key: 'first_try',
      label: 'First-Try',
      display: hasReviews ? `${snapshot.qualityPct}%` : '—',
      unit: '',
      isText: false,
      status: hasReviews ? 'Approved 1st try' : 'No reviews yet',
      detail: hasReviews
        ? `${snapshot.qualityPct}% of reviewed tasks passed manager review on the first try without redos.`
        : 'Tracks how often completed work is approved by a manager on the first try.',
      theme: 'is-black',
      Art: TasksArt,
    },
    {
      key: 'quality',
      label: 'Quality',
      display: qualityRating.toFixed(1),
      unit: '/ 5',
      isText: false,
      status: getQualityLabel(qualityRating, hasReviews),
      detail:
        snapshot.tasksPct !== null
          ? `Starts at 5.0 and only drops when work needs redos. Daily checklists: ${snapshot.tasksPct}% done.`
          : 'Starts at 5.0 by default and only drops when reviewed work quality gets worse.',
      theme: 'is-blue',
      Art: QualityArt,
    },
    {
      key: 'reliability',
      label: 'Reliability',
      display: reliability.label,
      unit: '',
      isText: true,
      status: reliability.sub,
      detail: reliability.detail,
      theme: 'is-emerald',
      Art: PunctualityArt,
    },
  ];

  return (
    <div className={`wp2-screen ${isPublicPage ? 'is-public' : ''}`}>
      {/* Sticky Top Header matching the bold reference layout */}
      <header className="wp2-topbar no-print">
        <div className="wp2-topbar-left">
          {!isPublicPage && onBack && (
            <button
              type="button"
              className="wp2-nav-circle is-blue"
              onClick={onBack}
              aria-label="Back"
            >
              <ChevronLeft size={20} strokeWidth={2.8} />
            </button>
          )}
          <h1 className="wp2-page-title">Work Passport</h1>
        </div>

        <div className="wp2-topbar-actions">
          {!isPublicPage && (
            <button
              type="button"
              className="wp2-nav-circle is-light"
              onClick={() => setQrOpen(true)}
              aria-label="Show QR code and copy link"
              title="QR code & copy link"
            >
              <QrCode size={18} strokeWidth={2.5} />
            </button>
          )}
          <button
            type="button"
            className="wp2-nav-circle is-blue"
            onClick={handleShare}
            aria-label="Share Work Passport"
            title="Share passport"
          >
            <Share2 size={17} strokeWidth={2.5} />
          </button>
        </div>
      </header>

      {shareNote && (
        <div className="wp2-toast no-print" role="status">
          <Check size={14} strokeWidth={3} />
          <span>{shareNote}</span>
        </div>
      )}

      {/* Scrollable full-bleed content */}
      <div className="wp2-scroll">
        {/* Compact Identity Header */}
        <section className="wp2-identity" aria-label={`${snapshot.name} identity`}>
          <div className="wp2-avatar-wrap">
            <div className="wp2-avatar">
              {avatarUrl ? (
                <img src={avatarUrl} alt={snapshot.name} />
              ) : (
                <span>{snapshot.name.charAt(0).toUpperCase()}</span>
              )}
            </div>
            {isVerified && <VerifiedBadge size={20} className="wp-avatar-verified" />}
          </div>
          <div className="wp2-id-info">
            <div className="wp2-name">{snapshot.name}</div>
            <div className="wp2-role">
              {displayRole}
              {showDeptSeparately ? ` · ${snapshot.dept}` : ''}
            </div>
            <div className="wp2-meta-row">
              {snapshot.org && (
                <span className="wp2-meta-chip">
                  <Building2 size={11} />
                  <span>{snapshot.org}</span>
                </span>
              )}
              {tenureText && (
                <span className="wp2-meta-chip">
                  <Calendar size={11} />
                  <span>{tenureText}</span>
                </span>
              )}
            </div>
          </div>

          <div
            className="wp2-overall-pill w-num"
            aria-label={`Quality rating ${qualityRating.toFixed(1)} out of 5`}
          >
            <span className="wp2-overall-rating">
              <Star size={14} fill="#fde047" color="#f59e0b" />
              <span>{qualityRating.toFixed(1)}</span>
            </span>
          </div>
        </section>

        {/* Bold 2×2 Colored Metric Grid */}
        <div className="wp2-cards-grid">
          {cards.map(({ key, label, display, unit, isText, status, theme, Art }) => {
            const isOpen = expandedKey === key;
            return (
              <button
                key={key}
                type="button"
                className={`wp2-metric-card ${theme} ${isOpen ? 'is-selected' : ''}`}
                onClick={() => setExpandedKey((prev) => (prev === key ? null : key))}
                aria-expanded={isOpen}
              >
                <div className="wp2-tile-top">
                  <div className="wp2-art-wrap">
                    <Art />
                  </div>
                  <span className="wp2-metric-arrow" aria-hidden="true">
                    <ChevronRight
                      size={15}
                      strokeWidth={2.9}
                      style={isOpen ? { transform: 'rotate(90deg)' } : undefined}
                    />
                  </span>
                </div>
                <div className="wp2-tile-bottom">
                  <div className="wp2-metric-label">{label}</div>
                  <div className={`wp2-metric-value w-num ${isText ? 'is-text' : ''}`}>
                    {display}
                    {unit && <span className="wp2-metric-unit">{unit}</span>}
                  </div>
                  <div className="wp2-metric-status">{status}</div>
                </div>
              </button>
            );
          })}
        </div>

        {expandedKey && (() => {
          const activeCard = cards.find((c) => c.key === expandedKey);
          if (!activeCard) return null;
          return (
            <div className={`wp2-detail-strip ${activeCard.theme}`} role="status">
              <div className="wp2-detail-strip-text">
                <strong>{activeCard.label}:</strong> {activeCard.detail}
              </div>
              <button
                type="button"
                className="wp2-detail-strip-close"
                onClick={() => setExpandedKey(null)}
                aria-label="Close detail"
              >
                <X size={15} strokeWidth={2.6} />
              </button>
            </div>
          );
        })()}

        {/* Footer metadata + optional owner controls (hidden on clean public link view) */}
        {!isPublicPage && (
          <div className="wp2-footer-meta">
            <div className="wp2-id-tag w-num">
              <ShieldCheck size={13} strokeWidth={2.5} />
              <span>ID: {snapshot.ref}</span>
              {issuedText && <span>· Updated {issuedText}</span>}
            </div>
            <p className="wp2-privacy-copy">
              Verified from QR check-ins, daily tasks &amp; manager reviews on Churmuri Task. No
              private checklists or photos included.
            </p>
          </div>
        )}

        {!isPublicPage && footerSlot && (
          <div className="wp2-footer-slot no-print">{footerSlot}</div>
        )}
      </div>

      {/* QR Code & Copy Link Modal (owner view only) */}
      {!isPublicPage && qrOpen && (
        <div
          className="wp-qr-zoom-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Work Passport QR and Link"
          onClick={() => setQrOpen(false)}
        >
          <div className="wp-qr-zoom-card" onClick={(e) => e.stopPropagation()}>
            <div className="wp-qr-zoom-head">
              <div>
                <div className="wp-qr-zoom-name">{snapshot.name}</div>
                <div className="wp-qr-zoom-role">{displayRole}</div>
              </div>
              <button
                type="button"
                className="w-icon-btn"
                onClick={() => setQrOpen(false)}
                aria-label="Close QR"
              >
                <X size={20} />
              </button>
            </div>

            {qrDataUrl && (
              <div className="wp-qr-zoom-frame">
                <img src={qrDataUrl} alt={`Verification QR for ${snapshot.name}`} />
              </div>
            )}

            <button
              type="button"
              className={`wp2-qr-copy-btn ${copied ? 'is-copied' : ''}`}
              onClick={handleCopyLink}
              disabled={!shareUrl}
            >
              {copied ? <Check size={16} strokeWidth={2.8} /> : <Copy size={16} strokeWidth={2.5} />}
              <span>{copied ? 'Link copied!' : 'Copy passport link'}</span>
            </button>

            <div className="wp-qr-zoom-foot w-num">ID: {snapshot.ref} · Churmuri Task</div>
          </div>
        </div>
      )}
    </div>
  );
}
