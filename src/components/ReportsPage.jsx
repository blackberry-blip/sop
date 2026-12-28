import { useState, useMemo, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  TrendingUp,
  TrendingDown,
  Minus,
  Check,
  AlertTriangle,
  CalendarDays,
  Download,
  SlidersHorizontal,
  Award,
  ArrowRightLeft,
  X,
} from 'lucide-react';
import { getWorkerDepartment, getSopDepartment } from '../lib/departments.js';
import { formatDurationMinutes } from '../lib/attendance.js';
import { computeWorkerMetrics } from '../lib/workerStats.js';
import { buildMonthlyReportData, exportReportExcel, exportReportPdf } from '../lib/reports.js';
import { formatDateRangeShort } from '../lib/handovers.js';

function getOffsetPeriod(year, month, offset) {
  const d = new Date(year, month + offset, 1);
  return {
    year: d.getFullYear(),
    month: d.getMonth(),
    shortLabel: d.toLocaleDateString(undefined, { month: 'short' }),
  };
}

function getPctDelta(current, previous, hasPrevData) {
  if (!hasPrevData) return { dir: 'flat', text: 'No data last month' };
  const diff = Math.round(current - previous);
  if (diff > 0) return { dir: 'up', text: `+${diff}% vs last month` };
  if (diff < 0) return { dir: 'down', text: `${diff}% vs last month` };
  return { dir: 'flat', text: 'Same as last month' };
}

function getDurationDelta(currMins, prevMins, hasPrevData) {
  if (!hasPrevData && currMins === 0) return { dir: 'flat', text: 'No overtime last month' };
  const diff = Math.round(currMins - prevMins);
  if (diff > 0) return { dir: 'up', text: `+${formatDurationMinutes(diff)} vs last month` };
  if (diff < 0) return { dir: 'down', text: `-${formatDurationMinutes(Math.abs(diff))} vs last month` };
  return { dir: 'flat', text: 'Same as last month' };
}

function DeltaLine({ dir, text, tone = 'auto' }) {
  const Icon = dir === 'up' ? TrendingUp : dir === 'down' ? TrendingDown : Minus;
  const resolvedTone =
    tone === 'neutral'
      ? 'is-neutral'
      : tone === 'inverse'
      ? dir === 'up'
        ? 'is-amber'
        : dir === 'down'
        ? 'is-green'
        : 'is-neutral'
      : dir === 'up'
      ? 'is-green'
      : dir === 'down'
      ? 'is-red'
      : 'is-neutral';

  return (
    <div className={`rpt-delta ${resolvedTone} w-num`}>
      <Icon size={13} strokeWidth={2.4} />
      <span>{text}</span>
    </div>
  );
}

/**
 * Clean inline SVG donut/pie chart for Attendance and On-time check-ins.
 */
function MiniPieChart({ segments = [], size = 64, strokeWidth = 10, centerText = '', showLegend = true }) {
  const total = segments.reduce((sum, seg) => sum + Math.max(0, Number(seg.value) || 0), 0);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className={`rpt-pie-wrap ${showLegend ? 'with-legend' : ''}`}>
      <div className="rpt-pie-svg-box" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="rpt-pie-svg"
          role="img"
          aria-label={segments.map((s) => `${s.label}: ${s.value}`).join(', ')}
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(20, 20, 20, 0.08)"
            strokeWidth={strokeWidth}
          />
          {total > 0 &&
            segments.map((seg) => {
              const val = Math.max(0, Number(seg.value) || 0);
              if (val <= 0) return null;
              const frac = val / total;
              const dash = frac * circumference;
              const el = (
                <circle
                  key={seg.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${dash} ${circumference}`}
                  strokeDashoffset={-offset}
                  strokeLinecap="butt"
                  transform={`rotate(-90 ${size / 2} ${size / 2})`}
                />
              );
              offset += dash;
              return el;
            })}
        </svg>
        {centerText ? (
          <span className="rpt-pie-center w-num">{centerText}</span>
        ) : null}
      </div>

      {showLegend && (
        <div className="rpt-pie-legend w-num">
          {segments.map((seg) => (
            <div key={seg.label} className="rpt-pie-legend-item">
              <span className="rpt-pie-dot" style={{ backgroundColor: seg.color }} />
              <span className="rpt-pie-legend-label">{seg.label}</span>
              <span className="rpt-pie-legend-val">{seg.value}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function FourMonthBarChart({ series, activeLabel, unitLabel = '', valueFormatter, barTone = 'ink', height = 104 }) {
  const numericVals = series.map((s) => (s.value === null || s.value === undefined ? 0 : s.value));
  const maxVal = Math.max(1, ...numericVals);
  return (
    <div className="rpt-chart" aria-label={`4-month ${unitLabel} comparison`}>
      <div className="rpt-chart-bars" style={{ height }}>
        {series.map((item) => {
          const isMissing = item.value === null || item.value === undefined;
          const numeric = isMissing ? 0 : item.value;
          const pct = !isMissing && numeric > 0 ? Math.max(12, Math.round((numeric / maxVal) * 100)) : 4;
          const isCurrent = item.isCurrent;
          const display = isMissing
            ? '—'
            : valueFormatter
            ? valueFormatter(numeric)
            : String(numeric);
          return (
            <div key={item.key} className={`rpt-chart-col ${isCurrent ? 'is-current' : ''}`}>
              <div className="rpt-chart-val w-num">{display}</div>
              <div className="rpt-chart-track">
                <div
                  className={`rpt-chart-bar is-${barTone} ${isCurrent ? 'is-current' : ''} ${
                    isMissing || numeric === 0 ? 'is-empty' : ''
                  }`}
                  style={{ height: `${pct}%` }}
                  title={`${item.fullLabel}: ${display}`}
                />
              </div>
              <div className="rpt-chart-lbl">{item.shortLabel}</div>
            </div>
          );
        })}
      </div>
      {activeLabel && <div className="rpt-chart-caption">{activeLabel}</div>}
    </div>
  );
}

function SopStackedBar({ onTime = 0, late = 0, flexible = 0, pending = 0, rejected = 0, height = 10 }) {
  const total = Math.max(0, onTime + late + flexible + pending);
  if (total === 0) {
    return (
      <div className="rpt-stack-bar" style={{ height }} aria-label="No scheduled tasks">
        <div className="rpt-stack-seg is-pending" style={{ width: '100%' }} />
      </div>
    );
  }
  const segments = [
    { key: 'onTime', val: onTime, cls: 'is-ontime', label: `${onTime} on time` },
    { key: 'late', val: late, cls: 'is-late', label: `${late} late` },
    { key: 'flexible', val: flexible, cls: 'is-flex', label: `${flexible} flexible` },
    { key: 'pending', val: pending, cls: 'is-pending', label: `${pending} missed/pending` },
  ].filter((s) => s.val > 0);
  const titleParts = segments.map((s) => s.label);
  if (rejected > 0) titleParts.push(`${rejected} redo`);

  return (
    <div className="rpt-stack-bar" style={{ height }} title={titleParts.join(' · ')} role="img" aria-label={titleParts.join(', ')}>
      {segments.map((s) => (
        <div
          key={s.key}
          className={`rpt-stack-seg ${s.cls}`}
          style={{ width: `${(s.val / total) * 100}%` }}
        />
      ))}
    </div>
  );
}

export default function ReportsPage({
  onBack,
  restaurant,
  outlet,
  workers = [],
  allWorkers = null,
  sops = [],
  completions = [],
  attendanceLogs = [],
  queries = [],
  handovers = [],
  leaves = [],
}) {
  const now = new Date();
  const [period, setPeriod] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [detailView, setDetailView] = useState(null); // null | 'attendance' | 'ontime' | 'overtime' | 'sops' | 'ratings' | 'handovers'
  const [showSubLog, setShowSubLog] = useState(false);
  const [attSubTab, setAttSubTab] = useState('staff'); // 'staff' | 'daily' | 'leave'
  const [exportNotice, setExportNotice] = useState(null);

  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showCalendarMenu, setShowCalendarMenu] = useState(false);
  const [showFilterMenu, setShowFilterMenu] = useState(false);

  const exportWrapRef = useRef(null);
  const calendarWrapRef = useRef(null);
  const filterWrapRef = useRef(null);

  useEffect(() => {
    if (!exportNotice) return;
    const t = window.setTimeout(() => setExportNotice(null), 3000);
    return () => window.clearTimeout(t);
  }, [exportNotice]);

  useEffect(() => {
    setShowSubLog(false);
  }, [detailView]);

  // Close popovers on outside click / Escape
  useEffect(() => {
    if (!showExportMenu && !showCalendarMenu && !showFilterMenu) return undefined;
    const handlePointerDown = (e) => {
      if (showExportMenu && exportWrapRef.current && !exportWrapRef.current.contains(e.target)) {
        setShowExportMenu(false);
      }
      if (showCalendarMenu && calendarWrapRef.current && !calendarWrapRef.current.contains(e.target)) {
        setShowCalendarMenu(false);
      }
      if (showFilterMenu && filterWrapRef.current && !filterWrapRef.current.contains(e.target)) {
        setShowFilterMenu(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        setShowExportMenu(false);
        setShowCalendarMenu(false);
        setShowFilterMenu(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [showExportMenu, showCalendarMenu, showFilterMenu]);

  const departments = useMemo(() => {
    const set = new Set();
    workers.forEach((w) => set.add(getWorkerDepartment(w)));
    sops.forEach((s) => set.add(getSopDepartment(s)));
    return Array.from(set).filter(Boolean).sort((a, b) => a.localeCompare(b));
  }, [workers, sops]);

  // Build selected month + prior 3 months for clean MoM comparisons and 4-month charts
  const monthlySeries = useMemo(() => {
    return [-3, -2, -1, 0].map((offset) => {
      const p = getOffsetPeriod(period.year, period.month, offset);
      const data = buildMonthlyReportData({
        year: p.year,
        month: p.month,
        workers,
        sops,
        completions,
        attendanceLogs,
        queries,
        leaves,
        departmentFilter,
      });
      return {
        key: `${p.year}-${String(p.month + 1).padStart(2, '0')}`,
        shortLabel: p.shortLabel,
        fullLabel: data.monthLabel,
        isCurrent: offset === 0,
        data,
      };
    });
  }, [period.year, period.month, workers, sops, completions, attendanceLogs, queries, leaves, departmentFilter]);

  const report = monthlySeries[3].data;
  const prevReport = monthlySeries[2].data;
  const { kpis } = report;
  const prevKpis = prevReport.kpis;

  const isAtCurrentMonth =
    period.year === now.getFullYear() && period.month === now.getMonth();

  const shiftMonth = (delta) => {
    setPeriod((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      const maxDate = new Date(now.getFullYear(), now.getMonth(), 1);
      if (d > maxDate) return prev;
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const orgName = restaurant?.name || 'Churmuri Task';
  const outletName = outlet?.name || 'All Outlets';

  const handleExportExcel = () => {
    setShowExportMenu(false);
    try {
      exportReportExcel(report, { orgName, outletName });
      setExportNotice({ type: 'ok', text: `Excel saved · ${report.monthLabel}` });
    } catch (err) {
      setExportNotice({ type: 'err', text: err?.message || 'Could not generate Excel file.' });
    }
  };

  const handleExportPdf = () => {
    setShowExportMenu(false);
    try {
      exportReportPdf(report, { orgName, outletName });
      setExportNotice({ type: 'ok', text: `PDF saved · ${report.monthLabel}` });
    } catch (err) {
      setExportNotice({ type: 'err', text: err?.message || 'Could not generate PDF file.' });
    }
  };

  // Staff ratings (moved from Staff Profile details modal -> Reports)
  const staffRatings = useMemo(() => {
    const filteredWorkers =
      departmentFilter === 'All'
        ? workers
        : workers.filter((w) => getWorkerDepartment(w) === departmentFilter);

    return filteredWorkers
      .map((w) => {
        const wSops = sops.filter((s) => (s.assigned_to || []).includes(w.id));
        const wComps = completions.filter((c) => c.worker_id === w.id);
        const metrics = computeWorkerMetrics(wSops, wComps, w);
        return {
          id: w.id,
          name: w.full_name || 'Staff',
          department: getWorkerDepartment(w),
          completionPct: metrics.completionPct,
          totalTasks: metrics.totalTasks,
          completedTodayCount: metrics.completedTodayCount,
          ratingLabel: metrics.ratingLabel,
          ratingTone: metrics.ratingTone,
        };
      })
      .sort((a, b) => {
        if (a.totalTasks === 0 && b.totalTasks > 0) return 1;
        if (b.totalTasks === 0 && a.totalTasks > 0) return -1;
        return b.completionPct - a.completionPct || a.name.localeCompare(b.name);
      });
  }, [workers, sops, completions, departmentFilter]);

  const ratingsSummary = useMemo(() => {
    const active = staffRatings.filter((r) => r.totalTasks > 0);
    const avgPct = active.length
      ? Math.round(active.reduce((sum, r) => sum + r.completionPct, 0) / active.length)
      : 0;
    const good = active.filter((r) => r.ratingTone === 'good').length;
    const warn = active.filter((r) => r.ratingTone === 'warn').length;
    const bad = active.filter((r) => r.ratingTone === 'bad').length;
    return { activeCount: active.length, avgPct, good, warn, bad };
  }, [staffRatings]);

  // Handed-over tasks overlapping the selected month
  const monthHandovers = useMemo(() => {
    const pad = (n) => String(n).padStart(2, '0');
    const daysInMonth = new Date(period.year, period.month + 1, 0).getDate();
    const monthStart = `${period.year}-${pad(period.month + 1)}-01`;
    const monthEnd = `${period.year}-${pad(period.month + 1)}-${pad(daysInMonth)}`;
    const lookupList = allWorkers && allWorkers.length > 0 ? allWorkers : workers;
    const workerMap = new Map(lookupList.map((w) => [w.id, w]));
    const sopMap = new Map(sops.map((s) => [s.id, s]));

    return handovers
      .filter((h) => {
        if (!h || h.status === 'cancelled') return false;
        const start = String(h.start_date || '');
        const end = String(h.end_date || start);
        if (!start) return false;
        return start <= monthEnd && end >= monthStart;
      })
      .map((h) => {
        const fromW = workerMap.get(h.from_worker_id);
        const toW = workerMap.get(h.to_worker_id);
        const sop = sopMap.get(h.sop_id);
        const dept = sop ? getSopDepartment(sop) : fromW ? getWorkerDepartment(fromW) : 'General';
        const isLeave = h.source === 'leave' || Boolean(h.leave_request_id);
        return {
          id: h.id,
          fromName: fromW?.full_name || 'Staff',
          toName: toW?.full_name || 'Staff',
          taskTitle: sop?.title || 'Task',
          department: dept,
          dateRange: formatDateRangeShort(h.start_date, h.end_date),
          startDate: h.start_date || '',
          isLeave,
          reason: h.reason && !/^Leave cover:/i.test(h.reason) ? String(h.reason) : '',
        };
      })
      .filter((r) => departmentFilter === 'All' || r.department === departmentFilter)
      .sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)));
  }, [handovers, workers, allWorkers, sops, period.year, period.month, departmentFilter]);

  const handoverSummary = useMemo(() => {
    const leaveCount = monthHandovers.filter((h) => h.isLeave).length;
    const manualCount = monthHandovers.length - leaveCount;
    return { total: monthHandovers.length, leaveCount, manualCount };
  }, [monthHandovers]);

  // MoM trend calculations
  const prevTrackedDays = prevKpis.totalPresent + prevKpis.totalAbsent;
  const attendanceDelta = getPctDelta(kpis.attendancePct, prevKpis.attendancePct, prevTrackedDays > 0);
  const onTimeCheckInDelta = getPctDelta(
    kpis.onTimeCheckInPct,
    prevKpis.onTimeCheckInPct,
    prevKpis.totalPresent > 0
  );
  const overtimeDelta = getDurationDelta(
    kpis.totalOvertimeMinutes,
    prevKpis.totalOvertimeMinutes,
    prevKpis.totalOvertimeMinutes > 0
  );
  const sopOnTimeDelta =
    kpis.sopOnTimePct === null
      ? { dir: 'flat', text: kpis.totalSopNoDueTime > 0 ? 'Only flexible tasks' : 'No due tasks completed' }
      : getPctDelta(
          kpis.sopOnTimePct,
          prevKpis.sopOnTimePct ?? 0,
          prevKpis.sopOnTimePct !== null && prevKpis.totalSopDueCompleted > 0
        );

  // Pie chart segments
  const onTimeCount = Math.max(0, kpis.totalPresent - kpis.totalLateCheckIns);
  const attendancePieSegments = [
    { label: 'Present', value: kpis.totalPresent, color: '#f1522a' },
    { label: 'Absent', value: kpis.totalAbsent, color: '#ef4444' },
    ...(kpis.totalLeaveDays > 0
      ? [{ label: 'Leave', value: kpis.totalLeaveDays, color: '#f59e0b' }]
      : []),
  ];
  const onTimePieSegments = [
    { label: 'On time', value: onTimeCount, color: '#4a66d6' },
    { label: 'Late', value: kpis.totalLateCheckIns, color: '#f59e0b' },
  ];

  // 4-month bar chart series
  const overtimeChartData = useMemo(
    () =>
      monthlySeries.map((m) => ({
        key: m.key,
        shortLabel: m.shortLabel,
        fullLabel: m.fullLabel,
        isCurrent: m.isCurrent,
        value: m.data.kpis.totalOvertimeMinutes,
      })),
    [monthlySeries]
  );

  const sopChartData = useMemo(
    () =>
      monthlySeries.map((m) => ({
        key: m.key,
        shortLabel: m.shortLabel,
        fullLabel: m.fullLabel,
        isCurrent: m.isCurrent,
        value: m.data.kpis.sopOnTimePct,
      })),
    [monthlySeries]
  );

  const formatShortHours = (mins) => {
    if (!mins) return '0h';
    if (mins < 60) return `${mins}m`;
    const hrs = Math.round((mins / 60) * 10) / 10;
    return `${hrs % 1 === 0 ? hrs.toFixed(0) : hrs.toFixed(1)}h`;
  };

  const otStaff = useMemo(
    () => report.staffRows.filter((s) => s.overtimeMinutes > 0),
    [report.staffRows]
  );
  const lateCheckInLogs = useMemo(
    () => report.attendanceLogRows.filter((l) => l.isLate),
    [report.attendanceLogRows]
  );

  const detailTitleMap = {
    attendance: 'Attendance',
    ontime: 'On-time check-ins',
    overtime: 'Overtime',
    sops: 'SOP on-time',
    ratings: 'Staff ratings',
    handovers: 'Handed-over tasks',
  };

  const handleBack = () => {
    if (detailView) {
      setDetailView(null);
      return;
    }
    onBack();
  };

  const ratingBadgeClass = (tone) => {
    if (tone === 'good') return 'is-green';
    if (tone === 'warn') return 'is-amber';
    if (tone === 'bad') return 'is-red';
    return 'is-neutral';
  };

  return (
    <div
      className="rpt-shell"
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
    >
      {/* Top Line: Back + Title | Calendar icon + Filter icon + Export dropdown on right edge */}
      <div className="rpt-header">
        <div className="rpt-header-left">
          <button
            type="button"
            className="w-icon-btn rpt-back-btn"
            onClick={handleBack}
            aria-label={detailView ? 'Back to Reports' : 'Back to Today'}
          >
            <ArrowLeft size={20} strokeWidth={2.2} />
          </button>
          <div style={{ minWidth: 0 }}>
            <h1 className="rpt-title">{detailView ? detailTitleMap[detailView] : 'Reports'}</h1>
            <div className="rpt-sub w-num">
              {report.monthLabel}
              {departmentFilter !== 'All' ? ` · ${departmentFilter}` : ''}
            </div>
          </div>
        </div>

        <div className="rpt-header-actions">
          {/* Calendar icon popover */}
          <div className="rpt-menu-wrap" ref={calendarWrapRef}>
            <button
              type="button"
              className={`rpt-icon-btn ${showCalendarMenu ? 'active' : ''}`}
              onClick={() => {
                setShowCalendarMenu((v) => !v);
                setShowFilterMenu(false);
                setShowExportMenu(false);
              }}
              aria-expanded={showCalendarMenu}
              aria-haspopup="true"
              aria-label="Change month"
              title="Change month"
            >
              <CalendarDays size={18} />
            </button>

            {showCalendarMenu && (
              <div className="rpt-menu-pop rpt-calendar-pop" role="dialog" aria-label="Select month">
                <div className="rpt-pop-label">Select month</div>
                <div className="rpt-month-picker">
                  <button
                    type="button"
                    className="rpt-month-btn"
                    onClick={() => shiftMonth(-1)}
                    aria-label="Previous month"
                  >
                    <ChevronLeft size={17} />
                  </button>
                  <div className="rpt-month-label w-num">{report.monthLabel}</div>
                  <button
                    type="button"
                    className="rpt-month-btn"
                    onClick={() => shiftMonth(1)}
                    disabled={isAtCurrentMonth}
                    aria-label="Next month"
                  >
                    <ChevronRight size={17} />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Filter icon popover (Departments) */}
          <div className="rpt-menu-wrap" ref={filterWrapRef}>
            <button
              type="button"
              className={`rpt-icon-btn ${departmentFilter !== 'All' || showFilterMenu ? 'active' : ''}`}
              onClick={() => {
                setShowFilterMenu((v) => !v);
                setShowCalendarMenu(false);
                setShowExportMenu(false);
              }}
              aria-expanded={showFilterMenu}
              aria-haspopup="true"
              aria-label="Filter by department"
              title="Filter by department"
            >
              <SlidersHorizontal size={17} />
              {departmentFilter !== 'All' && <span className="rpt-icon-dot" />}
            </button>

            {showFilterMenu && (
              <div className="rpt-menu-pop rpt-filter-pop" role="dialog" aria-label="Department filter">
                <div className="m-filter-pop-head">
                  <span>Department</span>
                  {departmentFilter !== 'All' && (
                    <button
                      type="button"
                      className="m-filter-reset-btn"
                      onClick={() => {
                        setDepartmentFilter('All');
                        setShowFilterMenu(false);
                      }}
                    >
                      Reset
                    </button>
                  )}
                </div>
                <div className="m-filter-chip-grid">
                  <button
                    type="button"
                    className={`m-chip-btn ${departmentFilter === 'All' ? 'active' : ''}`}
                    onClick={() => {
                      setDepartmentFilter('All');
                      setShowFilterMenu(false);
                    }}
                  >
                    All
                  </button>
                  {departments.map((dept) => (
                    <button
                      key={dept}
                      type="button"
                      className={`m-chip-btn ${departmentFilter === dept ? 'active' : ''}`}
                      onClick={() => {
                        setDepartmentFilter(dept);
                        setShowFilterMenu(false);
                      }}
                    >
                      {dept}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Export dropdown button on right edge */}
          <div className="rpt-menu-wrap" ref={exportWrapRef}>
            <button
              type="button"
              className="w-btn w-btn-primary w-btn-sm rpt-export-btn"
              onClick={() => {
                setShowExportMenu((v) => !v);
                setShowCalendarMenu(false);
                setShowFilterMenu(false);
              }}
              aria-expanded={showExportMenu}
              aria-haspopup="menu"
              aria-label="Export report"
            >
              <Download size={15} />
              <span>Export</span>
            </button>

            {showExportMenu && (
              <div className="rpt-menu-pop rpt-export-pop" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className="rpt-menu-item"
                  onClick={handleExportExcel}
                >
                  <FileSpreadsheet size={16} color="#4a66d6" />
                  <span>Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="rpt-menu-item"
                  onClick={handleExportPdf}
                >
                  <FileText size={16} color="#f1522a" />
                  <span>PDF (.pdf)</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Active department tag if filtered */}
      {departmentFilter !== 'All' && (
        <div className="m-active-filters" style={{ marginTop: -6 }}>
          <button
            type="button"
            className="m-active-filter-tag"
            onClick={() => setDepartmentFilter('All')}
          >
            <span>Dept: {departmentFilter}</span>
            <X size={13} />
          </button>
        </div>
      )}

      {exportNotice && (
        <div
          className={`rpt-notice ${exportNotice.type === 'err' ? 'is-err' : 'is-ok'}`}
          role="status"
        >
          {exportNotice.type === 'err' ? <AlertTriangle size={14} /> : <Check size={14} strokeWidth={3} />}
          <span>{exportNotice.text}</span>
        </div>
      )}

      {/* ================================================================
          MINIMALIST OVERVIEW — Only what matters most
          ================================================================ */}
      {!detailView && (
        <div className="rpt-overview-stack">
          {/* Row 1: Attendance & On-time check-ins with Pie Charts */}
          <div className="rpt-pair-grid">
            <button
              type="button"
              className="rpt-metric-card is-solid-orange"
              onClick={() => setDetailView('attendance')}
            >
              <div className="rpt-metric-head">
                <span className="rpt-metric-label">Attendance</span>
                <ChevronRight size={16} className="rpt-metric-arrow" />
              </div>
              <div className="rpt-metric-body-pie">
                <div>
                  <div className="rpt-metric-value w-num">{kpis.attendancePct}%</div>
                  <DeltaLine dir={attendanceDelta.dir} text={attendanceDelta.text} tone="inverse" />
                </div>
                <MiniPieChart
                  segments={[
                    { label: 'Present', value: kpis.totalPresent, color: '#ffffff' },
                    { label: 'Absent', value: kpis.totalAbsent, color: 'rgba(17, 19, 23, 0.38)' },
                    ...(kpis.totalLeaveDays > 0
                      ? [{ label: 'Leave', value: kpis.totalLeaveDays, color: '#fde047' }]
                      : []),
                  ]}
                  size={68}
                  strokeWidth={11}
                />
              </div>
            </button>

            <button
              type="button"
              className="rpt-metric-card is-solid-blue"
              onClick={() => setDetailView('ontime')}
            >
              <div className="rpt-metric-head">
                <span className="rpt-metric-label">On-time check-ins</span>
                <ChevronRight size={16} className="rpt-metric-arrow" />
              </div>
              <div className="rpt-metric-body-pie">
                <div>
                  <div className="rpt-metric-value w-num">{kpis.onTimeCheckInPct}%</div>
                  <DeltaLine dir={onTimeCheckInDelta.dir} text={onTimeCheckInDelta.text} tone="inverse" />
                </div>
                <MiniPieChart
                  segments={[
                    { label: 'On time', value: onTimeCount, color: '#ffffff' },
                    { label: 'Late', value: kpis.totalLateCheckIns, color: '#fde047' },
                  ]}
                  size={68}
                  strokeWidth={11}
                />
              </div>
            </button>
          </div>

          {/* Row 2: Overtime total + 4-month comparison graph */}
          <button
            type="button"
            className="rpt-metric-card rpt-metric-wide is-solid-dark"
            onClick={() => setDetailView('overtime')}
          >
            <div className="rpt-wide-left">
              <div className="rpt-metric-head">
                <span className="rpt-metric-label">Total overtime</span>
              </div>
              <div className="rpt-metric-value w-num">{kpis.totalOvertimeLabel}</div>
              <DeltaLine dir={overtimeDelta.dir} text={overtimeDelta.text} tone="inverse" />
              <div className="rpt-metric-foot w-num">
                {kpis.totalOvertimeShifts} {kpis.totalOvertimeShifts === 1 ? 'shift' : 'shifts'} · {otStaff.length} staff
              </div>
            </div>
            <div className="rpt-wide-right">
              <FourMonthBarChart
                series={overtimeChartData}
                unitLabel="overtime hours"
                valueFormatter={formatShortHours}
                barTone="indigo"
                height={88}
              />
            </div>
            <ChevronRight size={17} className="rpt-wide-arrow" />
          </button>

          {/* Row 3: SOP On-time + 4-month comparison */}
          <button
            type="button"
            className="rpt-metric-card rpt-metric-wide is-solid-orange"
            onClick={() => setDetailView('sops')}
          >
            <div className="rpt-wide-left">
              <div className="rpt-metric-head">
                <span className="rpt-metric-label">SOP on-time</span>
              </div>
              <div className="rpt-metric-value w-num">
                {kpis.sopOnTimePct === null ? '—' : `${kpis.sopOnTimePct}%`}
              </div>
              <DeltaLine dir={sopOnTimeDelta.dir} text={sopOnTimeDelta.text} tone="inverse" />
              <div className="rpt-metric-foot w-num">
                {kpis.totalSopOnTime} on time · {kpis.totalSopLate} late · {kpis.totalSopPending} pending
                {kpis.totalSopNoDueTime > 0 ? ` · ${kpis.totalSopNoDueTime} flex` : ''}
              </div>
            </div>
            <div className="rpt-wide-right">
              <FourMonthBarChart
                series={sopChartData}
                unitLabel="SOP on-time rate"
                valueFormatter={(v) => `${v}%`}
                barTone="green"
                height={76}
              />
            </div>
            <ChevronRight size={17} className="rpt-wide-arrow" />
          </button>

          {/* Row 4: Staff ratings (Manager/Owner only in Reports) */}
          <button
            type="button"
            className="rpt-metric-card rpt-ratings-card is-solid-blue"
            onClick={() => setDetailView('ratings')}
          >
            <div className="rpt-ratings-left">
              <div className="rpt-metric-head">
                <span className="rpt-metric-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Award size={15} />
                  <span>Staff ratings</span>
                </span>
              </div>
              <div className="rpt-metric-value w-num">{ratingsSummary.avgPct}%</div>
              <div className="rpt-metric-foot w-num" style={{ marginTop: 4 }}>
                {ratingsSummary.good} good · {ratingsSummary.warn} okay · {ratingsSummary.bad} needs work
              </div>
            </div>
            <div className="rpt-ratings-right">
              <MiniPieChart
                segments={[
                  { label: 'Good', value: ratingsSummary.good, color: '#ffffff' },
                  { label: 'Okay', value: ratingsSummary.warn, color: '#fde047' },
                  { label: 'Needs work', value: ratingsSummary.bad, color: '#ff9b85' },
                ]}
                size={68}
                strokeWidth={11}
              />
            </div>
            <ChevronRight size={17} className="rpt-wide-arrow" />
          </button>

          {/* Row 5: Handed-over tasks summary */}
          <button
            type="button"
            className="rpt-metric-card rpt-ratings-card is-solid-dark"
            onClick={() => setDetailView('handovers')}
          >
            <div className="rpt-ratings-left">
              <div className="rpt-metric-head">
                <span className="rpt-metric-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <ArrowRightLeft size={15} />
                  <span>Handed-over tasks</span>
                </span>
              </div>
              <div className="rpt-metric-value w-num">{handoverSummary.total}</div>
              <div className="rpt-metric-foot w-num" style={{ marginTop: 4 }}>
                {handoverSummary.manualCount} manual · {handoverSummary.leaveCount} leave
              </div>
            </div>
            <ChevronRight size={17} className="rpt-wide-arrow" />
          </button>
        </div>
      )}

      {/* ================================================================
          DETAIL: ATTENDANCE (with pie chart & per-staff pies)
          ================================================================ */}
      {detailView === 'attendance' && (
        <div className="rpt-detail-stack">
          <div className="rpt-detail-hero">
            <div className="rpt-detail-hero-main">
              <div className="rpt-metric-value w-num">{kpis.attendancePct}%</div>
              <DeltaLine dir={attendanceDelta.dir} text={attendanceDelta.text} />
              <div className="rpt-detail-stats w-num">
                <span><strong>{kpis.totalPresent}</strong> present</span>
                <span><strong>{kpis.totalAbsent}</strong> absent</span>
                <span><strong>{kpis.totalLeaveDays || 0}</strong> leave</span>
                <span><strong>{kpis.totalWorkedLabel}</strong> worked</span>
              </div>
            </div>
            <div className="rpt-detail-hero-pie">
              <MiniPieChart
                segments={attendancePieSegments}
                size={96}
                strokeWidth={14}
                centerText={`${kpis.attendancePct}%`}
              />
            </div>
          </div>

          <div className="rpt-clean-panel">
            <div className="rpt-panel-head" style={{ flexWrap: 'wrap', gap: 8 }}>
              <h2 className="rpt-panel-title">
                {attSubTab === 'leave'
                  ? 'Leave report'
                  : attSubTab === 'daily'
                  ? 'Daily log'
                  : 'By staff'}
              </h2>
              <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`logs-chip ${attSubTab === 'staff' ? 'active' : ''}`}
                  style={{ minHeight: 28, padding: '0 10px', fontSize: 12 }}
                  onClick={() => setAttSubTab('staff')}
                >
                  Staff
                </button>
                <button
                  type="button"
                  className={`logs-chip ${attSubTab === 'leave' ? 'active' : ''}`}
                  style={{ minHeight: 28, padding: '0 10px', fontSize: 12 }}
                  onClick={() => setAttSubTab('leave')}
                >
                  Leave ({(report.leaveRows || []).length})
                </button>
                <button
                  type="button"
                  className={`logs-chip ${attSubTab === 'daily' ? 'active' : ''}`}
                  style={{ minHeight: 28, padding: '0 10px', fontSize: 12 }}
                  onClick={() => setAttSubTab('daily')}
                >
                  Daily log
                </button>
              </div>
            </div>

            {attSubTab === 'staff' && (
              report.staffRows.length === 0 ? (
                <div className="rpt-empty-clean">No staff records for {report.monthLabel}.</div>
              ) : (
                <div className="rpt-staff-pie-grid">
                  {report.staffRows.map((s) => (
                    <div key={s.id} className="rpt-staff-pie-card">
                      <MiniPieChart
                        segments={[
                          { label: 'Present', value: s.presentDays, color: '#f1522a' },
                          { label: 'Absent', value: s.absentDays, color: '#ef4444' },
                          ...(s.leaveDays > 0
                            ? [{ label: 'Leave', value: s.leaveDays, color: '#f59e0b' }]
                            : []),
                        ]}
                        size={52}
                        strokeWidth={8}
                        centerText={`${s.attendancePct}%`}
                        showLegend={false}
                      />
                      <div className="rpt-staff-pie-info">
                        <div className="rpt-clean-name">{s.name}</div>
                        <div className="rpt-clean-meta w-num">
                          {s.presentDays}P · {s.absentDays}A
                          {s.leaveDays > 0 ? ` · ${s.leaveDays}L` : ''} · {s.totalWorkedLabel}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}

            {attSubTab === 'leave' && (
              (report.leaveRows || []).length === 0 ? (
                <div className="rpt-empty-clean">No approved leaves in {report.monthLabel}.</div>
              ) : (
                <div className="rpt-clean-list">
                  {report.leaveRows.map((lv) => (
                    <div key={lv.id} className="rpt-clean-row">
                      <div style={{ minWidth: 0 }}>
                        <div className="rpt-clean-name">{lv.workerName}</div>
                        <div className="rpt-clean-meta w-num">
                          {lv.dateRange} · {lv.days} {lv.days === 1 ? 'day' : 'days'}
                          {lv.department ? ` · ${lv.department}` : ''}
                        </div>
                        {lv.reason && (
                          <div className="rpt-clean-meta" style={{ marginTop: 2 }}>
                            {lv.reason}
                          </div>
                        )}
                        {lv.coverNames.length > 0 && (
                          <div className="rpt-clean-meta" style={{ marginTop: 2, color: '#4338ca', fontWeight: 700 }}>
                            Cover: {lv.coverNames.join(', ')}
                          </div>
                        )}
                      </div>
                      <div className="rpt-clean-right w-num">
                        <span className="rpt-badge is-amber">Leave</span>
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}

            {attSubTab === 'daily' && (
              <div className="rpt-table-wrap">
                <table className="rpt-table rpt-table-minimal w-num">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Staff</th>
                      <th>Check-in</th>
                      <th>Check-out</th>
                      <th>Worked</th>
                      <th>Lunch</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.attendanceLogRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="rpt-td-empty">
                          No attendance logs for {report.monthLabel}.
                        </td>
                      </tr>
                    ) : (
                      report.attendanceLogRows.slice(0, 120).map((l) => (
                        <tr key={l.id}>
                          <td className="rpt-td-muted">{l.dateLabel}</td>
                          <td className="rpt-td-strong">{l.workerName}</td>
                          <td>{l.checkIn}</td>
                          <td>{l.checkOut}</td>
                          <td>{l.workedLabel}</td>
                          <td className="rpt-td-muted">{l.lunchStatusLabel}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================
          DETAIL: ON-TIME CHECK-INS (with pie chart & per-staff pies)
          ================================================================ */}
      {detailView === 'ontime' && (
        <div className="rpt-detail-stack">
          <div className="rpt-detail-hero">
            <div className="rpt-detail-hero-main">
              <div className="rpt-metric-value w-num">{kpis.onTimeCheckInPct}%</div>
              <DeltaLine dir={onTimeCheckInDelta.dir} text={onTimeCheckInDelta.text} />
              <div className="rpt-detail-stats w-num">
                <span><strong>{onTimeCount}</strong> on time</span>
                <span><strong>{kpis.totalLateCheckIns}</strong> late ({kpis.totalLateCheckInLabel})</span>
                <span><strong>{kpis.totalEarlyOuts}</strong> early outs</span>
              </div>
            </div>
            <div className="rpt-detail-hero-pie">
              <MiniPieChart
                segments={onTimePieSegments}
                size={96}
                strokeWidth={14}
                centerText={`${kpis.onTimeCheckInPct}%`}
              />
            </div>
          </div>

          <div className="rpt-clean-panel">
            <div className="rpt-panel-head">
              <h2 className="rpt-panel-title">By staff</h2>
              <button
                type="button"
                className="rpt-link-btn"
                onClick={() => setShowSubLog((v) => !v)}
              >
                {showSubLog ? 'Staff summary' : `Late log (${lateCheckInLogs.length})`}
              </button>
            </div>

            {!showSubLog ? (
              report.staffRows.length === 0 ? (
                <div className="rpt-empty-clean">No staff records for {report.monthLabel}.</div>
              ) : (
                <div className="rpt-staff-pie-grid">
                  {[...report.staffRows]
                    .sort((a, b) => b.lateCheckInMinutes - a.lateCheckInMinutes || a.name.localeCompare(b.name))
                    .map((s) => {
                      const staffOnTime = Math.max(0, s.presentDays - s.lateCheckInDays);
                      const staffPct = s.presentDays > 0 ? Math.round((staffOnTime / s.presentDays) * 100) : 0;
                      return (
                        <div key={s.id} className="rpt-staff-pie-card">
                          <MiniPieChart
                            segments={[
                              { label: 'On time', value: staffOnTime, color: '#4a66d6' },
                              { label: 'Late', value: s.lateCheckInDays, color: '#f59e0b' },
                            ]}
                            size={52}
                            strokeWidth={8}
                            centerText={`${staffPct}%`}
                            showLegend={false}
                          />
                          <div className="rpt-staff-pie-info">
                            <div className="rpt-clean-name">{s.name}</div>
                            <div className="rpt-clean-meta w-num">
                              {staffOnTime} on time · {s.lateCheckInDays} late
                              {s.lateCheckInMinutes > 0 ? ` (${s.lateCheckInLabel})` : ''}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )
            ) : (
              <div className="rpt-table-wrap">
                <table className="rpt-table rpt-table-minimal w-num">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Staff</th>
                      <th>Shift</th>
                      <th>Checked in</th>
                      <th>Delay</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lateCheckInLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="rpt-td-empty">
                          No late check-ins recorded in {report.monthLabel}.
                        </td>
                      </tr>
                    ) : (
                      lateCheckInLogs.map((l) => (
                        <tr key={l.id}>
                          <td className="rpt-td-muted">{l.dateLabel}</td>
                          <td className="rpt-td-strong">{l.workerName}</td>
                          <td className="rpt-td-muted">{l.shiftLabel}</td>
                          <td>{l.checkIn}</td>
                          <td className="rpt-text-amber">{l.punctuality}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================
          DETAIL: OVERTIME (who did overtime & when + 4-month comparison)
          ================================================================ */}
      {detailView === 'overtime' && (
        <div className="rpt-detail-stack">
          <div className="rpt-detail-hero">
            <div className="rpt-detail-hero-main">
              <div className="rpt-metric-value w-num">{kpis.totalOvertimeLabel}</div>
              <DeltaLine dir={overtimeDelta.dir} text={overtimeDelta.text} tone="inverse" />
              <div className="rpt-detail-stats w-num">
                <span><strong>{kpis.totalOvertimeShifts}</strong> shifts</span>
                <span><strong>{otStaff.length}</strong> staff</span>
                <span><strong>{kpis.totalWorkedLabel}</strong> total worked</span>
              </div>
            </div>
            <div className="rpt-detail-hero-chart">
              <FourMonthBarChart
                series={overtimeChartData}
                unitLabel="overtime hours"
                valueFormatter={formatShortHours}
                barTone="indigo"
                height={92}
              />
            </div>
          </div>

          <div className="rpt-clean-panel">
            <div className="rpt-panel-head">
              <h2 className="rpt-panel-title">Overtime by staff</h2>
              <span className="rpt-panel-meta w-num">{otStaff.length} with OT</span>
            </div>
            {otStaff.length === 0 ? (
              <div className="rpt-empty-clean">No overtime recorded in {report.monthLabel}.</div>
            ) : (
              <div className="rpt-clean-list">
                {otStaff.map((s) => (
                  <div key={s.id} className="rpt-clean-row">
                    <div style={{ minWidth: 0 }}>
                      <div className="rpt-clean-name">{s.name}</div>
                      <div className="rpt-clean-meta w-num">
                        {s.department} · {s.shiftLabel} · {s.overtimeDays} {s.overtimeDays === 1 ? 'shift' : 'shifts'}
                      </div>
                    </div>
                    <div className="rpt-clean-right w-num">
                      <span className="rpt-badge is-ot">+{s.overtimeLabel}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rpt-clean-panel">
            <div className="rpt-panel-head">
              <h2 className="rpt-panel-title">Who worked overtime &amp; when</h2>
              <span className="rpt-panel-meta w-num">{report.overtimeShiftRows.length} entries</span>
            </div>
            <div className="rpt-table-wrap">
              <table className="rpt-table rpt-table-minimal w-num">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Staff</th>
                    <th>Dept</th>
                    <th>Shift</th>
                    <th>In</th>
                    <th>Out</th>
                    <th>Worked</th>
                    <th>Overtime</th>
                  </tr>
                </thead>
                <tbody>
                  {report.overtimeShiftRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="rpt-td-empty">
                        No overtime shifts in {report.monthLabel}.
                      </td>
                    </tr>
                  ) : (
                    report.overtimeShiftRows.map((r) => (
                      <tr key={r.id}>
                        <td className="rpt-td-muted">{r.dateLabel}</td>
                        <td className="rpt-td-strong">{r.workerName}</td>
                        <td className="rpt-td-muted">{r.department}</td>
                        <td className="rpt-td-muted">{r.shiftLabel}</td>
                        <td>{r.checkIn}</td>
                        <td>{r.checkOut}</td>
                        <td>{r.workedLabel}</td>
                        <td>
                          <span className="rpt-badge is-ot">+{r.overtimeLabel}</span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          DETAIL: SOP ON-TIME REPORT
          ================================================================ */}
      {detailView === 'sops' && (() => {
        const needsAttention = report.sopReportRows
          .filter((s) => s.pending > 0 || s.late > 0 || s.rejected > 0)
          .slice(0, 5);
        return (
        <div className="rpt-detail-stack">
          <div className="rpt-detail-hero">
            <div className="rpt-detail-hero-main">
              <div className="rpt-metric-value w-num">
                {kpis.sopOnTimePct === null ? '—' : `${kpis.sopOnTimePct}%`}
              </div>
              <DeltaLine dir={sopOnTimeDelta.dir} text={sopOnTimeDelta.text} />
              <div className="rpt-detail-stats w-num">
                <span><strong>{kpis.totalSopOnTime}</strong> on time</span>
                <span><strong>{kpis.totalSopLate}</strong> late</span>
                <span><strong>{kpis.totalSopPending}</strong> pending</span>
                <span><strong>{kpis.sopCompletionPct}%</strong> done ({kpis.totalSopCompleted}/{kpis.totalSopExpected})</span>
                {kpis.totalSopNoDueTime > 0 && (
                  <span><strong>{kpis.totalSopNoDueTime}</strong> flexible</span>
                )}
              </div>
              <div className="rpt-sop-overall-bar">
                <SopStackedBar
                  onTime={kpis.totalSopOnTime}
                  late={kpis.totalSopLate}
                  flexible={kpis.totalSopNoDueTime}
                  pending={kpis.totalSopPending}
                  rejected={kpis.totalSopRejected}
                  height={12}
                />
                <div className="rpt-stack-legend w-num">
                  <span><i className="rpt-leg-dot is-ontime" />On time</span>
                  <span><i className="rpt-leg-dot is-late" />Late (&gt;{kpis.sopGraceMinutes || 5}m)</span>
                  {kpis.totalSopNoDueTime > 0 && (
                    <span><i className="rpt-leg-dot is-flex" />Flexible</span>
                  )}
                  <span><i className="rpt-leg-dot is-pending" />Pending</span>
                </div>
              </div>
            </div>
            <div className="rpt-detail-hero-chart">
              <FourMonthBarChart
                series={sopChartData}
                unitLabel="SOP on-time"
                valueFormatter={(v) => `${v}%`}
                barTone="green"
                height={84}
              />
            </div>
          </div>

          {needsAttention.length > 0 && !showSubLog && (
            <div className="rpt-clean-panel rpt-attention-panel">
              <div className="rpt-panel-head">
                <h2 className="rpt-panel-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <AlertTriangle size={15} color="#b45309" />
                  <span>Needs attention</span>
                </h2>
                <span className="rpt-panel-meta w-num">Top {needsAttention.length}</span>
              </div>
              <div className="rpt-sop-bar-list">
                {needsAttention.map((s) => (
                  <div key={s.id} className="rpt-sop-bar-item is-compact">
                    <div className="rpt-sop-bar-top">
                      <div className="rpt-sop-bar-info">
                        <span className="rpt-sop-bar-title">{s.title}</span>
                        <span className="rpt-sop-bar-sub w-num">
                          {s.department} · {s.typeLabel} · Due {s.dueLabel}
                        </span>
                      </div>
                      <span
                        className={`rpt-badge ${
                          s.onTimePct === null
                            ? s.pending > 0
                              ? 'is-amber'
                              : 'is-neutral'
                            : s.onTimePct >= 85
                            ? 'is-green'
                            : s.onTimePct >= 65
                            ? 'is-amber'
                            : 'is-red'
                        }`}
                      >
                        {s.onTimePct === null ? `${s.completionPct}% done` : `${s.onTimePct}% on time`}
                      </span>
                    </div>
                    <SopStackedBar
                      onTime={s.onTime}
                      late={s.late}
                      flexible={s.noDueTime}
                      pending={s.pending}
                      rejected={s.rejected}
                      height={9}
                    />
                    <div className="rpt-sop-bar-counts w-num">
                      {s.pending > 0 && <span className="rpt-text-red">{s.pending} pending</span>}
                      {s.late > 0 && <span className="rpt-text-amber">{s.late} late</span>}
                      {s.rejected > 0 && <span className="rpt-text-red">{s.rejected} redo</span>}
                      <span className="rpt-td-muted">{s.completed}/{s.expected} done</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rpt-clean-panel">
            <div className="rpt-panel-head">
              <h2 className="rpt-panel-title">Checklist summary</h2>
              <button
                type="button"
                className="rpt-link-btn"
                onClick={() => setShowSubLog((v) => !v)}
              >
                {showSubLog ? 'SOP summary' : 'Activity log'}
              </button>
            </div>

            {!showSubLog ? (
              report.sopReportRows.length === 0 ? (
                <div className="rpt-empty-clean">
                  No checklists found for {report.monthLabel}.
                </div>
              ) : (
                <div className="rpt-sop-bar-list">
                  {report.sopReportRows.map((s) => (
                    <div key={s.id} className="rpt-sop-bar-item">
                      <div className="rpt-sop-bar-top">
                        <div className="rpt-sop-bar-info">
                          <div className="rpt-sop-bar-title">{s.title}</div>
                          <div className="rpt-sop-bar-sub w-num">
                            {s.department} · {s.typeLabel} · Due {s.dueLabel}
                            {s.isAnyOne ? ' · Shared' : ''}
                          </div>
                        </div>
                        <span
                          className={`rpt-badge ${
                            s.onTimePct === null
                              ? 'is-neutral'
                              : s.onTimePct >= 85
                              ? 'is-green'
                              : s.onTimePct >= 65
                              ? 'is-amber'
                              : 'is-red'
                          }`}
                        >
                          {s.onTimePct === null ? 'Flex' : `${s.onTimePct}%`}
                        </span>
                      </div>
                      <SopStackedBar
                        onTime={s.onTime}
                        late={s.late}
                        flexible={s.noDueTime}
                        pending={s.pending}
                        rejected={s.rejected}
                        height={10}
                      />
                      <div className="rpt-sop-bar-counts w-num">
                        <span className={s.onTime > 0 ? 'rpt-text-green' : 'rpt-td-muted'}>
                          {s.onTime} on time
                        </span>
                        <span className={s.late > 0 ? 'rpt-text-amber' : 'rpt-td-muted'}>
                          {s.late} late
                        </span>
                        {s.noDueTime > 0 && (
                          <span className="rpt-td-muted">{s.noDueTime} flex</span>
                        )}
                        <span className={s.pending > 0 ? 'rpt-td-strong' : 'rpt-td-muted'}>
                          {s.pending} pending
                        </span>
                        {s.rejected > 0 && (
                          <span className="rpt-text-red">{s.rejected} redo</span>
                        )}
                        <span className="rpt-sop-bar-total">
                          {s.completed}/{s.expected} ({s.completionPct}%)
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : (
              <div className="rpt-table-wrap">
                <table className="rpt-table rpt-table-minimal w-num">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>SOP</th>
                      <th>Staff</th>
                      <th>Submitted</th>
                      <th>Status</th>
                      <th>Review</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.sopActivityRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="rpt-td-empty">
                          No checklist activity in {report.monthLabel}.
                        </td>
                      </tr>
                    ) : (
                      report.sopActivityRows.slice(0, 120).map((r) => (
                        <tr key={r.id}>
                          <td className="rpt-td-muted">{r.dateLabel}</td>
                          <td className="rpt-td-strong">{r.sopTitle}</td>
                          <td>{r.workerName}</td>
                          <td className="rpt-td-muted">{r.submittedAt}</td>
                          <td>
                            <span
                              className={`rpt-badge ${
                                r.isLate ? 'is-amber' : r.isOnTime ? 'is-green' : 'is-neutral'
                              }`}
                            >
                              {r.timeliness}
                            </span>
                          </td>
                          <td className="rpt-td-muted">{r.reviewStatus}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* ================================================================
          DETAIL: STAFF RATINGS (for Manager / Owner inside Reports)
          ================================================================ */}
      {detailView === 'ratings' && (
        <div className="rpt-detail-stack">
          <div className="rpt-detail-hero">
            <div className="rpt-detail-hero-main">
              <div className="rpt-metric-value w-num">{ratingsSummary.avgPct}%</div>
              <div className="rpt-detail-stats w-num">
                <span><strong>{ratingsSummary.good}</strong> good</span>
                <span><strong>{ratingsSummary.warn}</strong> okay</span>
                <span><strong>{ratingsSummary.bad}</strong> needs work</span>
              </div>
            </div>
            <div className="rpt-detail-hero-pie">
              <MiniPieChart
                segments={[
                  { label: 'Good', value: ratingsSummary.good, color: '#4a66d6' },
                  { label: 'Okay', value: ratingsSummary.warn, color: '#f59e0b' },
                  { label: 'Needs work', value: ratingsSummary.bad, color: '#ef4444' },
                ]}
                size={96}
                strokeWidth={14}
                centerText={`${ratingsSummary.avgPct}%`}
              />
            </div>
          </div>

          <div className="rpt-clean-panel">
            <div className="rpt-panel-head">
              <h2 className="rpt-panel-title">By staff</h2>
              <span className="rpt-panel-meta w-num">{staffRatings.length} staff</span>
            </div>
            {staffRatings.length === 0 ? (
              <div className="rpt-empty-clean">No staff members found.</div>
            ) : (
              <div className="rpt-clean-list">
                {staffRatings.map((r) => (
                  <div key={r.id} className="rpt-clean-row">
                    <div style={{ minWidth: 0 }}>
                      <div className="rpt-clean-name">{r.name}</div>
                      <div className="rpt-clean-meta w-num">
                        {r.department} · {r.totalTasks > 0 ? `${r.completionPct}% tasks done` : 'No assigned tasks'}
                      </div>
                    </div>
                    <div className="rpt-clean-right w-num">
                      <span className={`rpt-badge ${ratingBadgeClass(r.ratingTone)}`}>
                        {r.ratingLabel}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================
          DETAIL: HANDED-OVER TASKS
          ================================================================ */}
      {detailView === 'handovers' && (
        <div className="rpt-detail-stack">
          <div className="rpt-detail-hero">
            <div className="rpt-detail-hero-main">
              <div className="rpt-metric-value w-num">{handoverSummary.total}</div>
              <div className="rpt-detail-stats w-num">
                <span><strong>{handoverSummary.manualCount}</strong> manual</span>
                <span><strong>{handoverSummary.leaveCount}</strong> leave cover</span>
              </div>
            </div>
          </div>

          <div className="rpt-clean-panel">
            <div className="rpt-panel-head">
              <h2 className="rpt-panel-title">Handovers in {report.monthLabel}</h2>
              <span className="rpt-panel-meta w-num">{monthHandovers.length} total</span>
            </div>
            {monthHandovers.length === 0 ? (
              <div className="rpt-empty-clean">No handed-over tasks in {report.monthLabel}.</div>
            ) : (
              <div className="rpt-clean-list">
                {monthHandovers.map((h) => (
                  <div key={h.id} className="rpt-clean-row">
                    <div style={{ minWidth: 0 }}>
                      <div className="rpt-clean-name">{h.taskTitle}</div>
                      <div className="rpt-clean-meta w-num">
                        {h.fromName} → <strong>{h.toName}</strong> · {h.dateRange}
                        {h.department ? ` · ${h.department}` : ''}
                      </div>
                      {h.reason && (
                        <div className="rpt-clean-meta" style={{ marginTop: 2 }}>
                          {h.reason}
                        </div>
                      )}
                    </div>
                    <div className="rpt-clean-right w-num">
                      <span className={`rpt-badge ${h.isLeave ? 'is-amber' : 'is-ot'}`}>
                        {h.isLeave ? 'Leave' : 'Manual'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
