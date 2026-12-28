import { useEffect, useState } from 'react';
import { Bell, Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';

const DISMISS_KEY = 'churmuri_pwa_install_dismissed_v1';
const DISMISS_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function detectPwaEnvironment() {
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

function isDismissedRecently() {
  try {
    const raw = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return Number.isFinite(raw) && raw > 0 && Date.now() - raw < DISMISS_DAYS_MS;
  } catch {
    return false;
  }
}

export default function PwaInstallBanner({ compact = false }) {
  const [env, setEnv] = useState(() => detectPwaEnvironment());
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [dismissed, setDismissed] = useState(() => isDismissedRecently());
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    const onInstalled = () => {
      setDeferredPrompt(null);
      setEnv((prev) => ({ ...prev, isStandalone: true }));
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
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

  if (env.isStandalone || dismissed) return null;

  const canPromptAndroid = Boolean(deferredPrompt);
  if (!canPromptAndroid && !env.isIOS) return null;

  const handleDismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }
    setDismissed(true);
  };

  const handleInstallClick = async () => {
    if (canPromptAndroid) {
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
    if (env.isIOS) {
      setShowIosGuide(true);
    }
  };

  return (
    <>
      <div
        className={`pwa-install-banner ${compact ? 'is-compact' : ''}`}
        role="region"
        aria-label="Install app for alerts"
      >
        <div className="pwa-install-icon" aria-hidden="true">
          <Smartphone size={18} />
        </div>
        <div className="pwa-install-copy">
          <div className="pwa-install-title">
            {env.isIOS ? 'Get alerts on iPhone' : 'Install Churmuri Task'}
          </div>
          <div className="pwa-install-sub">
            {env.isIOS
              ? 'Add to Home Screen for instant push reminders.'
              : 'Install for quick launch and live task alerts.'}
          </div>
        </div>
        <button
          type="button"
          className="pwa-install-cta"
          onClick={handleInstallClick}
        >
          {canPromptAndroid ? <Download size={14} /> : <Share size={14} />}
          <span>{canPromptAndroid ? 'Install' : 'How to'}</span>
        </button>
        <button
          type="button"
          className="pwa-install-close"
          onClick={handleDismiss}
          aria-label="Dismiss install hint"
        >
          <X size={16} />
        </button>
      </div>

      {showIosGuide && (
        <div
          className="w-modal-backdrop"
          onClick={() => setShowIosGuide(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Add Churmuri Task to iPhone Home Screen"
        >
          <div
            className="w-modal-sheet pwa-ios-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-modal-head">
              <div>
                <h2 className="w-modal-title">Add to Home Screen</h2>
                <div className="w-modal-sub">
                  Required on iPhone/iPad to receive push alerts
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

            {!env.isIosSafari && (
              <div className="pwa-ios-warn">
                Open this page in <strong>Safari</strong> if you don&apos;t see &ldquo;Add to Home
                Screen&rdquo; in this browser.
              </div>
            )}

            <ol className="pwa-ios-steps">
              <li>
                <span className="pwa-ios-step-icon" aria-hidden="true">
                  <Share size={17} />
                </span>
                <div>
                  <strong>1. Tap Share</strong>
                  <span>Tap the Share icon in Safari&apos;s bottom bar.</span>
                </div>
              </li>
              <li>
                <span className="pwa-ios-step-icon" aria-hidden="true">
                  <PlusSquare size={17} />
                </span>
                <div>
                  <strong>2. Add to Home Screen</strong>
                  <span>Scroll down, tap &ldquo;Add to Home Screen&rdquo;, then tap <strong>Add</strong>.</span>
                </div>
              </li>
              <li>
                <span className="pwa-ios-step-icon" aria-hidden="true">
                  <Bell size={17} />
                </span>
                <div>
                  <strong>3. Open &amp; turn on alerts</strong>
                  <span>Launch Churmuri Task from your Home Screen and allow notifications.</span>
                </div>
              </li>
            </ol>

            <div className="pwa-ios-note">
              Works on iOS 16.4 or newer.
            </div>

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
    </>
  );
}
