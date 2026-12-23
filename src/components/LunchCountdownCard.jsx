import { QrCode, Check, UtensilsCrossed, AlertTriangle, Bell, BellRing } from 'lucide-react';
import { formatCountdownClock } from '../lib/lunchBreak.js';

const RING_SIZE = 196;
const STROKE = 12;
const RADIUS = (RING_SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export default function LunchCountdownCard({
  status,
  onScanQr,
  notificationPermission = 'unsupported',
  onEnableNotifications,
}) {
  if (!status || status.phase === 'none' || status.phase === 'upcoming') return null;

  if (status.phase === 'completed') {
    const retTime = status.returnedAt
      ? new Date(status.returnedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      : '';
    return (
      <section className="w-lunch-done-strip" role="status" aria-live="polite">
        <span className="w-lunch-done-icon" aria-hidden="true">
          <Check size={16} strokeWidth={3} />
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="w-lunch-done-title">Lunch break completed</div>
          <div className="w-lunch-done-sub w-num">
            {status.startLabel} – {status.endLabel}
            {retTime ? ` · Returned at ${retTime}` : ''}
          </div>
        </div>
      </section>
    );
  }

  const isOverdue = status.phase === 'overdue';
  const isWarning = status.phase === 'warning';
  const remainingFrac = isOverdue ? 0 : Math.max(0, Math.min(1, 1 - status.progress));
  const dashOffset = CIRCUMFERENCE * (1 - remainingFrac);

  const timeText = isOverdue
    ? `+${formatCountdownClock(status.overdueMs)}`
    : formatCountdownClock(status.remainingMs);

  const strokeColor = isOverdue ? '#dc2626' : isWarning ? '#d97706' : '#141414';

  return (
    <section
      className={`w-lunch-card ${isOverdue ? 'is-overdue' : isWarning ? 'is-warning' : ''}`}
      role={isOverdue ? 'alert' : 'status'}
      aria-live="polite"
    >
      <div className="w-lunch-head">
        <span className="w-lunch-kicker">
          {isOverdue ? <AlertTriangle size={15} /> : <UtensilsCrossed size={15} />}
          <span>{isOverdue ? 'Lunch time finished' : 'Lunch break'}</span>
        </span>
        <span className="w-lunch-window w-num">
          {status.startLabel} – {status.endLabel}
        </span>
      </div>

      <div className="w-lunch-ring-wrap" aria-label={isOverdue ? 'Lunch time overdue' : `${timeText} remaining`}>
        <svg
          className="w-lunch-clock-svg"
          width={RING_SIZE}
          height={RING_SIZE}
          viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
        >
          <circle
            className="w-lunch-ring-track"
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={RADIUS}
            strokeWidth={STROKE}
            fill="none"
          />
          <circle
            className="w-lunch-ring-progress"
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={RADIUS}
            strokeWidth={STROKE}
            fill="none"
            stroke={strokeColor}
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
            transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
          />
        </svg>

        <div className="w-lunch-ring-center">
          <div className="w-lunch-clock-time w-num">{timeText}</div>
          <div className="w-lunch-clock-sub">
            {isOverdue ? 'overdue' : isWarning ? 'hurry back' : 'remaining'}
          </div>
        </div>
      </div>

      <p className="w-lunch-msg">
        {isOverdue
          ? 'Scan the outlet QR right now to return. A late-return alert has been sent to your manager.'
          : isWarning
          ? 'Almost done — scan the outlet QR before the timer runs out.'
          : 'Enjoy your meal. Scan the outlet QR before the timer ends.'}
      </p>

      <button
        type="button"
        className={`w-btn w-btn-full ${isOverdue ? 'w-btn-danger' : 'w-btn-primary'}`}
        onClick={onScanQr}
      >
        <QrCode size={18} />
        <span>{isOverdue ? 'Scan QR now' : 'Scan QR to return'}</span>
      </button>

      {notificationPermission === 'default' && onEnableNotifications && (
        <button
          type="button"
          className="w-lunch-notif-btn"
          onClick={onEnableNotifications}
        >
          <Bell size={14} />
          <span>Show timer in notification bar</span>
        </button>
      )}
      {notificationPermission === 'granted' && (
        <div className="w-lunch-notif-active">
          <BellRing size={13} />
          <span>Timer active in notification bar until QR scan</span>
        </div>
      )}
    </section>
  );
}
