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
} from 'lucide-react';
import { formatTenureShort } from '../lib/workPassport.js';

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

  useEffect(() => {
    let active = true;
    if (!shareUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(shareUrl, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f1c18', light: '#ffffff' },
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

  const metrics = [
    {
      key: 'attendance',
      label: 'Attendance',
      value: snapshot.attendancePct,
      icon: CalendarCheck2,
      color: '#16a34a',
    },
    {
      key: 'tasks',
      label: 'Tasks done',
      value: snapshot.tasksPct,
      icon: ClipboardCheck,
      color: '#0f766e',
    },
    {
      key: 'punctuality',
      label: 'On time',
      value: snapshot.punctualityPct,
      icon: Clock,
      color: '#2563eb',
    },
    {
      key: 'quality',
      label: 'Quality',
      value: snapshot.qualityPct,
      icon: Award,
      color: '#d97706',
    },
  ];

  return (
    <article className="wp-card" aria-label={`${snapshot.name} Verified Work Passport`}>
      {/* Header Seal */}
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
          <span>Verified</span>
        </span>
      </div>

      {/* Identity Block */}
      <div className="wp-identity">
        <div className="wp-avatar">
          {avatarUrl ? (
            <img src={avatarUrl} alt={snapshot.name} />
          ) : (
            <span>{snapshot.name.charAt(0).toUpperCase()}</span>
          )}
        </div>
        <div className="wp-id-body">
          <h3 className="wp-name">{snapshot.name}</h3>
          <div className="wp-role">
            {snapshot.role}
            {snapshot.dept && snapshot.dept !== snapshot.role ? ` · ${snapshot.dept}` : ''}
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
          <Briefcase size={13} strokeWidth={2.4} />
          <span>Open to work</span>
        </div>
      )}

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

      {/* 4 Verified Proof Pillars */}
      <div className="wp-metrics-grid w-num">
        {metrics.map((m) => {
          const Icon = m.icon;
          return (
            <div key={m.key} className="wp-metric-tile">
              <div className="wp-metric-top">
                <Icon size={13} style={{ color: m.color }} />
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

      {/* Verification QR Footer */}
      <div className="wp-footer">
        <div className="wp-footer-text">
          <div className="wp-ref w-num">ID: {snapshot.ref}</div>
          {issuedText && <div className="wp-issued">Updated {issuedText}</div>}
          <p className="wp-privacy-note">
            Based on QR check-ins, daily task completions &amp; manager reviews on Churmuri Task.
            Private checklists and photos are never shared.
          </p>
        </div>
        {qrDataUrl && (
          <div className="wp-qr-box">
            <img src={qrDataUrl} alt={`Verification QR for ${snapshot.name}`} />
          </div>
        )}
      </div>
    </article>
  );
}
