import { useState, useMemo, useEffect } from 'react';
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
} from 'lucide-react';
import { getWorkerDepartment, getSopDepartment } from '../lib/departments.js';
import { formatDurationMinutes } from '../lib/attendance.js';
import { buildMonthlyReportData, exportReportExcel, exportReportPdf } from '../lib/reports.js';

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

function FourMonthBarChart({ series, activeLabel, unitLabel = '', valueFormatter, barTone = 'ink', height = 104 }) {
  const maxVal = Math.max(1, ...series.map((s) => s.value));
  return (
    <div className="rpt-chart" aria-label={`4-month ${unitLabel} comparison`}>
      <div className="rpt-chart-bars" style={{ height }}>
        {series.map((item) => {
          const pct = item.value > 0 ? Math.max(12, Math.round((item.value / maxVal) * 100)) : 4;
          const isCurrent = item.isCurrent;
          const display = valueFormatter ? valueFormatter(item.value) : String(item.value);
          return (
            <div key={item.key} className={`rpt-chart-col ${isCurrent ? 'is-current' : ''}`}>
              <div className="rpt-chart-val w-num">{display}</div>
              <div className="rpt-chart-track">
                <div
                  className={`rpt-chart-bar is-${barTone} ${isCurrent ? 'is-current' : ''} ${
                    item.value === 0 ? 'is-empty' : ''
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

export default function ReportsPage({
  onBack,
  restaurant,
  outlet,
  workers = [],
  sops = [],
  completions = [],
  attendanceLogs = [],
  queries = [],
}) {
  const now = new Date();
  const [period, setPeriod] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [detailView, setDetailView] = useState(null); // null | 'attendance' | 'ontime' | 'overtime' | 'sops'
  const [showSubLog, setShowSubLog] = useState(false);
  const [exportNotice, setExportNotice] = useState(null);

  useEffect(() => {
    if (!exportNotice) return;
    const t = window.setTimeout(() => setExportNotice(null), 3000);
    return () => window.clearTimeout(t);
  }, [exportNotice]);

  // Reset secondary toggle when switching detail view
  useEffect(() => {
    setShowSubLog(false);
  }, [detailView]);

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
  }, [period.year, period.month, workers, sops, completions, attendanceLogs, queries, departmentFilter]);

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
    try {
      exportReportExcel(report, { orgName, outletName });
      setExportNotice({ type: 'ok', text: `Excel saved · ${report.monthLabel}` });
    } catch (err) {
      setExportNotice({ type: 'err', text: err?.message || 'Could not generate Excel file.' });
    }
  };

  const handleExportPdf = () => {
    try {
      exportReportPdf(report, { orgName, outletName });
      setExportNotice({ type: 'ok', text: `PDF saved · ${report.monthLabel}` });
    } catch (err) {
      setExportNotice({ type: 'err', text: err?.message || 'Could not generate PDF file.' });
    }
  };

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
  const sopOnTimeDelta = getPctDelta(
    kpis.sopOnTimePct,
    prevKpis.sopOnTimePct,
    prevKpis.totalSopCompleted > 0
  );

  // 4-month overtime bar chart series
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

  const attendanceChartData = useMemo(
    () =>
      monthlySeries.map((m) => ({
        key: m.key,
        shortLabel: m.shortLabel,
        fullLabel: m.fullLabel,
        isCurrent: m.isCurrent,
        value: m.data.kpis.attendancePct,
      })),
    [monthlySeries]
  );

  const onTimeChartData = useMemo(
    () =>
      monthlySeries.map((m) => ({
        key: m.key,
        shortLabel: m.shortLabel,
        fullLabel: m.fullLabel,
        isCurrent: m.isCurrent,
        value: m.data.kpis.onTimeCheckInPct,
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
  };

  const handleBack = () => {
    if (detailView) {
      setDetailView(null);
      return;
    }
    onBack();
  };

  return (
    <div
      className="rpt-shell"
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
    >
      {/* Minimal Header */}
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
              {detailView ? `${report.monthLabel} · ${outletName}` : `${outletName} · ${report.monthLabel}`}
            </div>
          </div>
        </div>

        <div className="rpt-export-actions">
          <button
            type="button"
            className="w-btn w-btn-subtle w-btn-sm rpt-export-btn"
            onClick={handleExportExcel}
            aria-label="Export Excel"
          >
            <FileSpreadsheet size={15} color="#065f46" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            className="w-btn w-btn-primary w-btn-sm rpt-export-btn"
            onClick={handleExportPdf}
            aria-label="Export PDF"
          >
            <FileText size={15} />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {exportNotice && (
        <div
          className={`rpt-notice ${exportNotice.type === 'err' ? 'is-err' : 'is-ok'}`}
          role="status"
        >
          {exportNotice.type === 'err' ? <AlertTriangle size={14} /> : <Check size={14} strokeWidth={3} />}
          <span>{exportNotice.text}</span>
        </div>
      )}

      {/* Compact Month + Department Controls */}
      <div className="rpt-controls">
        <div className="rpt-month-picker">
          <button
            type="button"
            className="rpt-month-btn"
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
          >
            <ChevronLeft size={17} />
          </button>
          <div className="rpt-month-label w-num">
            <CalendarDays size={14} />
            <span>{report.monthLabel}</span>
          </div>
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

        <select
          className="m-select rpt-dept-select"
          value={departmentFilter}
          onChange={(e) => setDepartmentFilter(e.target.value)}
          aria-label="Filter report by department"
        >
          <option value="All">All departments</option>
          {departments.map((dept) => (
            <option key={dept} value={dept}>
              {dept}
            </option>
          ))}
        </select>
      </div>

      {/* ================================================================
          MINIMALIST OVERVIEW — Only what matters most
          ================================================================ */}
      {!detailView && (
        <div className="rpt-overview-stack">
          {/* Row 1: Attendance & On-time check-ins */}
          <div className="rpt-pair-grid">
            <button
              type="button"
              className="rpt-metric-card"
              onClick={() => setDetailView('attendance')}
            >
              <div className="rpt-metric-head">
                <span className="rpt-metric-label">Attendance</span>
                <ChevronRight size={16} className="rpt-metric-arrow" />
              </div>
              <div className="rpt-metric-value w-num">{kpis.attendancePct}%</div>
              <DeltaLine dir={attendanceDelta.dir} text={attendanceDelta.text} />
              <div className="rpt-metric-foot w-num">
                {kpis.totalPresent} present · {kpis.totalAbsent} absent
              </div>
            </button>

            <button
              type="button"
              className="rpt-metric-card"
              onClick={() => setDetailView('ontime')}
            >
              <div className="rpt-metric-head">
                <span className="rpt-metric-label">On-time check-ins</span>
                <ChevronRight size={16} className="rpt-metric-arrow" />
              </div>
              <div className="rpt-metric-value w-num">{kpis.onTimeCheckInPct}%</div>
              <DeltaLine dir={onTimeCheckInDelta.dir} text={onTimeCheckInDelta.text} />
              <div className="rpt-metric-foot w-num">
                {kpis.totalLateCheckIns} late ({kpis.totalLateCheckInLabel})
              </div>
            </button>
          </div>

          {/* Row 2: Overtime total + 4-month comparison graph side-by-side */}
          <button
            type="button"
            className="rpt-metric-card rpt-metric-wide"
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

          {/* Row 3: SOP On-time + minimal footer stats */}
          <button
            type="button"
            className="rpt-metric-card rpt-metric-wide rpt-metric-subtle"
            onClick={() => setDetailView('sops')}
          >
            <div className="rpt-wide-left">
              <div className="rpt-metric-head">
                <span className="rpt-metric-label">SOP on-time</span>
              </div>
              <div className="rpt-metric-value w-num">{kpis.sopOnTimePct}%</div>
              <DeltaLine dir={sopOnTimeDelta.dir} text={sopOnTimeDelta.text} />
              <div className="rpt-metric-foot w-num">
                {kpis.totalSopOnTime} on time · {kpis.totalSopLate} late · {kpis.totalSopRejected} redo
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
        </div>
      )}

      {/* ================================================================
          DETAIL: ATTENDANCE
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
                <span><strong>{kpis.totalWorkedLabel}</strong> worked</span>
              </div>
            </div>
            <div className="rpt-detail-hero-chart">
              <FourMonthBarChart
                series={attendanceChartData}
                unitLabel="attendance"
                valueFormatter={(v) => `${v}%`}
                barTone="green"
                height={84}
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
                {showSubLog ? 'Staff summary' : 'Daily log'}
              </button>
            </div>

            {!showSubLog ? (
              <div className="rpt-table-wrap">
                <table className="rpt-table rpt-table-minimal w-num">
                  <thead>
                    <tr>
                      <th>Staff</th>
                      <th>Dept</th>
                      <th>Present</th>
                      <th>Absent</th>
                      <th>Worked</th>
                      <th>Lunch late</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.staffRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="rpt-td-empty">
                          No staff records for {report.monthLabel}.
                        </td>
                      </tr>
                    ) : (
                      report.staffRows.map((s) => (
                        <tr key={s.id}>
                          <td className="rpt-td-strong">{s.name}</td>
                          <td className="rpt-td-muted">{s.department}</td>
                          <td>
                            {s.presentDays} <span className="rpt-inline-sub">({s.attendancePct}%)</span>
                          </td>
                          <td className={s.absentDays > 0 ? 'rpt-text-red' : 'rpt-td-muted'}>
                            {s.absentDays}
                          </td>
                          <td>{s.totalWorkedLabel}</td>
                          <td className={s.lunchLateDays > 0 ? 'rpt-text-red' : 'rpt-td-muted'}>
                            {s.lunchLateDays || '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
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
          DETAIL: ON-TIME CHECK-INS
          ================================================================ */}
      {detailView === 'ontime' && (
        <div className="rpt-detail-stack">
          <div className="rpt-detail-hero">
            <div className="rpt-detail-hero-main">
              <div className="rpt-metric-value w-num">{kpis.onTimeCheckInPct}%</div>
              <DeltaLine dir={onTimeCheckInDelta.dir} text={onTimeCheckInDelta.text} />
              <div className="rpt-detail-stats w-num">
                <span><strong>{kpis.totalLateCheckIns}</strong> late check-ins</span>
                <span><strong>{kpis.totalLateCheckInLabel}</strong> total late</span>
                <span><strong>{kpis.totalEarlyOuts}</strong> early outs</span>
              </div>
            </div>
            <div className="rpt-detail-hero-chart">
              <FourMonthBarChart
                series={onTimeChartData}
                unitLabel="on-time check-ins"
                valueFormatter={(v) => `${v}%`}
                barTone="ink"
                height={84}
              />
            </div>
          </div>

          <div className="rpt-clean-panel">
            <div className="rpt-panel-head">
              <h2 className="rpt-panel-title">Punctuality by staff</h2>
              <button
                type="button"
                className="rpt-link-btn"
                onClick={() => setShowSubLog((v) => !v)}
              >
                {showSubLog ? 'Staff summary' : `Late log (${lateCheckInLogs.length})`}
              </button>
            </div>

            {!showSubLog ? (
              <div className="rpt-table-wrap">
                <table className="rpt-table rpt-table-minimal w-num">
                  <thead>
                    <tr>
                      <th>Staff</th>
                      <th>Shift</th>
                      <th>Present</th>
                      <th>Late in</th>
                      <th>Late time</th>
                      <th>Early out</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.staffRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="rpt-td-empty">
                          No staff records for {report.monthLabel}.
                        </td>
                      </tr>
                    ) : (
                      [...report.staffRows]
                        .sort((a, b) => b.lateCheckInMinutes - a.lateCheckInMinutes || a.name.localeCompare(b.name))
                        .map((s) => (
                          <tr key={s.id}>
                            <td className="rpt-td-strong">{s.name}</td>
                            <td className="rpt-td-muted">{s.shiftLabel}</td>
                            <td>{s.presentDays}</td>
                            <td className={s.lateCheckInDays > 0 ? 'rpt-text-amber' : 'rpt-td-muted'}>
                              {s.lateCheckInDays || '—'}
                            </td>
                            <td className={s.lateCheckInMinutes > 0 ? 'rpt-text-amber' : 'rpt-td-muted'}>
                              {s.lateCheckInLabel}
                            </td>
                            <td className={s.earlyCheckOutDays > 0 ? 'rpt-text-amber' : 'rpt-td-muted'}>
                              {s.earlyCheckOutDays > 0 ? `${s.earlyCheckOutDays} (${s.earlyCheckOutLabel})` : '—'}
                            </td>
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>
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

          {/* Per-staff overtime summary */}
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

          {/* Detailed shift-by-shift overtime log (who & when) */}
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
      {detailView === 'sops' && (
        <div className="rpt-detail-stack">
          <div className="rpt-detail-hero">
            <div className="rpt-detail-hero-main">
              <div className="rpt-metric-value w-num">{kpis.sopOnTimePct}%</div>
              <DeltaLine dir={sopOnTimeDelta.dir} text={sopOnTimeDelta.text} />
              <div className="rpt-detail-stats w-num">
                <span><strong>{kpis.totalSopOnTime}</strong> on time</span>
                <span><strong>{kpis.totalSopLate}</strong> late</span>
                <span><strong>{kpis.sopCompletionPct}%</strong> completed</span>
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
              <div className="rpt-table-wrap">
                <table className="rpt-table rpt-table-minimal w-num">
                  <thead>
                    <tr>
                      <th>SOP</th>
                      <th>Dept</th>
                      <th>Due</th>
                      <th>On time</th>
                      <th>Late</th>
                      <th>Pending</th>
                      <th>Redo</th>
                      <th>On-time %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.sopReportRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="rpt-td-empty">
                          No checklists found for {report.monthLabel}.
                        </td>
                      </tr>
                    ) : (
                      report.sopReportRows.map((s) => (
                        <tr key={s.id}>
                          <td className="rpt-td-strong">{s.title}</td>
                          <td className="rpt-td-muted">{s.department}</td>
                          <td className="rpt-td-muted">{s.dueLabel}</td>
                          <td className={s.onTime > 0 ? 'rpt-text-green' : 'rpt-td-muted'}>{s.onTime}</td>
                          <td className={s.late > 0 ? 'rpt-text-amber' : 'rpt-td-muted'}>{s.late}</td>
                          <td className="rpt-td-muted">{s.pending}</td>
                          <td className={s.rejected > 0 ? 'rpt-text-red' : 'rpt-td-muted'}>{s.rejected}</td>
                          <td>
                            <span
                              className={`rpt-badge ${
                                s.onTimePct >= 85
                                  ? 'is-green'
                                  : s.onTimePct >= 65
                                  ? 'is-amber'
                                  : 'is-red'
                              }`}
                            >
                              {s.onTimePct}%
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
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
      )}
    </div>
  );
}
