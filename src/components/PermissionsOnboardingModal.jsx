import { useEffect, useState } from 'react';
import { Bell, Camera, Check, ShieldAlert } from 'lucide-react';

function storageKey(userId) {
  return `sop_fast_perms_done_${userId}`;
}

async function queryCameraState() {
  if (typeof navigator === 'undefined') return 'unsupported';
  if (!navigator.mediaDevices?.getUserMedia) return 'unsupported';
  try {
    if (navigator.permissions?.query) {
      const status = await navigator.permissions.query({ name: 'camera' });
      return status?.state || 'prompt';
    }
  } catch {
    // browsers like Safari may not support permissions.query('camera')
  }
  return 'prompt';
}

export default function PermissionsOnboardingModal({ userId, role }) {
  const [step, setStep] = useState(null); // 'notifications' | 'camera' | null
  const [busy, setBusy] = useState(false);
  const [cameraBlocked, setCameraBlocked] = useState(false);
  const [notifBlocked, setNotifBlocked] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    try {
      if (localStorage.getItem(storageKey(userId)) === '1') {
        return undefined;
      }
    } catch {
      return undefined;
    }

    (async () => {
      const notifSupported = typeof window !== 'undefined' && 'Notification' in window;
      const notifState = notifSupported ? Notification.permission : 'unsupported';
      const camState = await queryCameraState();

      if (!active) return;

      const needNotif = notifSupported && notifState === 'default';
      const needCam = camState === 'prompt' || camState === 'denied';

      // For owners/managers/workers on first login: ask Notifications FIRST, then Camera.
      if (needNotif) {
        setStep('notifications');
      } else if (needCam && role !== 'super_admin') {
        setCameraBlocked(camState === 'denied');
        setStep('camera');
      } else {
        try {
          localStorage.setItem(storageKey(userId), '1');
        } catch {
          // ignore storage errors
        }
        setStep(null);
      }
    })();

    return () => {
      active = false;
    };
  }, [userId, role]);

  const finishOnboarding = () => {
    try {
      localStorage.setItem(storageKey(userId), '1');
    } catch {
      // ignore storage errors
    }
    setStep(null);
  };

  const advanceToCameraOrFinish = async () => {
    const camState = await queryCameraState();
    if (camState === 'granted' || camState === 'unsupported' || role === 'super_admin') {
      finishOnboarding();
      return;
    }
    setCameraBlocked(camState === 'denied');
    setStep('camera');
  };

  const handleAllowNotifications = async () => {
    setBusy(true);
    setNotifBlocked(false);
    try {
      if (typeof window !== 'undefined' && 'Notification' in window) {
        const res = await Notification.requestPermission();
        if (res === 'denied') {
          setNotifBlocked(true);
          setBusy(false);
          return;
        }
      }
    } catch {
      // proceed smoothly even if browser rejects notification API
    }
    setBusy(false);
    await advanceToCameraOrFinish();
  };

  const handleAllowCamera = async () => {
    setBusy(true);
    setCameraBlocked(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setBusy(false);
      setCameraBlocked(true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      stream.getTracks().forEach((track) => track.stop());
      setBusy(false);
      finishOnboarding();
    } catch {
      setBusy(false);
      setCameraBlocked(true);
    }
  };

  if (!step) return null;

  const isNotif = step === 'notifications';

  return (
    <div
      className="modal-backdrop"
      style={{ zIndex: 10050, background: 'rgba(17, 19, 23, 0.8)' }}
      role="dialog"
      aria-modal="true"
      aria-label={isNotif ? 'Enable notifications' : 'Enable camera'}
    >
      <div className="perm-dialog-card">
        <div className={`perm-hero-band ${isNotif ? 'is-blue' : 'is-orange'}`}>
          <div className="perm-hero-icon">
            {isNotif ? <Bell size={28} /> : <Camera size={28} />}
          </div>
          <div className="perm-step-dots" aria-hidden="true">
            <span className={`perm-step-dot ${isNotif ? 'is-active' : 'is-done'}`}>
              {!isNotif ? <Check size={11} strokeWidth={3.5} /> : '1'}
            </span>
            <span className={`perm-step-dot ${!isNotif ? 'is-active' : ''}`}>2</span>
          </div>
        </div>

        <div className="perm-dialog-body">
          <div className="perm-step-kicker">
            Step {isNotif ? '1 of 2' : '2 of 2'}
          </div>
          <h2 className="perm-dialog-title">
            {isNotif ? 'Turn on notifications' : 'Allow camera access'}
          </h2>
          <p className="perm-dialog-text">
            {isNotif
              ? 'Get instant alerts for assigned tasks, approvals, reminders, and team updates.'
              : 'Required for live photo proof on tasks and attendance check-in. Gallery uploads are disabled.'}
          </p>

          {isNotif && notifBlocked && (
            <div className="perm-hint-box">
              <ShieldAlert size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                Notifications are blocked in browser settings. Enable them from the address bar icon or continue to camera setup.
              </span>
            </div>
          )}

          {!isNotif && cameraBlocked && (
            <div className="perm-hint-box">
              <ShieldAlert size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                Camera is blocked. Tap the lock/settings icon in your browser bar, set Camera to <strong>Allow</strong>, then tap Allow camera again.
              </span>
            </div>
          )}

          <div className="perm-dialog-actions is-col">
            <button
              type="button"
              className={`review-pill-btn ${isNotif ? 'is-blue' : 'is-orange'}`}
              disabled={busy}
              onClick={isNotif ? handleAllowNotifications : handleAllowCamera}
            >
              {isNotif ? <Bell size={17} /> : <Camera size={17} />}
              <span>
                {busy
                  ? 'Requesting...'
                  : isNotif
                  ? notifBlocked
                    ? 'Try again'
                    : 'Allow notifications'
                  : cameraBlocked
                  ? 'Try camera again'
                  : 'Allow camera'}
              </span>
            </button>

            {isNotif && notifBlocked && (
              <button
                type="button"
                className="review-pill-btn is-neutral"
                disabled={busy}
                onClick={advanceToCameraOrFinish}
              >
                Next: Camera permission
              </button>
            )}

            {!isNotif && cameraBlocked && (
              <button
                type="button"
                className="review-pill-btn is-neutral"
                disabled={busy}
                onClick={finishOnboarding}
              >
                Continue for now
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
