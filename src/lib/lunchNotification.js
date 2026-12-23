import { formatCountdownClock } from './lunchBreak.js';

export const LUNCH_NOTIFICATION_TAG = 'churmuri-lunch-break';

let lastUpdateMs = 0;
let lastPhase = 'none';

export function canUseOsNotifications() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getLunchNotificationPermission() {
  if (!canUseOsNotifications()) return 'unsupported';
  return Notification.permission;
}

export async function requestLunchNotificationPermission() {
  if (!canUseOsNotifications()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission || 'denied';
  }
}

async function getNotificationRegistration() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration('/sw.js');
    if (existing) return existing;
    const anyReg = await navigator.serviceWorker.getRegistration();
    return anyReg || null;
  } catch {
    return null;
  }
}

export async function closeLunchBreakNotification() {
  lastPhase = 'none';
  lastUpdateMs = 0;
  const reg = await getNotificationRegistration();
  if (!reg?.getNotifications) return;
  try {
    const notes = await reg.getNotifications({ tag: LUNCH_NOTIFICATION_TAG });
    notes.forEach((n) => n.close());
  } catch {
    // ignore close errors
  }
}

/**
 * Keeps a persistent lunch-break countdown/overdue notification in the OS
 * notification bar until the staff member scans the outlet QR to return.
 */
export async function syncLunchBreakNotification({
  status,
  force = false,
  nowMs = Date.now(),
} = {}) {
  if (!canUseOsNotifications() || Notification.permission !== 'granted') return false;

  const phase = status?.phase || 'none';
  const isRunning = phase === 'active' || phase === 'warning' || phase === 'overdue';

  if (!isRunning) {
    if (lastPhase !== 'none') {
      await closeLunchBreakNotification();
    }
    return false;
  }

  const phaseChanged = phase !== lastPhase;
  const minIntervalMs = phase === 'overdue' ? 60000 : phase === 'warning' ? 15000 : 30000;
  if (!force && !phaseChanged && nowMs - lastUpdateMs < minIntervalMs) {
    return false;
  }

  const isOverdue = phase === 'overdue';
  const isWarning = phase === 'warning';
  const timeText = isOverdue
    ? `+${formatCountdownClock(status.overdueMs)}`
    : formatCountdownClock(status.remainingMs);

  const title = isOverdue
    ? `Lunch overdue (${timeText})`
    : isWarning
    ? `Lunch ending soon · ${timeText}`
    : `Lunch break · ${timeText} left`;

  const body = isOverdue
    ? `Lunch ended at ${status.endLabel}. Scan the outlet QR right now to return.`
    : isWarning
    ? `Ends at ${status.endLabel}. Head back and scan the outlet QR.`
    : `Scheduled ${status.startLabel} – ${status.endLabel}. Scan the outlet QR when you return.`;

  const options = {
    body,
    icon: '/notification-icon.png',
    badge: '/notification-badge.png',
    tag: LUNCH_NOTIFICATION_TAG,
    requireInteraction: true,
    renotify: Boolean(phaseChanged && (isOverdue || isWarning)),
    silent: !(phaseChanged && (isOverdue || isWarning)),
    vibrate: phaseChanged && isOverdue ? [220, 80, 220, 80, 220] : phaseChanged && isWarning ? [120, 60, 120] : undefined,
    data: {
      url: '/?tab=tasks&action=lunch_return',
      kind: isOverdue ? 'lunch_overdue' : 'lunch_timer',
    },
    actions: [
      { action: 'scan_qr', title: 'Scan QR to return' },
    ],
  };

  lastPhase = phase;
  lastUpdateMs = nowMs;

  const reg = await getNotificationRegistration();
  if (reg?.showNotification) {
    try {
      await reg.showNotification(title, options);
      return true;
    } catch {
      // Fallback below if showNotification rejects (e.g. actions unsupported)
      try {
        const { actions: _actions, ...fallbackOpts } = options;
        await reg.showNotification(title, fallbackOpts);
        return true;
      } catch {
        // Fall through to window.Notification
      }
    }
  }

  try {
    const n = new Notification(title, {
      body: options.body,
      icon: options.icon,
      tag: options.tag,
      requireInteraction: true,
      silent: options.silent,
    });
    n.onclick = () => {
      try {
        window.focus();
        window.dispatchEvent(
          new CustomEvent('sop-fast-navigate', {
            detail: { url: '/?tab=tasks&action=lunch_return' },
          })
        );
      } catch {
        // ignore focus errors
      }
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}
