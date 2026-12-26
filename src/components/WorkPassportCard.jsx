import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  ShieldCheck,
  Star,
  CalendarCheck2,
  ClipboardCheck,
  Clock,
  Award,
  Briefcase,
  Building2,
  Maximize2,
  X,
} from 'lucide-react';
import { formatTenureShort, hasVerifiedWorkPassport } from '../lib/workPassport.js';
import VerifiedBadge from './VerifiedBadge.jsx';

function getTone(score) {
  if (score === null || score === undefined) return 'neutral';
  if (score >= 80) return 'good';
  if (score >= 45) return 'warn';
  return 'bad';
}

function getToneLabel(tone) {
  if (tone === 'good') return 'Good';
  if (tone === 'warn') return 'Okay';
  if (tone === 'bad') return 'Needs work';
  return 'Building history';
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

export default function WorkPassportCard({
  snapshot,
  shareUrl = '',
  avatarUrl = '',
  locale = undefined,
}) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrZoomOpen, setQrZoomOpen] = useState(false);

  useEffect(() => {
    let active = true;
    if (!shareUrl) {
      setQrDataUrl('');
      return;
    }
    // Use errorCorrectionLevel 'L', full quiet zone margin 4, and high resolution
    // so phone cameras, Google Lens, and WhatsApp scanners lock on immediately.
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

  const tone = getTone(snapshot.score);
  const tenureText = formatTenureShort(snapshot.joined, locale);
  const isBuildingHistory = snapshot.ratedDays < 14;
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

  const metrics = [
    {
      key: 'attendance',
      label: 'Attendance',
      value: snapshot.attendancePct,
      icon: CalendarCheck2,
      color: '#059669',
      toneClass: 'is-attendance',
    },
    {
      key: 'tasks',
      label: 'Tasks done',
      value: snapshot.tasksPct,
      icon: ClipboardCheck,
      color: '#0f766e',
      toneClass: 'is-tasks',
    },
    {
      key: 'punctuality',
      label: 'On time',
      value: snapshot.punctualityPct,
      icon: Clock,
      color: '#1d4ed8',
      toneClass: 'is-punctuality',
    },
    {
      key: 'quality',
      label: 'Quality',
      value: snapshot.qualityPct,
      icon: Award,
      color: '#d97706',
      toneClass: 'is-quality',
    },
  ];

  return (
    <>
      <article className="wp-card" aria-label={`${snapshot.name} Verified Work Passport`}>
        {/* Executive Colored Header + Identity */}
        <div className="wp-hero-band">
          <div className="wp-card-head">
            <div className="wp-brand">
              <span className="wp-brand-mark" aria-hidden="true">
                C
              </span>
              <div>
                <div className="wp-brand-name">CHURMURI TASK</div>
                <div className="wp-brand-sub">Verified Work Passport</div>
              </div>
            </div>
            <span className="wp-seal">
              <ShieldCheck size={13} strokeWidth={2.6} />
              <span>{isVerified ? 'Verified' : 'Starter'}</span>
            </span>
          </div>

          <div className="wp-identity">
            <div className="wp-avatar-wrap">
              <div className="wp-avatar">
                {avatarUrl ? (
                  <img src={avatarUrl} alt={snapshot.name} />
                ) : (
                  <span>{snapshot.name.charAt(0).toUpperCase()}</span>
                )}
              </div>
              {isVerified && (
                <VerifiedBadge size={21} className="wp-avatar-verified" />
              )}
            </div>
            <div className="wp-id-body">
              <h3 className="wp-name">
                <span>{snapshot.name}</span>
              </h3>
              <div className="wp-role">
                {displayRole}
                {showDeptSeparately ? ` · ${snapshot.dept}` : ''}
              </div>
              <div className="wp-meta-row">
                {snapshot.org && (
                  <span className="wp-meta-chip">
                    <Building2 size={11} />
                    <span>{snapshot.org}</span>
                  </span>
                )}
                {tenureText && <span className="wp-meta-text">{tenureText}</span>}
              </div>
            </div>
          </div>

          {snapshot.openToWork && (
            <div className="wp-open-banner">
              <Briefcase size={13} strokeWidth={2.5} />
              <span>Open to work</span>
            </div>
          )}
        </div>

        <div className="wp-body">
          {/* Overall Verified Score */}
          <div className={`wp-score-hero is-${tone}`}>
            <div>
              <div className="wp-score-kicker">30-day verified score</div>
              <div className="wp-score-tier">
                <span>{getToneLabel(tone)}</span>
                {isBuildingHistory && (
                  <span className="wp-history-note">· Building history</span>
                )}
              </div>
              <div className="wp-score-sub w-num">
                {snapshot.ratedDays} {snapshot.ratedDays === 1 ? 'day' : 'days'} rated ·{' '}
                {snapshot.presentDays} total {snapshot.presentDays === 1 ? 'day' : 'days'} worked
              </div>
            </div>
            <div className="wp-score-right w-num">
              {snapshot.score !== null ? (
                <>
                  <div className="wp-score-big">
                    {snapshot.score}
                    <small>/100</small>
                  </div>
                  {snapshot.stars !== null && (
                    <div className="wp-star-chip">
                      <Star size={12} fill="#f59e0b" color="#d97706" />
                      <span>{snapshot.stars.toFixed(1)}</span>
                    </div>
                  )}
                </>
              ) : (
                <div className="wp-score-big is-empty">—</div>
              )}
            </div>
          </div>

          {/* 4 Color-Coded Verified Proof Boxes */}
          <div className="wp-metrics-grid w-num">
            {metrics.map((m) => {
              const Icon = m.icon;
              return (
                <div key={m.key} className={`wp-metric-tile ${m.toneClass}`}>
                  <div className="wp-metric-top">
                    <span className="wp-metric-ico" style={{ background: m.color }}>
                      <Icon size={12} color="#ffffff" strokeWidth={2.6} />
                    </span>
                    <span>{m.label}</span>
                  </div>
                  <div className="wp-metric-val">
                    {m.value !== null ? `${m.value}%` : '—'}
                  </div>
                  <div className="wp-metric-track">
                    <div
                      className="wp-metric-fill"
                      style={{
                        width: `${m.value !== null ? Math.max(4, m.value) : 0}%`,
                        background: m.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Dedicated High-Contrast Scannable QR Verification Block */}
          <div className="wp-qr-panel">
            {qrDataUrl && (
              <button
                type="button"
                className="wp-qr-box"
                onClick={() => setQrZoomOpen(true)}
                aria-label="Enlarge QR code to scan"
                title="Tap to enlarge QR code"
              >
                <img src={qrDataUrl} alt={`Verification QR for ${snapshot.name}`} />
                <span className="wp-qr-zoom-hint no-print">
                  <Maximize2 size={10} />
                  <span>Tap to enlarge</span>
                </span>
              </button>
            )}
            <div className="wp-footer-text">
              <div className="wp-qr-title">Scan to verify passport</div>
              <div className="wp-ref w-num">ID: {snapshot.ref}</div>
              {issuedText && <div className="wp-issued">Updated {issuedText}</div>}
              <p className="wp-privacy-note">
                Built from QR check-ins, daily task completions &amp; manager reviews on Churmuri
                Task. No private checklists or photos included.
              </p>
            </div>
          </div>
        </div>
      </article>

      {/* Full-Screen High-Contrast QR Zoom Modal for Effortless Scanning */}
      {qrZoomOpen && qrDataUrl && (
        <div
          className="wp-qr-zoom-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Scannable Work Passport QR"
          onClick={() => setQrZoomOpen(false)}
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
                onClick={() => setQrZoomOpen(false)}
                aria-label="Close QR"
              >
                <X size={20} />
              </button>
            </div>
            <div className="wp-qr-zoom-frame">
              <img src={qrDataUrl} alt={`Large scannable QR for ${snapshot.name}`} />
            </div>
            <div className="wp-qr-zoom-foot w-num">ID: {snapshot.ref} · Churmuri Task</div>
          </div>
        </div>
      )}
    </>
  );
}
