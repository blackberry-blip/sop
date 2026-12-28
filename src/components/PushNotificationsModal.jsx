import { useEffect, useState } from 'react';
import { X, Bell, BellOff, Check, Share, PlusSquare } from 'lucide-react';
import {
  DEFAULT_NOTIFICATION_PREFS,
  detectDeviceTimezone,
  isPushSupported,
  isIosBrowserTab,
  getNotificationPermission,
  getCurrentPushSubscription,
  fetchPushServerStatus,
  loadNotificationPreferences,
  saveNotificationPreferences,
  enableDevicePush,
  disableDevicePush,
  isAlertSoundEnabled,
  setAlertSoundEnabled,
  playNotificationChime,
} from '../lib/pushNotifications.js';

const REMINDER_OPTIONS = [10, 15, 30, 60];
const OVERDUE_REPEAT_OPTIONS = [15, 30, 60];

export default function PushNotificationsModal({ open, onClose, userId, restaurantId, role = 'worker' }) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState({ ...DEFAULT_NOTIFICATION_PREFS });
  const [serverStatus, setServerStatus] = useState({ configured: false, publicKey: null, activeDevices: 0, reachable: false });
  const [subscribed, setSubscribed] = useState(false);
  const [permission, setPermission] = useState(() => getNotificationPermission());
  const [soundEnabled, setSoundEnabled] = useState(() => isAlertSoundEnabled());
  const [message, setMessage] = useState(null); // { tone: 'ok' | 'info' | 'warn', text }

  const supported = isPushSupported();
  const iosNeedsInstall = isIosBrowserTab();

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setMessage(null);
    Promise.all([
      loadNotificationPreferences(userId),
      fetchPushServerStatus(),
      getCurrentPushSubscription(),
    ]).then(([loadedPrefs, status, sub]) => {
      if (!active) return;
      setPrefs(loadedPrefs);
      setServerStatus(status);
      setSubscribed(Boolean(sub));
      setPermission(getNotificationPermission());
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [open, userId]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const updatePref = async (patch) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    const res = await saveNotificationPreferences(userId, restaurantId, patch);
    if (res?.error) {
      setMessage({ tone: 'warn', text: res.error.message || 'Could not save preference.' });
    }
  };

  const handleToggleDevice = async () => {
    setBusy(true);
    setMessage(null);

    if (subscribed) {
      const res = await disableDevicePush();
      setBusy(false);
      if (!res.ok) {
        setMessage({ tone: 'warn', text: res.error });
        return;
      }
      setSubscribed(false);
      await updatePref({ push_enabled: false });
      setMessage({ tone: 'info', text: 'Push alerts turned off for this device.' });
      return;
    }

    const res = await enableDevicePush({
      publicKey: serverStatus.publicKey,
      timezone: prefs.timezone || detectDeviceTimezone(),
    });
    setBusy(false);
    setPermission(getNotificationPermission());
    if (!res.ok) {
      setMessage({ tone: 'warn', text: res.error });
      return;
    }
    setSubscribed(true);
    await updatePref({ push_enabled: true });
    setMessage({ tone: 'ok', text: 'Push alerts enabled for this device.' });
  };

  const isManager = role === 'owner' || role === 'manager';

  return (
    <div
      className="w-modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Notification alerts"
    >
      <div
        className="w-modal-sheet"
        style={{ maxWidth: 420 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-modal-head">
          <div>
            <h2 className="w-modal-title">Alerts &amp; reminders</h2>
            <div className="w-modal-sub">
              Get notified even when Churmuri Task is closed
            </div>
          </div>
          <button type="button" className="w-icon-btn" onClick={onClose} aria-label="Close">
            <X size={22} />
          </button>
        </div>

        {loading ? (
          <div className="spinner" />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {iosNeedsInstall && (
              <div className="pwa-ios-modal-card">
                <div className="pwa-ios-modal-title">
                  Turn on alerts on iPhone / iPad
                </div>
                <ol className="pwa-ios-steps is-tight">
                  <li>
                    <span className="pwa-ios-step-icon" aria-hidden="true">
                      <Share size={15} />
                    </span>
                    <div>
                      <strong>1. Tap Share</strong>
                      <span>In Safari&apos;s bottom bar (iOS 16.4+ required).</span>
                    </div>
                  </li>
                  <li>
                    <span className="pwa-ios-step-icon" aria-hidden="true">
                      <PlusSquare size={15} />
                    </span>
                    <div>
                      <strong>2. Add to Home Screen</strong>
                      <span>Scroll down and tap <strong>Add</strong>.</span>
                    </div>
                  </li>
                  <li>
                    <span className="pwa-ios-step-icon" aria-hidden="true">
                      <Bell size={15} />
                    </span>
                    <div>
                      <strong>3. Open from Home Screen</strong>
                      <span>Come back here to enable push reminders.</span>
                    </div>
                  </li>
                </ol>
              </div>
            )}

            {!supported && !iosNeedsInstall && (
              <div
                style={{
                  background: 'rgba(20, 20, 20, 0.06)',
                  border: '1px solid rgba(20, 20, 20, 0.14)',
                  color: '#141414',
                  borderRadius: 12,
                  padding: '10px 12px',
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                This browser does not support Web Push notifications. Use Chrome, Edge, Firefox, or
                an installed mobile PWA.
              </div>
            )}

            {supported && serverStatus.authError && (
              <div
                style={{
                  background: '#ffffff',
                  border: '1.5px solid #dc2626',
                  color: '#b91c1c',
                  borderRadius: 12,
                  padding: '10px 12px',
                  fontSize: 12.5,
                  fontWeight: 700,
                  lineHeight: 1.5,
                }}
              >
                Your login session expired for push alerts. Sign out and sign back in to reconnect
                live notifications.
              </div>
            )}

            {supported && !serverStatus.authError && !serverStatus.configured && (
              <div
                style={{
                  background: 'rgba(20, 20, 20, 0.06)',
                  border: '1px solid rgba(20, 20, 20, 0.14)',
                  color: '#141414',
                  borderRadius: 12,
                  padding: '10px 12px',
                  fontSize: 12.5,
                  fontWeight: 700,
                  lineHeight: 1.5,
                }}
              >
                Backend push keys aren&apos;t added yet. Deploy the{' '}
                <code>push-subscribe</code> &amp; <code>run-notifications</code> functions with{' '}
                <code>VAPID_PUBLIC_KEY</code>, <code>VAPID_PRIVATE_KEY</code>, and{' '}
                <code>CRON_SECRET</code> to activate live delivery.
              </div>
            )}

            {/* Main device toggle */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: '12px 14px',
                borderRadius: 14,
                background: subscribed ? 'rgba(255, 255, 255, 0.86)' : 'rgba(20, 20, 20, 0.04)',
                border: subscribed ? '1.5px solid #16a34a' : '1.5px solid transparent',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                {subscribed ? (
                  <Bell size={20} color="#16a34a" />
                ) : (
                  <BellOff size={20} color="var(--w-muted)" />
                )}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 900, color: 'var(--w-ink)' }}>
                    {subscribed ? 'Enabled on this device' : 'Off on this device'}
                  </div>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--w-muted)' }}>
                    {permission === 'denied'
                      ? 'Blocked in browser settings'
                      : `${serverStatus.activeDevices || (subscribed ? 1 : 0)} active device${
                          (serverStatus.activeDevices || (subscribed ? 1 : 0)) === 1 ? '' : 's'
                        }`}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className={`w-btn w-btn-sm ${subscribed ? 'w-btn-subtle' : 'w-btn-primary'}`}
                disabled={busy || !supported || (!subscribed && !serverStatus.configured)}
                onClick={handleToggleDevice}
              >
                {busy ? 'Saving...' : subscribed ? 'Turn off' : 'Turn on'}
              </button>
            </div>

            {/* Alert categories */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {!isManager && (
                <ToggleRow
                  label="Upcoming task reminders"
                  desc="Alert before a checklist due time"
                  checked={prefs.task_reminders !== false}
                  onChange={(val) => updatePref({ task_reminders: val })}
                />
              )}

              {!isManager && prefs.task_reminders !== false && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    paddingLeft: 4,
                  }}
                >
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--w-muted)' }}>
                    Remind me before due time
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {REMINDER_OPTIONS.map((mins) => {
                      const active = Number(prefs.reminder_minutes_before) === mins;
                      return (
                        <button
                          key={mins}
                          type="button"
                          className={`m-chip-btn w-num ${active ? 'active' : ''}`}
                          style={{ minHeight: 30, padding: '0 9px', fontSize: 12 }}
                          onClick={() => updatePref({ reminder_minutes_before: mins })}
                        >
                          {mins}m
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <ToggleRow
                label="Delayed task alerts"
                desc={isManager ? 'Alert when a staff task passes due time' : 'Keep reminding when your task is delayed'}
                checked={prefs.overdue_alerts !== false}
                onChange={(val) => updatePref({ overdue_alerts: val })}
              />

              {prefs.overdue_alerts !== false && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    paddingLeft: 4,
                  }}
                >
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--w-muted)' }}>
                    Repeat delayed alert every
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {OVERDUE_REPEAT_OPTIONS.map((mins) => {
                      const active = Number(prefs.overdue_repeat_minutes || 30) === mins;
                      return (
                        <button
                          key={mins}
                          type="button"
                          className={`m-chip-btn w-num ${active ? 'active' : ''}`}
                          style={{ minHeight: 30, padding: '0 9px', fontSize: 12 }}
                          onClick={() => updatePref({ overdue_repeat_minutes: mins })}
                        >
                          {mins}m
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {!isManager && (
                <ToggleRow
                  label="Manager notices"
                  desc="Alert when a new notice is posted"
                  checked={prefs.notice_alerts !== false}
                  onChange={(val) => updatePref({ notice_alerts: val })}
                />
              )}

              <ToggleRow
                label="In-app alert chime"
                desc="Custom tone while the app is open (background sounds follow phone settings)"
                checked={soundEnabled}
                onChange={(val) => {
                  setSoundEnabled(val);
                  setAlertSoundEnabled(val);
                  if (val) playNotificationChime(isManager ? 'task_completed' : 'task_assigned', true);
                }}
              />
            </div>

            {/* Timezone display */}
            <div
              style={{
                fontSize: 12.5,
                fontWeight: 700,
                color: 'var(--w-muted)',
                paddingTop: 4,
                borderTop: '1px solid rgba(15, 28, 24, 0.08)',
              }}
            >
              Reminder timezone:{' '}
              <strong style={{ color: 'var(--w-ink)' }}>
                {prefs.timezone || detectDeviceTimezone()}
              </strong>
            </div>

            {message && (
              <div
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  padding: '9px 12px',
                  borderRadius: 10,
                  background:
                    message.tone === 'ok'
                      ? '#16a34a'
                      : message.tone === 'warn'
                      ? '#dc2626'
                      : 'rgba(20, 20, 20, 0.06)',
                  color:
                    message.tone === 'ok' || message.tone === 'warn'
                      ? '#ffffff'
                      : '#141414',
                }}
                role="status"
              >
                {message.text}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 4 }}>
              <button type="button" className="w-btn w-btn-primary w-btn-sm" onClick={onClose}>
                <Check size={15} />
                <span>Done</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ToggleRow({ label, desc, checked, onChange }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        width: '100%',
        textAlign: 'left',
        padding: '10px 12px',
        borderRadius: 12,
        border: '1px solid rgba(15, 28, 24, 0.08)',
        background: 'rgba(255, 255, 255, 0.72)',
        cursor: 'pointer',
      }}
      aria-pressed={checked}
    >
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--w-ink)' }}>{label}</div>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--w-muted)', marginTop: 1 }}>
          {desc}
        </div>
      </div>
      <span
        style={{
          width: 40,
          height: 24,
          borderRadius: 999,
          background: checked ? '#141414' : 'rgba(20, 20, 20, 0.16)',
          position: 'relative',
          flexShrink: 0,
          transition: 'background 160ms ease',
        }}
        aria-hidden="true"
      >
        <span
          style={{
            position: 'absolute',
            top: 3,
            left: checked ? 19 : 3,
            width: 18,
            height: 18,
            borderRadius: 999,
            background: '#fff',
            transition: 'left 160ms ease',
          }}
        />
      </span>
    </button>
  );
}
