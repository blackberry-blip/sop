import { useEffect, useMemo } from 'react';
import {
  X,
  Check,
  Edit3,
  Clock,
  Phone,
  Award,
  Smile,
  ThumbsUp,
  ClipboardCheck,
  Briefcase,
} from 'lucide-react';
import { todayKey } from '../lib/api.js';
import { computeWorkerMetrics } from '../lib/workerStats.js';
import { getWorkerDepartment, getDepartmentColor } from '../lib/departments.js';
import { getWorkerWorkHours, evaluateEarlyCheckOut } from '../lib/attendance.js';
import { getWorkerShift, evaluateShiftAttendance } from '../lib/shifts.js';
import { isWorkerOnApprovedLeave, getWorkerApprovedLeaveDateSet } from '../lib/leaves.js';
import {
  getWorkerLunchSchedule,
  formatLunchWindowLabel,
  getTodayLunchReturn,
} from '../lib/lunchBreak.js';
import {
  getOpenToWorkStatus,
  hasVerifiedWorkPassport,
  resolveStaffPosition,
} from '../lib/workPassport.js';
import VerifiedBadge from './VerifiedBadge.jsx';

const toDateKey = (y, m, d) =>
  `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

const formatTime = (iso) => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
};

export default function StaffDetailsModal({
  worker,
  sops = [],
  completions = [],
  attendanceLogs = [],
  leaves = [],
  outletName = '',
  origin,
  closing,
  onEdit,
  onClose,
}) {
  const now = useMemo(() => new Date(), []);
  const todayStr = todayKey();
  const viewYear = now.getFullYear();
  const viewMonth = now.getMonth();

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const workerSops = useMemo(
    () => sops.filter((s) => (s.assigned_to || []).includes(worker.id)),
    [sops, worker.id]
  );

  const workerCompletions = useMemo(
    () => completions.filter((c) => c.worker_id === worker.id),
    [completions, worker.id]
  );

  const workerLogs = useMemo(
    () => attendanceLogs.filter((l) => l.worker_id === worker.id),
    [attendanceLogs, worker.id]
  );

  const logsByDay = useMemo(() => {
    const map = new Map();
    workerLogs.forEach((l) => {
      if (l.day_key && !map.has(l.day_key)) {
        map.set(l.day_key, l);
      }
    });
    return map;
  }, [workerLogs]);

  const workHours = useMemo(() => getWorkerWorkHours(worker), [worker]);
  const shift = useMemo(() => getWorkerShift(worker), [worker]);
  const lunchSchedule = useMemo(() => getWorkerLunchSchedule(worker), [worker]);
  const todayLog = logsByDay.get(todayStr) || null;
  const todayLunchReturnedAt = useMemo(
    () => getTodayLunchReturn(worker.id, todayStr, todayLog),
    [worker.id, todayStr, todayLog]
  );
  const todayEarly = useMemo(
    () => evaluateEarlyCheckOut(todayLog, workHours),
    [todayLog, workHours]
  );
  const metrics = useMemo(
    () => computeWorkerMetrics(workerSops, workerCompletions, worker),
    [workerSops, workerCompletions, worker]
  );

  const presentSet = useMemo(() => {
    const set = new Set(metrics.presentDates || []);
    workerLogs.forEach((l) => {
      if (l.day_key) set.add(l.day_key);
    });
    return set;
  }, [metrics.presentDates, workerLogs]);

  const leaveSet = useMemo(() => {
    const merged = new Set(metrics.leaveDates || []);
    const approved = getWorkerApprovedLeaveDateSet(leaves, worker.id);
    approved.forEach((dk) => merged.add(dk));
    return merged;
  }, [metrics.leaveDates, leaves, worker.id]);
  const approvedLeaveToday = useMemo(
    () => isWorkerOnApprovedLeave(leaves, worker.id, todayStr),
    [leaves, worker.id, todayStr]
  );

  const joinKey = useMemo(() => {
    if (!worker?.created_at) return null;
    const dt = new Date(worker.created_at);
    if (Number.isNaN(dt.getTime())) return null;
    return toDateKey(dt.getFullYear(), dt.getMonth(), dt.getDate());
  }, [worker?.created_at]);

  const summary = useMemo(() => {
    const elapsedDay = now.getDate();
    const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
    let trackingStartKey = `${monthPrefix}01`;
    if (joinKey && joinKey > trackingStartKey) trackingStartKey = joinKey;
    for (const dk of presentSet) {
      if (dk.startsWith(monthPrefix) && dk < trackingStartKey) trackingStartKey = dk;
    }
    for (const dk of leaveSet) {
      if (dk.startsWith(monthPrefix) && dk < trackingStartKey) trackingStartKey = dk;
    }

    let monthPresent = 0;
    let monthAbsent = 0;
    let monthLeave = 0;
    let onTimeDays = 0;
    let lateDays = 0;
    let earlyDays = 0;

    for (let day = 1; day <= elapsedDay; day += 1) {
      const key = toDateKey(viewYear, viewMonth, day);
      const isLeave = leaveSet.has(key);
      const isPresent = !isLeave && presentSet.has(key);
      if (isPresent) {
        monthPresent += 1;
        const log = logsByDay.get(key);
        const timing = log ? evaluateShiftAttendance({ log, shift, dayKey: key }) : null;
        if (timing?.isLateCheckIn) lateDays += 1;
        else onTimeDays += 1;
        if (evaluateEarlyCheckOut(log, workHours)?.isEarly) earlyDays += 1;
      } else if (isLeave) {
        monthLeave += 1;
      } else if (key >= trackingStartKey) {
        monthAbsent += 1;
      }
    }

    const totalTracked = monthPresent + monthAbsent + monthLeave;
    const presentPct = totalTracked > 0 ? Math.round((monthPresent / totalTracked) * 100) : 0;
    const onTimePct = monthPresent > 0 ? Math.round((onTimeDays / monthPresent) * 100) : 0;

    return {
      monthPresent,
      monthAbsent,
      monthLeave,
      onTimeDays,
      lateDays,
      earlyDays,
      presentPct,
      onTimePct,
    };
  }, [now, viewYear, viewMonth, presentSet, leaveSet, joinKey, logsByDay, shift, workHours]);

  // 7-day visual strip (with live attendance logs merged)
  const last7Days = useMemo(() => {
    const labels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
    const out = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const d = new Date();
      d.setHours(12, 0, 0, 0);
      d.setDate(d.getDate() - offset);
      const key = toDateKey(d.getFullYear(), d.getMonth(), d.getDate());
      const status = leaveSet.has(key)
        ? 'leave'
        : presentSet.has(key)
        ? 'present'
        : 'absent';
      out.push({ key, label: labels[d.getDay()], dayNum: d.getDate(), status, isToday: offset === 0 });
    }
    return out;
  }, [presentSet, leaveSet]);

  const ratingBg =
    metrics.ratingTone === 'good'
      ? '#16a34a'
      : metrics.ratingTone === 'warn'
      ? '#d97706'
      : metrics.ratingTone === 'bad'
      ? '#dc2626'
      : '#111317';

  const dept = getWorkerDepartment(worker);
  const deptColor = getDepartmentColor(dept);
  let localPhoto = '';
  try {
    localPhoto = localStorage.getItem(`sop_fast_staff_photo_${worker.id}`) || '';
  } catch {
    localPhoto = '';
  }
  const photoUrl = worker.avatar_url || worker.photo_url || localPhoto;
  const monthShort = now.toLocaleDateString(undefined, { month: 'short' });

  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const sheetStyle = {
    maxWidth: 460,
    '--pop-dx': `${origin ? Math.round(origin.x - vw / 2) : 0}px`,
    '--pop-dy': `${origin ? Math.round(origin.y - vh / 2) : 40}px`,
  };

  return (
    <div
      className={`w-modal-backdrop ${closing ? 'closing' : ''}`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${worker.full_name} profile`}
    >
      <div
        className={`w-modal-sheet ${closing ? 'closing' : ''}`}
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with avatar */}
        <div className="w-modal-head" style={{ alignItems: 'center', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 13, minWidth: 0, flex: 1 }}>
            <div className="m-avatar-wrap m-avatar-lg">
              <div
                className="m-avatar-circle m-avatar-lg"
                style={{
                  background: deptColor.soft,
                  color: deptColor.text,
                  border: `2px solid ${deptColor.border}`,
                  overflow: 'hidden',
                }}
              >
                {photoUrl ? (
                  <img
                    src={photoUrl}
                    alt={worker.full_name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                ) : (
                  worker.full_name?.[0] || 'E'
                )}
              </div>
              {todayLog && (
                <span
                  className={`m-avatar-tick is-lg ${todayLog.checked_out_at ? 'is-out' : ''}`}
                  aria-label={todayLog.checked_out_at ? 'Checked out today' : 'Checked in today'}
                >
                  <Check size={12} strokeWidth={3.5} />
                </span>
              )}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <h2 className="w-modal-title wp-profile-name-row" style={{ marginBottom: 2 }}>
                <span>{worker.full_name}</span>
                {hasVerifiedWorkPassport({
                  presentDays: metrics.presentDays,
                  workerId: worker.id,
                  attendanceLogs,
                  completions,
                }) && <VerifiedBadge size={18} />}
              </h2>
              <div className="w-modal-sub" style={{ margin: 0 }}>
                {resolveStaffPosition(worker, dept)}
                {dept && dept.toLowerCase() !== resolveStaffPosition(worker, dept).toLowerCase()
                  ? ` · ${dept}`
                  : ''}
                {outletName ? ` · ${outletName}` : ''}
              </div>
              {worker.phone && (
                <div className="m-staff-phone w-num">
                  <Phone size={12} />
                  <span>{worker.phone}</span>
                </div>
              )}
              {getOpenToWorkStatus(worker).openToWork && (
                <div className="wp-manager-open-badge">
                  <Briefcase size={11} strokeWidth={2.5} />
                  <span>Open to work</span>
                </div>
              )}
            </div>
          </div>
          <button type="button" className="w-icon-btn" onClick={onClose} aria-label="Close">
            <X size={22} />
          </button>
        </div>

        {/* Hero Rating Card */}
        <div className="staff-rating-hero" style={{ background: ratingBg }}>
          <div style={{ minWidth: 0 }}>
            <div className="staff-rating-kicker">
              <Award size={14} />
              <span>Performance rating</span>
            </div>
            <div className="staff-rating-label">{metrics.ratingLabel}</div>
            <div className="staff-rating-sub w-num">
              {todayLog?.checked_out_at
                ? `In ${formatTime(todayLog.checked_in_at)} · Out ${formatTime(todayLog.checked_out_at)}${todayEarly?.isEarly ? ` · Early ${todayEarly.earlyLabel}` : ''}`
                : todayLog
                ? `Checked in · ${formatTime(todayLog.checked_in_at)}`
                : approvedLeaveToday
                ? `On approved leave today${approvedLeaveToday.reason ? ` · ${approvedLeaveToday.reason}` : ''}`
                : 'Not checked in today'}
            </div>
          </div>
          <div className="staff-rating-score w-num">
            {metrics.completionPct}<small>%</small>
          </div>
        </div>

        {/* 3 Big Visual Progress Bars (matches Owner/Manager UI) */}
        <div className="own-d-fillbars" style={{ marginTop: 12 }}>
          <div className="own-fillbar-card is-orange" style={{ cursor: 'default', height: 92 }}>
            <div
              className="own-fillbar-fill"
              style={{ width: `${Math.min(100, Math.max(summary.presentPct, 30))}%` }}
            />
            <div className="own-fillbar-content" style={{ padding: '13px 18px' }}>
              <div className="own-fillbar-top">
                <span className="own-fillbar-label" style={{ fontSize: 16 }}>Attendance ({monthShort})</span>
                <span className="own-fillbar-sub w-num">{summary.monthPresent} days in</span>
              </div>
              <div className="own-fillbar-bottom">
                <span className="own-fillbar-icon"><Smile size={18} /></span>
                <span className="own-fillbar-pct w-num" style={{ fontSize: 32 }}>
                  {summary.presentPct}<small>%</small>
                </span>
              </div>
            </div>
          </div>

          <div className="own-fillbar-card is-blue" style={{ cursor: 'default', height: 92 }}>
            <div
              className="own-fillbar-fill"
              style={{ width: `${Math.min(100, Math.max(metrics.completionPct, 30))}%` }}
            />
            <div className="own-fillbar-content" style={{ padding: '13px 18px' }}>
              <div className="own-fillbar-top">
                <span className="own-fillbar-label" style={{ fontSize: 16 }}>Tasks done</span>
                <span className="own-fillbar-sub w-num">
                  {metrics.completedTodayCount}/{metrics.totalTasks} today
                </span>
              </div>
              <div className="own-fillbar-bottom">
                <span className="own-fillbar-icon"><ClipboardCheck size={18} /></span>
                <span className="own-fillbar-pct w-num" style={{ fontSize: 32 }}>
                  {metrics.completionPct}<small>%</small>
                </span>
              </div>
            </div>
          </div>

          <div className="own-fillbar-card is-white" style={{ cursor: 'default', height: 92 }}>
            <div
              className="own-fillbar-fill"
              style={{ width: `${Math.min(100, Math.max(summary.onTimePct, 30))}%` }}
            />
            <div className="own-fillbar-content" style={{ padding: '13px 18px' }}>
              <div className="own-fillbar-top">
                <span className="own-fillbar-label" style={{ fontSize: 16 }}>On-time</span>
                <span className="own-fillbar-sub w-num">{summary.lateDays} late</span>
              </div>
              <div className="own-fillbar-bottom">
                <span className="own-fillbar-icon"><ThumbsUp size={18} /></span>
                <span className="own-fillbar-pct w-num" style={{ fontSize: 32 }}>
                  {summary.onTimePct}<small>%</small>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Last 7 Days Visual Bar Strip */}
        <div className="staff-7day-card">
          <div className="staff-7day-head">
            <span>Last 7 days</span>
            {lunchSchedule && (
              <span className="w-num" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Clock size={12} />
                {formatLunchWindowLabel(lunchSchedule)}
                {todayLunchReturnedAt ? ` · Back ${formatTime(todayLunchReturnedAt)}` : ''}
              </span>
            )}
          </div>
          <div className="staff-7day-row">
            {last7Days.map((d) => (
              <div
                key={d.key}
                className={`staff-7day-pill is-${d.status} ${d.isToday ? 'is-today' : ''}`}
              >
                <span className="staff-7day-lbl">{d.label}</span>
                <span className="staff-7day-num w-num">{d.dayNum}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Compact 3-column summary */}
        <div className="own-stats-white-card" style={{ marginTop: 12, padding: '14px 12px' }}>
          <div className="own-sw-col">
            <strong className="w-num" style={{ color: '#16a34a', fontSize: 24 }}>{summary.monthPresent}</strong>
            <span>Present</span>
          </div>
          <div className="own-sw-col">
            <strong className="w-num" style={{ color: '#d97706', fontSize: 24 }}>{summary.monthLeave}</strong>
            <span>Leave</span>
          </div>
          <div className="own-sw-col">
            <strong className="w-num" style={{ color: '#dc2626', fontSize: 24 }}>{summary.monthAbsent}</strong>
            <span>Absent</span>
          </div>
        </div>

        {/* Footer actions */}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 18 }}>
          <button type="button" className="w-btn w-btn-subtle w-btn-sm" onClick={onEdit}>
            <Edit3 size={15} />
            <span>Edit staff</span>
          </button>
          <button type="button" className="w-btn w-btn-primary w-btn-sm" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
