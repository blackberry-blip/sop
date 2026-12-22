import { useMemo, useState, useEffect } from 'react';
import { X, ChevronLeft, ChevronRight, CalendarCheck2, CalendarOff } from 'lucide-react';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const toDateKey = (y, m, d) =>
  `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

const formatSelectedLabel = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
};

export default function AttendanceReportModal({ open, onClose, metrics, workerName, origin }) {
  const now = useMemo(() => new Date(), []);
  const todayStr = toDateKey(now.getFullYear(), now.getMonth(), now.getDate());

  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selectedKey, setSelectedKey] = useState(todayStr);
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
      return;
    }
    if (!rendered) return;
    setClosing(true);
    const t = window.setTimeout(() => {
      setRendered(false);
      setClosing(false);
    }, 240);
    return () => window.clearTimeout(t);
  }, [open, rendered]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const presentSet = useMemo(() => new Set(metrics?.presentDates || []), [metrics?.presentDates]);
  const leaveSet = useMemo(() => new Set(metrics?.leaveDates || []), [metrics?.leaveDates]);
  const dateDetails = metrics?.dateDetails || {};

  const calendarData = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    // Convert JS getDay() (Sun=0..Sat=6) to Monday-first index (Mon=0..Sun=6)
    const startOffset = (firstOfMonth.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const cells = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ empty: true, key: `empty-${i}` });
    }

    let monthPresent = 0;
    let monthLeave = 0;
    const weeks = [];
    let currentWeekPresent = 0;
    let currentWeekDays = 0;

    for (let day = 1; day <= daysInMonth; day++) {
      const key = toDateKey(viewYear, viewMonth, day);
      const isLeave = leaveSet.has(key);
      const isPresent = !isLeave && presentSet.has(key);
      const isToday = key === todayStr;
      const isFuture = key > todayStr;

      if (isPresent) {
        monthPresent += 1;
        currentWeekPresent += 1;
      }
      if (isLeave) monthLeave += 1;

      currentWeekDays += 1;
      const dayOfWeekMon = (startOffset + day - 1) % 7;
      cells.push({
        empty: false,
        key,
        day,
        status: isLeave ? 'leave' : isPresent ? 'present' : 'none',
        isToday,
        isFuture,
      });

      if (dayOfWeekMon === 6 || day === daysInMonth) {
        weeks.push({
          label: `W${weeks.length + 1}`,
          present: currentWeekPresent,
          total: currentWeekDays,
        });
        currentWeekPresent = 0;
        currentWeekDays = 0;
      }
    }

    const daysElapsed =
      viewYear === now.getFullYear() && viewMonth === now.getMonth()
        ? now.getDate()
        : viewYear < now.getFullYear() ||
          (viewYear === now.getFullYear() && viewMonth < now.getMonth())
        ? daysInMonth
        : 0;

    const presencePct = daysElapsed > 0 ? Math.min(100, Math.round((monthPresent / daysElapsed) * 100)) : 0;

    return { cells, monthPresent, monthLeave, weeks, daysInMonth, daysElapsed, presencePct };
  }, [viewYear, viewMonth, presentSet, leaveSet, todayStr, now]);

  if (!rendered) return null;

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

  const selectedStatus = leaveSet.has(selectedKey)
    ? 'leave'
    : presentSet.has(selectedKey)
    ? 'present'
    : 'none';
  const selectedDetail = dateDetails[selectedKey];
  const hasAnyLeave = (metrics?.leaveDays || 0) > 0 || calendarData.monthLeave > 0;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const popDx = origin ? Math.round(origin.x - vw / 2) : 0;
  const popDy = origin ? Math.round(origin.y - vh / 2) : 40;
  const sheetStyle = {
    '--pop-dx': `${popDx}px`,
    '--pop-dy': `${popDy}px`,
  };

  return (
    <div
      className={`w-modal-backdrop ${closing ? 'closing' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Attendance report"
      onClick={onClose}
    >
      <div
        className={`w-modal-sheet ${closing ? 'closing' : ''}`}
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-modal-head">
          <div>
            <h2 className="w-modal-title">Attendance report</h2>
            <div className="w-modal-sub">{workerName || 'Your attendance'}</div>
          </div>
          <button
            type="button"
            className="w-icon-btn"
            onClick={onClose}
            aria-label="Close attendance report"
          >
            <X size={22} />
          </button>
        </div>

        {/* Visual Summary Boxes */}
        <div className={`w-att-summary-grid ${hasAnyLeave ? 'has-leave' : ''}`}>
          <div className="w-att-stat">
            <div className="w-att-stat-label">
              <CalendarCheck2 size={15} color="var(--w-green)" />
              <span>This month</span>
            </div>
            <div className="w-att-stat-val w-num" style={{ color: 'var(--w-green-ink)' }}>
              {calendarData.monthPresent} {calendarData.monthPresent === 1 ? 'day' : 'days'}
            </div>
          </div>

          <div className="w-att-stat">
            <div className="w-att-stat-label">
              <span>All time</span>
            </div>
            <div className="w-att-stat-val w-num">
              {metrics?.presentDays || 0} {(metrics?.presentDays || 0) === 1 ? 'day' : 'days'}
            </div>
          </div>

          {hasAnyLeave && (
            <div className="w-att-stat leave">
              <div className="w-att-stat-label">
                <CalendarOff size={15} color="var(--w-amber)" />
                <span>Leave</span>
              </div>
              <div className="w-att-stat-val w-num" style={{ color: 'var(--w-amber)' }}>
                {metrics?.leaveDays || 0}
              </div>
            </div>
          )}
        </div>

        {/* Month Navigation + Filled Calendar */}
        <div className="w-cal-card">
          <div className="w-cal-nav">
            <button
              type="button"
              className="w-icon-btn"
              onClick={prevMonth}
              aria-label="Previous month"
            >
              <ChevronLeft size={20} />
            </button>
            <div className="w-cal-month">{monthTitle}</div>
            <button
              type="button"
              className="w-icon-btn"
              onClick={nextMonth}
              aria-label="Next month"
            >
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
            {calendarData.cells.map((cell) => {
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
                    cell.status === 'leave' ? 'leave' : '',
                    cell.isToday ? 'today' : '',
                    cell.isFuture ? 'future' : '',
                    isSelected ? 'selected' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  aria-label={`${formatSelectedLabel(cell.key)}, ${
                    cell.status === 'present'
                      ? 'present'
                      : cell.status === 'leave'
                      ? 'leave'
                      : 'no record'
                  }`}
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
            {hasAnyLeave && (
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
            <strong>{formatSelectedLabel(selectedKey)}</strong>
            <span>
              {selectedStatus === 'present'
                ? selectedDetail?.completedCount > 0
                  ? `Present · ${selectedDetail.completedCount} ${
                      selectedDetail.completedCount === 1 ? 'task' : 'tasks'
                    } completed`
                  : `Present · ${selectedDetail?.stepsDone || 0} steps done`
                : selectedStatus === 'leave'
                ? 'On leave'
                : 'No attendance logged'}
            </span>
          </div>
        </div>

        {/* Visual Weekly Bar Breakdown */}
        <div className="w-cal-card" style={{ marginTop: 12 }}>
          <div className="w-chart-head">
            <span style={{ fontWeight: 800, fontSize: 15 }}>Weekly presence</span>
            <span className="w-num" style={{ fontWeight: 800, fontSize: 14, color: 'var(--w-green-ink)' }}>
              {calendarData.presencePct}% so far
            </span>
          </div>
          <div className="w-bar-chart" aria-label="Weekly attendance chart">
            {calendarData.weeks.map((w) => {
              const pct = w.total > 0 ? Math.round((w.present / w.total) * 100) : 0;
              return (
                <div key={w.label} className="w-bar-col">
                  <div className="w-bar-val w-num">{w.present}</div>
                  <div className="w-bar-track">
                    <div
                      className="w-bar-fill"
                      style={{ height: `${w.present > 0 ? Math.max(18, pct) : 4}%` }}
                    />
                  </div>
                  <div className="w-bar-lbl">{w.label}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
