import { useEffect, useMemo, useState } from 'react';
import {
  X,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Clock,
  Phone,
  CalendarCheck2,
  CalendarX2,
  Award,
} from 'lucide-react';
import { todayKey } from '../lib/api.js';
import { computeWorkerMetrics } from '../lib/workerStats.js';
import { getWorkerDepartment } from '../lib/departments.js';
import { getWorkerWorkHours, evaluateEarlyCheckOut } from '../lib/attendance.js';
import {
  getWorkerLunchSchedule,
  formatLunchWindowLabel,
  getTodayLunchReturn,
} from '../lib/lunchBreak.js';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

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

const formatDateLabel = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
};

export default function StaffDetailsModal({
  worker,
  sops = [],
  completions = [],
  attendanceLogs = [],
  outletName = '',
  origin,
  closing,
  onEdit,
  onClose,
}) {
  const now = useMemo(() => new Date(), []);
  const todayStr = todayKey();

  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selectedKey, setSelectedKey] = useState(todayStr);

  useEffect(() => {
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedKey(todayStr);
  }, [worker?.id, now, todayStr]);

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

  const leaveSet = useMemo(() => new Set(metrics.leaveDates || []), [metrics.leaveDates]);

  const joinKey = useMemo(() => {
    if (!worker?.created_at) return null;
    const dt = new Date(worker.created_at);
    if (Number.isNaN(dt.getTime())) return null;
    return toDateKey(dt.getFullYear(), dt.getMonth(), dt.getDate());
  }, [worker?.created_at]);

  const calendar = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startOffset = (firstOfMonth.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const isCurrentMonth = viewYear === now.getFullYear() && viewMonth === now.getMonth();
    const isPastMonth =
      viewYear < now.getFullYear() ||
      (viewYear === now.getFullYear() && viewMonth < now.getMonth());
    const elapsedDay = isCurrentMonth ? now.getDate() : isPastMonth ? daysInMonth : 0;

    // Determine tracking start key inside this month so newly added staff don't get fake absences
    const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
    let trackingStartKey = `${monthPrefix}01`;
    if (joinKey && joinKey > trackingStartKey) {
      trackingStartKey = joinKey;
    }
    // If staff has records earlier than joinKey in this month, include from earliest record
    for (const dk of presentSet) {
      if (dk.startsWith(monthPrefix) && dk < trackingStartKey) trackingStartKey = dk;
    }
    for (const dk of leaveSet) {
      if (dk.startsWith(monthPrefix) && dk < trackingStartKey) trackingStartKey = dk;
    }

    const cells = [];
    for (let i = 0; i < startOffset; i += 1) {
      cells.push({ empty: true, key: `e-${i}` });
    }

    let monthPresent = 0;
    let monthAbsent = 0;
    let monthLeave = 0;
    let monthEarly = 0;

    for (let day = 1; day <= daysInMonth; day += 1) {
      const key = toDateKey(viewYear, viewMonth, day);
      const isLeave = leaveSet.has(key);
      const isPresent = !isLeave && presentSet.has(key);
      const isToday = key === todayStr;
      const isFuture = key > todayStr;
      const isElapsed = day <= elapsedDay && key >= trackingStartKey;
      const isAbsent = !isPresent && !isLeave && isElapsed;

      if (isPresent) {
        monthPresent += 1;
        const dayLog = logsByDay.get(key);
        if (evaluateEarlyCheckOut(dayLog, workHours)?.isEarly) {
          monthEarly += 1;
        }
      } else if (isLeave) monthLeave += 1;
      else if (isAbsent) monthAbsent += 1;

      cells.push({
        empty: false,
        key,
        day,
        status: isLeave ? 'leave' : isPresent ? 'present' : isAbsent ? 'absent' : 'none',
        isToday,
        isFuture,
      });
    }

    const totalTracked = monthPresent + monthAbsent + monthLeave;
    const presentPct = totalTracked > 0 ? Math.round((monthPresent / totalTracked) * 100) : 0;
    const leavePct = totalTracked > 0 ? Math.round((monthLeave / totalTracked) * 100) : 0;
    const absentPct = totalTracked > 0 ? Math.max(0, 100 - presentPct - leavePct) : 0;

    return { cells, monthPresent, monthAbsent, monthLeave, monthEarly, totalTracked, presentPct, leavePct, absentPct };
  }, [viewYear, viewMonth, now, todayStr, presentSet, leaveSet, joinKey, logsByDay, workHours]);

  const monthTitle = new Date(viewYear, viewMonth, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const selectedLog = logsByDay.get(selectedKey);
  const selectedEarly = evaluateEarlyCheckOut(selectedLog, workHours);
  const selectedTaskDetail = metrics.dateDetails?.[selectedKey];
  const selectedCell = calendar.cells.find((c) => !c.empty && c.key === selectedKey);
  const selectedStatus = selectedCell?.status || (presentSet.has(selectedKey) ? 'present' : leaveSet.has(selectedKey) ? 'leave' : 'none');

  const ratingColor =
    metrics.ratingTone === 'good'
      ? '#065f46'
      : metrics.ratingTone === 'warn'
      ? '#52524e'
      : metrics.ratingTone === 'bad'
      ? '#dc2626'
      : 'var(--w-muted)';

  const ratingBg =
    metrics.ratingTone === 'good'
      ? '#ffffff'
      : metrics.ratingTone === 'warn'
      ? '#ffffff'
      : metrics.ratingTone === 'bad'
      ? '#ffffff'
      : 'rgba(255, 255, 255, 0.72)';

  const dept = getWorkerDepartment(worker);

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
      aria-label={`${worker.full_name} details`}
    >
      <div
        className={`w-modal-sheet ${closing ? 'closing' : ''}`}
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with avatar + live today check-in tick */}
        <div className="w-modal-head" style={{ alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 13, minWidth: 0, flex: 1 }}>
            <div className="m-avatar-wrap m-avatar-lg">
              <div className="m-avatar-circle m-avatar-lg">
                {worker.full_name?.[0] || 'E'}
              </div>
              {todayLog && (
                <span
                  className={`m-avatar-tick is-lg ${todayLog.checked_out_at ? 'is-out' : ''}`}
                  title={todayLog.checked_out_at ? 'Checked out today' : 'Checked in today'}
                  aria-label={todayLog.checked_out_at ? 'Checked out today' : 'Checked in today'}
                >
                  <Check size={12} strokeWidth={3.5} />
                </span>
              )}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <h2 className="w-modal-title" style={{ marginBottom: 2 }}>
                {worker.full_name}
              </h2>
              <div className="w-modal-sub" style={{ margin: 0 }}>
                {worker.worker_role || 'Staff'} · {dept}
                {outletName ? ` · ${outletName}` : ''}
              </div>
              {worker.phone && (
                <div className="m-staff-phone w-num">
                  <Phone size={12} />
                  <span>{worker.phone}</span>
                </div>
              )}
            </div>
          </div>
          <button type="button" className="w-icon-btn" onClick={onClose} aria-label="Close">
            <X size={22} />
          </button>
        </div>

        {/* Today check-in / check-out status pill */}
        {(() => {
          let durText = '';
          if (todayLog?.checked_in_at && todayLog?.checked_out_at) {
            const mins = Math.max(0, Math.round((new Date(todayLog.checked_out_at) - new Date(todayLog.checked_in_at)) / 60000));
            const h = Math.floor(mins / 60);
            const m = mins % 60;
            durText = h > 0 ? ` (${h}h ${m}m)` : ` (${m}m)`;
          }
          const isIn = Boolean(todayLog && !todayLog.checked_out_at);
          return (
            <div className={`m-today-status ${isIn ? 'is-in' : 'is-out'}`}>
              {todayLog?.checked_out_at ? (
                <>
                  <Check size={16} strokeWidth={3} />
                  <span className="w-num">
                    In {formatTime(todayLog.checked_in_at)} · Out {formatTime(todayLog.checked_out_at)}{durText}
                    {todayEarly?.isEarly ? (
                      <span style={{ color: '#dc2626', fontWeight: 800 }}>
                        {` · Left ${todayEarly.earlyLabel} early`}
                      </span>
                    ) : null}
                  </span>
                </>
              ) : todayLog ? (
                <>
                  <Check size={16} strokeWidth={3} />
                  <span className="w-num">Checked in today · {formatTime(todayLog.checked_in_at)}</span>
                </>
              ) : (
                <>
                  <Clock size={16} />
                  <span>Not checked in yet today</span>
                </>
              )}
            </div>
          );
        })()}

        {lunchSchedule && (
          <div className="m-today-status is-lunch w-num" style={{ marginTop: 8 }}>
            <Clock size={15} />
            <span>
              Lunch: {formatLunchWindowLabel(lunchSchedule)} ({lunchSchedule.durationMinutes} min)
              {todayLunchReturnedAt ? ` · Back ${formatTime(todayLunchReturnedAt)}` : ''}
            </span>
          </div>
        )}

        {/* At-a-glance Present / Absent / Work Rating tiles */}
        <div className="m-staff-stats-grid">
          <div className="m-staff-stat is-present">
            <div className="m-staff-stat-head">
              <CalendarCheck2 size={14} />
              <span>Present</span>
            </div>
            <div className="m-staff-stat-val w-num">{calendar.monthPresent}</div>
            <div className="m-staff-stat-sub">
              {calendar.monthPresent === 1 ? 'day' : 'days'}
            </div>
          </div>

          <div className="m-staff-stat is-absent">
            <div className="m-staff-stat-head">
              <CalendarX2 size={14} />
              <span>Absent</span>
            </div>
            <div className="m-staff-stat-val w-num">{calendar.monthAbsent}</div>
            <div className="m-staff-stat-sub">
              {calendar.monthAbsent === 1 ? 'day' : 'days'}
            </div>
          </div>

          <div className="m-staff-stat" style={{ background: ratingBg, color: ratingColor }}>
            <div className="m-staff-stat-head">
              <Award size={14} />
              <span>Rating</span>
            </div>
            <div className="m-staff-stat-val" style={{ fontSize: metrics.ratingLabel.length > 6 ? 17 : 22 }}>
              {metrics.ratingLabel}
            </div>
            <div className="m-staff-stat-sub w-num">
              {metrics.totalTasks > 0 ? `${metrics.completionPct}% done` : '0 assigned'}
            </div>
          </div>
        </div>

        {/* Stacked Present / Leave / Absent bar */}
        <div className="m-att-bar-wrap">
          <div className="m-att-bar-head w-num">
            <span>{monthTitle} attendance</span>
            <span>{calendar.presentPct}% present</span>
          </div>
          <div className="m-att-bar" aria-label="Monthly attendance breakdown">
            {calendar.totalTracked > 0 ? (
              <>
                {calendar.monthPresent > 0 && (
                  <div
                    className="m-att-seg is-present"
                    style={{ width: `${calendar.presentPct}%` }}
                  />
                )}
                {calendar.monthLeave > 0 && (
                  <div
                    className="m-att-seg is-leave"
                    style={{ width: `${calendar.leavePct}%` }}
                  />
                )}
                {calendar.monthAbsent > 0 && (
                  <div
                    className="m-att-seg is-absent"
                    style={{ width: `${calendar.absentPct}%` }}
                  />
                )}
              </>
            ) : (
              <div className="m-att-seg is-empty" style={{ width: '100%' }} />
            )}
          </div>
          {(calendar.monthLeave > 0 || calendar.monthEarly > 0) && (
            <div className="m-att-leave-note w-num" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {calendar.monthLeave > 0 && (
                <span>{calendar.monthLeave} leave day{calendar.monthLeave === 1 ? '' : 's'}</span>
              )}
              {calendar.monthEarly > 0 && (
                <span style={{ color: '#dc2626', fontWeight: 800 }}>
                  {calendar.monthEarly} early check-out{calendar.monthEarly === 1 ? '' : 's'}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Interactive Monthly Calendar */}
        <div className="w-cal-card">
          <div className="w-cal-nav">
            <button type="button" className="w-icon-btn" onClick={prevMonth} aria-label="Previous month">
              <ChevronLeft size={20} />
            </button>
            <div className="w-cal-month">{monthTitle}</div>
            <button type="button" className="w-icon-btn" onClick={nextMonth} aria-label="Next month">
              <ChevronRight size={20} />
            </button>
          </div>

          <div className="w-cal-weekdays">
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="w-cal-wd">
                {wd}
              </div>
            ))}
          </div>

          <div className="w-cal-grid">
            {calendar.cells.map((cell) => {
              if (cell.empty) return <div key={cell.key} />;
              const isSelected = selectedKey === cell.key;
              return (
                <button
                  key={cell.key}
                  type="button"
                  onClick={() => setSelectedKey(cell.key)}
                  className={[
                    'w-cal-day',
                    'w-num',
                    cell.status === 'present' ? 'present' : '',
                    cell.status === 'absent' ? 'absent' : '',
                    cell.status === 'leave' ? 'leave' : '',
                    cell.isToday ? 'today' : '',
                    cell.isFuture ? 'future' : '',
                    isSelected ? 'selected' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          <div className="w-cal-legend">
            <span className="w-legend-item">
              <span className="w-legend-dot present" />
              Present
            </span>
            <span className="w-legend-item">
              <span className="w-legend-dot absent" />
              Absent
            </span>
            {calendar.monthLeave > 0 && (
              <span className="w-legend-item">
                <span className="w-legend-dot leave" />
                Leave
              </span>
            )}
            <span className="w-legend-item">
              <span className="w-legend-dot today" />
              Today
            </span>
          </div>

          <div className="w-cal-detail w-num">
            <strong>{formatDateLabel(selectedKey)}</strong>
            <span>
              {selectedStatus === 'present'
                ? (
                  <>
                    {[
                      'Present',
                      selectedLog?.checked_in_at ? `In ${formatTime(selectedLog.checked_in_at)}` : null,
                      selectedLog?.checked_out_at ? `Out ${formatTime(selectedLog.checked_out_at)}` : null,
                      selectedTaskDetail?.completedCount > 0
                        ? `${selectedTaskDetail.completedCount} ${selectedTaskDetail.completedCount === 1 ? 'task' : 'tasks'} done`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    {selectedEarly?.isEarly ? (
                      <span style={{ color: '#dc2626', fontWeight: 800 }}>
                        {` · Left ${selectedEarly.earlyLabel} early`}
                      </span>
                    ) : null}
                  </>
                )
                : selectedStatus === 'leave'
                ? 'On leave'
                : selectedStatus === 'absent'
                ? 'Absent'
                : 'Upcoming'}
            </span>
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
