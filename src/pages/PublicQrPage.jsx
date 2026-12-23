import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { RefreshCw, Maximize2, Minimize2, Building2, Clock, Check } from 'lucide-react';
import { todayKey } from '../lib/api.js';
import { supabase } from '../lib/supabase.js';
import {
  QR_ROTATION_SECONDS,
  getRotationSlot,
  getSecondsUntilNextRotation,
  getDailyCode6,
  getDailyQrPayload,
} from '../lib/attendance.js';
import { applyThemeColor, TAB_THEME_COLORS } from '../lib/themeColor.js';

function sanitizeDisplayText(raw, fallback, maxLen = 64) {
  const clean = String(raw || '').trim();
  if (!clean) return fallback;
  return clean.slice(0, maxLen);
}

export default function PublicQrPage({ routeOutletId = '' }) {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const rawOutletId = routeOutletId || params.outletId || searchParams.get('outlet') || 'main';
  const outletId = /^[a-zA-Z0-9_-]{1,80}$/.test(rawOutletId) ? rawOutletId : 'main';

  const paramOutletName = sanitizeDisplayText(searchParams.get('name'), 'Main Branch', 64);
  const paramOrgName = sanitizeDisplayText(searchParams.get('org'), 'Churmuri Task', 64);

  const [outletName, setOutletName] = useState(paramOutletName);
  const [orgName, setOrgName] = useState(paramOrgName);
  const [tick, setTick] = useState(() => Date.now());
  const [qrUrl, setQrUrl] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    applyThemeColor(TAB_THEME_COLORS.tasks);
    document.title = `${outletName} — Attendance QR`;
  }, [outletName]);

  // Best-effort refresh of branch/org name if readable without auth (e.g. local mode or public policy)
  useEffect(() => {
    if (!outletId || outletId === 'main') return;
    let active = true;
    supabase
      .from('outlets')
      .select('name, restaurant_id')
      .eq('id', outletId)
      .maybeSingle()
      .then(({ data }) => {
        if (!active || !data) return;
        if (data.name) setOutletName(data.name);
        if (data.restaurant_id) {
          supabase
            .from('restaurants')
            .select('name')
            .eq('id', data.restaurant_id)
            .maybeSingle()
            .then(({ data: org }) => {
              if (active && org?.name) setOrgName(org.name);
            })
            .catch(() => {});
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [outletId]);

  // Update timer smoothly every 500ms so rotation bar and clock stay crisp
  useEffect(() => {
    const id = window.setInterval(() => setTick(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const today = useMemo(() => todayKey(), [tick]);
  const slot = getRotationSlot(tick);
  const secondsLeft = getSecondsUntilNextRotation(tick);
  const code6 = useMemo(() => getDailyCode6(outletId, today, slot), [outletId, today, slot]);
  const qrPayload = useMemo(() => getDailyQrPayload(outletId, today, slot), [outletId, today, slot]);

  useEffect(() => {
    QRCode.toDataURL(qrPayload, {
      width: 520,
      margin: 2,
      color: { dark: '#141414', light: '#ffffff' },
    })
      .then((url) => setQrUrl(url))
      .catch(() => setQrUrl(''));
  }, [qrPayload]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      // ignore if browser blocks fullscreen
    }
  };

  const nowDate = new Date(tick);
  const timeLabel = nowDate.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });
  const dateLabel = nowDate.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const isUrgent = secondsLeft <= 3;

  return (
    <div className="pqr-shell">
      <header className="pqr-header">
        <div className="pqr-brand">
          <div className="pqr-brand-mark" aria-hidden="true">
            <Check size={18} strokeWidth={3.2} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="pqr-org">{orgName}</div>
            <div className="pqr-branch">
              <Building2 size={13} />
              <span>{outletName}</span>
            </div>
          </div>
        </div>

        <div className="pqr-header-right">
          <div className="pqr-clock w-num">
            <Clock size={14} />
            <span>{timeLabel}</span>
          </div>
          <button
            type="button"
            className="pqr-fs-btn"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen display'}
          >
            {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          </button>
        </div>
      </header>

      <main className="pqr-main">
        <div className="pqr-card">
          <div className="pqr-kicker">Attendance Check-In &amp; Lunch Return</div>
          <h1 className="pqr-title">Scan with your phone</h1>
          <p className="pqr-sub w-num">{dateLabel}</p>

          <div className="pqr-qr-box">
            {qrUrl ? (
              <img
                src={qrUrl}
                alt={`Live attendance QR code for ${outletName}`}
                className="pqr-qr-img"
              />
            ) : (
              <div className="pqr-qr-loading">
                <RefreshCw size={28} />
              </div>
            )}
          </div>

          <div className="pqr-progress-track" aria-hidden="true">
            <div
              className={`pqr-progress-fill ${isUrgent ? 'is-urgent' : ''}`}
              style={{ width: `${(secondsLeft / QR_ROTATION_SECONDS) * 100}%` }}
            />
          </div>

          <div className={`pqr-countdown w-num ${isUrgent ? 'is-urgent' : ''}`}>
            <RefreshCw size={14} />
            <span>Refreshing in {secondsLeft}s</span>
          </div>

          <div className="pqr-backup">
            <div className="pqr-backup-label">6-digit backup code</div>
            <div className="pqr-backup-code w-num">{code6}</div>
          </div>

          <p className="pqr-foot">
            Auto-rotates every {QR_ROTATION_SECONDS} seconds · screenshots expire automatically.
          </p>
        </div>
      </main>
    </div>
  );
}
