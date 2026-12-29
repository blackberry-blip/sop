import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  RefreshCw,
  Maximize2,
  Minimize2,
  Building2,
  Clock,
  QrCode,
  Download,
  Share,
  PlusSquare,
  WifiOff,
  X,
} from 'lucide-react';
import { useOutletQr } from '../lib/useOutletQr.js';
import { supabase } from '../lib/supabase.js';
import {
  QR_ROTATION_SECONDS,
  getSecondsUntilNextRotation,
} from '../lib/attendance.js';
import { applyThemeColor } from '../lib/themeColor.js';

const QR_KIOSK_URL_KEY = 'churmuri_qr_kiosk_url_v1';
const QR_THEME_COLOR = '#0f1c18';

function sanitizeDisplayText(raw, fallback, maxLen = 64) {
  const clean = String(raw || '').trim();
  if (!clean) return fallback;
  return clean.slice(0, maxLen);
}

function detectPwaEnv() {
  if (typeof window === 'undefined') {
    return { isStandalone: false, isIOS: false, isIosSafari: false };
  }
  const ua = String(navigator.userAgent || '');
  const isIOS =
    /iphone|ipad|ipod/i.test(ua) ||
    (/macintosh/i.test(ua) && Number(navigator.maxTouchPoints || 0) > 1);
  const isIosOtherBrowser = isIOS && /crios|fxios|edgios|opios|duckduckgo/i.test(ua);
  const isIosSafari = isIOS && !isIosOtherBrowser;
  const isStandalone =
    Boolean(window.matchMedia?.('(display-mode: standalone)').matches) ||
    navigator.standalone === true;
  return { isStandalone, isIOS, isIosSafari };
}

function buildShortQrName(outletName) {
  const clean = String(outletName || '').trim();
  if (!clean) return 'Attend QR';
  if (clean.length <= 12) return clean;
  return 'Attend QR';
}

function getSavedKioskUrl() {
  try {
    const saved = localStorage.getItem(QR_KIOSK_URL_KEY) || '';
    if (saved && /^\/qr\/[^/?#]+/.test(saved)) return saved;
    return '';
  } catch {
    return '';
  }
}

export default function PublicQrPage({ routeOutletId = '' }) {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const rawOutletId = routeOutletId || params.outletId || searchParams.get('outlet') || '';
  const hasExplicitOutlet = Boolean(rawOutletId && /^[a-zA-Z0-9_-]{1,80}$/.test(rawOutletId));
  const outletId = hasExplicitOutlet ? rawOutletId : '';
  const displayKeyParam = searchParams.get('key') || null;

  const paramOutletName = sanitizeDisplayText(searchParams.get('name'), 'Main Branch', 64);
  const paramOrgName = sanitizeDisplayText(searchParams.get('org'), 'Churmuri Task', 64);

  const [outletName, setOutletName] = useState(paramOutletName);
  const [orgName, setOrgName] = useState(paramOrgName);
  const [tick, setTick] = useState(() => Date.now());
  const [qrUrl, setQrUrl] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pwaEnv, setPwaEnv] = useState(() => detectPwaEnv());
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [missingSavedUrl, setMissingSavedUrl] = useState(false);

  // Remember this exact QR URL and redirect bare /qr launches straight back to it
  useEffect(() => {
    if (hasExplicitOutlet) {
      setMissingSavedUrl(false);
      try {
        const target = `${window.location.pathname}${window.location.search}`;
        if (/^\/qr\/[^/?#]+/.test(target)) {
          localStorage.setItem(QR_KIOSK_URL_KEY, target);
        }
      } catch {
        // ignore storage errors
      }
      return;
    }
    const saved = getSavedKioskUrl();
    if (saved) {
      navigate(saved, { replace: true });
    } else {
      setMissingSavedUrl(true);
    }
  }, [hasExplicitOutlet, navigate, displayKeyParam]);

  // Configure dedicated standalone QR PWA manifest pointing directly to this branch QR URL
  useEffect(() => {
    applyThemeColor(QR_THEME_COLOR);
    const titleText = hasExplicitOutlet ? `${outletName} — Attendance QR` : 'Attendance QR';
    document.title = titleText;

    const appleIcon =
      document.getElementById('app-apple-icon') ||
      document.querySelector('link[rel="apple-touch-icon"]');
    if (appleIcon) appleIcon.setAttribute('href', '/qr-apple-touch-icon.png');

    const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (appleTitle) appleTitle.setAttribute('content', buildShortQrName(outletName));

    if (!hasExplicitOutlet) return undefined;

    const origin = window.location.origin;
    const startUrl = `${origin}${window.location.pathname}${window.location.search}`;
    const manifestObj = {
      name: `${outletName} — Attendance QR`,
      short_name: buildShortQrName(outletName),
      description: `Live attendance QR check-in and lunch return display for ${outletName}.`,
      id: `${origin}/qr/${encodeURIComponent(outletId)}`,
      start_url: startUrl,
      scope: `${origin}/qr/`,
      display: 'standalone',
      orientation: 'any',
      background_color: '#f4f4f2',
      theme_color: QR_THEME_COLOR,
      icons: [
        {
          src: `${origin}/qr-icon-192.png`,
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: `${origin}/qr-icon-512.png`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: `${origin}/qr-icon-maskable-512.png`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    };

    const encoded = `data:application/manifest+json;charset=utf-8,${encodeURIComponent(
      JSON.stringify(manifestObj)
    )}`;
    const linkEl =
      document.getElementById('app-manifest-link') ||
      document.querySelector('link[rel="manifest"]');
    if (linkEl) {
      linkEl.setAttribute('href', encoded);
    }
    return undefined;
  }, [hasExplicitOutlet, outletId, outletName, displayKeyParam]);

  // Listen for native PWA install prompt & installed events
  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    const onInstalled = () => {
      setDeferredPrompt(null);
      setPwaEnv((prev) => ({ ...prev, isStandalone: true }));
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // Track online/offline state for kiosk reliability
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!showIosGuide) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setShowIosGuide(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showIosGuide]);

  // Best-effort refresh of branch/org name if readable without auth
  useEffect(() => {
    if (!outletId || outletId === 'main') return undefined;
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

  const secondsLeft = getSecondsUntilNextRotation(tick);
  const { code6, qrPayload } = useOutletQr(outletId, displayKeyParam);

  useEffect(() => {
    if (!hasExplicitOutlet || !qrPayload) {
      setQrUrl('');
      return;
    }
    QRCode.toDataURL(qrPayload, {
      width: 960,
      margin: 2,
      color: { dark: '#141414', light: '#ffffff' },
    })
      .then((url) => setQrUrl(url))
      .catch(() => setQrUrl(''));
  }, [hasExplicitOutlet, qrPayload]);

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

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      try {
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
          setDeferredPrompt(null);
        }
      } catch {
        setDeferredPrompt(null);
      }
      return;
    }
    if (pwaEnv.isIOS) {
      setShowIosGuide(true);
    }
  };

  const showInstallBtn = !pwaEnv.isStandalone && (Boolean(deferredPrompt) || pwaEnv.isIOS);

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
    <div className={`pqr-shell ${pwaEnv.isStandalone ? 'is-standalone' : ''}`}>
      <header className="pqr-header pqr-chrome-only">
        <div className="pqr-brand">
          <div className="pqr-brand-mark pqr-brand-mark-qr" aria-hidden="true">
            <QrCode size={19} strokeWidth={2.3} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="pqr-org">{orgName}</div>
            <div className="pqr-branch">
              <Building2 size={13} />
              <span>{hasExplicitOutlet ? outletName : 'Attendance QR App'}</span>
            </div>
          </div>
        </div>

        <div className="pqr-header-right">
          {showInstallBtn && hasExplicitOutlet && (
            <button
              type="button"
              className="pqr-install-btn"
              onClick={handleInstallClick}
              aria-label="Install Attendance QR app"
            >
              {deferredPrompt ? <Download size={15} /> : <Share size={15} />}
              <span>Install QR App</span>
            </button>
          )}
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
        {missingSavedUrl ? (
          <div className="pqr-card pqr-empty-card">
            <div className="pqr-empty-icon" aria-hidden="true">
              <QrCode size={30} />
            </div>
            <h1 className="pqr-title">Link a branch QR first</h1>
            <p className="pqr-foot">
              Open your branch&apos;s public QR link from the Manager app (Attendance QR → Copy link)
              on this device once. After that, this Attendance QR app will always launch directly
              to that branch&apos;s live code.
            </p>
          </div>
        ) : (
          <div className="pqr-card pqr-split-card">
            {!isOnline && (
              <div className="pqr-offline-pill" role="status">
                <WifiOff size={14} />
                <span>Offline — reconnect Wi-Fi to refresh live code</span>
              </div>
            )}

            <div className="pqr-qr-pane">
              <div className="pqr-kicker pqr-chrome-only">
                Attendance Check-In &amp; Lunch Return
              </div>
              <h1 className="pqr-title pqr-chrome-only">Scan with your phone</h1>
              <p className="pqr-sub w-num pqr-chrome-only">{dateLabel}</p>

              <div className="pqr-qr-box">
                {qrUrl ? (
                  <img
                    src={qrUrl}
                    alt={`Live attendance QR code for ${outletName}`}
                    className="pqr-qr-img"
                  />
                ) : (
                  <div className="pqr-qr-loading">
                    <RefreshCw size={36} />
                  </div>
                )}
              </div>
            </div>

            <div className="pqr-info-pane">
              <div className="pqr-progress-track pqr-chrome-only" aria-hidden="true">
                <div
                  className={`pqr-progress-fill ${isUrgent ? 'is-urgent' : ''}`}
                  style={{ width: `${(secondsLeft / QR_ROTATION_SECONDS) * 100}%` }}
                />
              </div>

              <div className={`pqr-countdown w-num pqr-chrome-only ${isUrgent ? 'is-urgent' : ''}`}>
                <RefreshCw size={14} />
                <span>Refreshing in {secondsLeft}s</span>
              </div>

              <div className="pqr-backup">
                <div className="pqr-backup-label pqr-chrome-only">6-digit backup code</div>
                <div className="pqr-backup-code w-num" aria-label={`Backup code ${code6 || ''}`}>
                  {code6 || '------'}
                </div>
              </div>

              <p className="pqr-foot pqr-chrome-only">
                Auto-rotates every {QR_ROTATION_SECONDS} seconds · screenshots expire automatically.
              </p>
            </div>
          </div>
        )}
      </main>

      {showInstallBtn && hasExplicitOutlet && (
        <button
          type="button"
          className="pqr-fab-install"
          onClick={handleInstallClick}
          aria-label="Install Attendance QR app"
        >
          {deferredPrompt ? <Download size={15} /> : <Share size={15} />}
          <span>Install QR App</span>
        </button>
      )}

      {showIosGuide && (
        <div
          className="w-modal-backdrop"
          onClick={() => setShowIosGuide(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Add Attendance QR to iPhone Home Screen"
        >
          <div
            className="w-modal-sheet pwa-ios-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-modal-head">
              <div>
                <h2 className="w-modal-title">Install Attendance QR</h2>
                <div className="w-modal-sub">
                  Opens directly to {outletName}&apos;s live QR code
                </div>
              </div>
              <button
                type="button"
                className="w-icon-btn"
                onClick={() => setShowIosGuide(false)}
                aria-label="Close"
              >
                <X size={22} />
              </button>
            </div>

            {!pwaEnv.isIosSafari && (
              <div className="pwa-ios-warn">
                Open this QR link in <strong>Safari</strong> if you don&apos;t see &ldquo;Add to
                Home Screen&rdquo; in this browser.
              </div>
            )}

            <ol className="pwa-ios-steps">
              <li>
                <span className="pwa-ios-step-icon" aria-hidden="true">
                  <Share size={17} />
                </span>
                <div>
                  <strong>1. Tap Share</strong>
                  <span>Tap the Share icon in Safari&apos;s toolbar.</span>
                </div>
              </li>
              <li>
                <span className="pwa-ios-step-icon" aria-hidden="true">
                  <PlusSquare size={17} />
                </span>
                <div>
                  <strong>2. Add to Home Screen</strong>
                  <span>
                    Scroll down, tap &ldquo;Add to Home Screen&rdquo;, then tap{' '}
                    <strong>Add</strong>.
                  </span>
                </div>
              </li>
              <li>
                <span className="pwa-ios-step-icon" aria-hidden="true">
                  <QrCode size={17} />
                </span>
                <div>
                  <strong>3. Launch anytime</strong>
                  <span>
                    Tap the <strong>Attend QR</strong> icon to open straight into this
                    branch&apos;s live QR screen.
                  </span>
                </div>
              </li>
            </ol>

            <button
              type="button"
              className="w-btn w-btn-primary"
              style={{ width: '100%' }}
              onClick={() => setShowIosGuide(false)}
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
