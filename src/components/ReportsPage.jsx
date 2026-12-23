import { useState, useMemo, useEffect } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Users,
  Clock,
  Timer,
  CheckCircle2,
  AlertTriangle,
  ClipboardCheck,
  Check,
  CalendarDays,
} from 'lucide-react';
import { getWorkerDepartment, getSopDepartment } from '../lib/departments.js';
import { buildMonthlyReportData, exportReportExcel, exportReportPdf } from '../lib/reports.js';

const REPORT_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'staff', label: 'Staff & Overtime' },
  { id: 'sops', label: 'SOP Report' },
  { id: 'overtime', label: 'Overtime Log' },
];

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
  const [activeTab, setActiveTab] = useState('overview');
  const [showSopLog, setShowSopLog] = useState(true);
  const [exportNotice, setExportNotice] = useState(null); // { type: 'ok' | 'err', text }

  useEffect(() => {
    if (!exportNotice) return;
    const t = window.setTimeout(() => setExportNotice(null), 3200);
    return () => window.clearTimeout(t);
  }, [exportNotice]);

  const departments = useMemo(() => {
    const set = new Set();
    workers.forEach((w) => set.add(getWorkerDepartment(w)));
    sops.forEach((s) => set.add(getSopDepartment(s)));
    return Array.from(set).filter(Boolean).sort((a, b) => a.localeCompare(b));
  }, [workers, sops]);

  const report = useMemo(
    () =>
      buildMonthlyReportData({
        year: period.year,
        month: period.month,
        workers,
        sops,
        completions,
        attendanceLogs,
        queries,
        departmentFilter,
      }),
    [period.year, period.month, workers, sops, completions, attendanceLogs, queries, departmentFilter]
  );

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
      setExportNotice({ type: 'ok', text: `Excel downloaded for ${report.monthLabel}` });
    } catch (err) {
      setExportNotice({ type: 'err', text: err?.message || 'Could not generate Excel file.' });
    }
  };

  const handleExportPdf = () => {
    try {
      exportReportPdf(report, { orgName, outletName });
      setExportNotice({ type: 'ok', text: `PDF downloaded for ${report.monthLabel}` });
    } catch (err) {
      setExportNotice({ type: 'err', text: err?.message || 'Could not generate PDF file.' });
    }
  };

  const { kpis } = report;
  const otStaff = useMemo(
    () => report.staffRows.filter((s) => s.overtimeMinutes > 0),
    [report.staffRows]
  );
  const attentionSops = useMemo(
    () => report.sopReportRows.filter((s) => s.late > 0 || s.rejected > 0 || s.pending > 0).slice(0, 6),
    [report.sopReportRows]
  );

  return (
    <div className="rpt-shell">
      {/* Top Header */}
      <div className="rpt-header">
        <div className="rpt-header-left">
          <button
            type="button"
            className="w-icon-btn rpt-back-btn"
            onClick={onBack}
            aria-label="Back to Today"
          >
            <ArrowLeft size={20} strokeWidth={2.4} />
          </button>
          <div style={{ minWidth: 0 }}>
            <h1 className="rpt-title">Reports</h1>
            <div className="rpt-sub w-num">
              {outletName} · {report.monthLabel}
              {departmentFilter !== 'All' ? ` · ${departmentFilter}` : ''}
            </div>
          </div>
        </div>

        <div className="rpt-export-actions">
          <button
            type="button"
            className="w-btn w-btn-subtle w-btn-sm rpt-export-btn"
            onClick={handleExportExcel}
          >
            <FileSpreadsheet size={16} color="#065f46" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            className="w-btn w-btn-primary w-btn-sm rpt-export-btn"
            onClick={handleExportPdf}
          >
            <FileText size={16} />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {exportNotice && (
        <div
          className={`rpt-notice ${exportNotice.type === 'err' ? 'is-err' : 'is-ok'}`}
          role="status"
        >
          {exportNotice.type === 'err' ? <AlertTriangle size={15} /> : <Check size={15} strokeWidth={3} />}
          <span>{exportNotice.text}</span>
        </div>
      )}

      {/* Controls: Month switcher + Department filter */}
      <div className="rpt-controls">
        <div className="rpt-month-picker">
          <button
            type="button"
            className="rpt-month-btn"
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
          >
            <ChevronLeft size={18} />
          </button>
          <div className="rpt-month-label w-num">
            <CalendarDays size={15} />
            <span>{report.monthLabel}</span>
          </div>
          <button
            type="button"
            className="rpt-month-btn"
            onClick={() => shiftMonth(1)}
            disabled={isAtCurrentMonth}
            aria-label="Next month"
          >
            <ChevronRight size={18} />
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

      {/* Report Sub-Tabs */}
      <div className="rpt-tabs" role="tablist" aria-label="Report views">
        {REPORT_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            className={`rpt-tab-btn ${activeTab === t.id ? 'active' : ''}`}
            onClick={() => setActiveTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div className="rpt-section-stack">
          <div className="rpt-kpi-grid">
            <KpiCard
              icon={Users}
              label="Attendance"
              value={`${kpis.attendancePct}%`}
              sub={`${kpis.totalPresent} present · ${kpis.totalAbsent} absent`}
              tone={kpis.attendancePct >= 85 ? 'green' : kpis.attendancePct >= 65 ? 'amber' : 'red'}
            />
            <KpiCard
              icon={Clock}
              label="On-time check-ins"
              value={`${kpis.onTimeCheckInPct}%`}
              sub={`${kpis.totalLateCheckIns} late (${kpis.totalLateCheckInLabel})`}
              tone={kpis.totalLateCheckIns === 0 ? 'green' : 'amber'}
            />
            <KpiCard
              icon={Timer}
              label="Total overtime"
              value={kpis.totalOvertimeLabel}
              sub={`${kpis.totalOvertimeShifts} overtime ${kpis.totalOvertimeShifts === 1 ? 'shift' : 'shifts'}`}
              tone={kpis.totalOvertimeMinutes > 0 ? 'indigo' : 'neutral'}
            />
            <KpiCard
              icon={CheckCircle2}
              label="SOP on-time rate"
              value={`${kpis.sopOnTimePct}%`}
              sub={`${kpis.totalSopOnTime} on time · ${kpis.totalSopLate} late`}
              tone={kpis.sopOnTimePct >= 85 ? 'green' : kpis.sopOnTimePct >= 65 ? 'amber' : 'red'}
            />
            <KpiCard
              icon={ClipboardCheck}
              label="SOP completion"
              value={`${kpis.sopCompletionPct}%`}
              sub={`${kpis.totalSopCompleted}/${kpis.totalSopExpected} completed`}
              tone="neutral"
            />
            <KpiCard
              icon={AlertTriangle}
              label="Redo & issues"
              value={String(kpis.totalSopRejected)}
              sub={`${kpis.totalIssues} queries · ${kpis.totalEarlyOuts} early outs`}
              tone={kpis.totalSopRejected > 0 ? 'red' : 'green'}
            />
          </div>

          <div className="rpt-overview-grid">
            {/* Overtime Leaders Card */}
            <div className="w-card rpt-card">
              <div className="rpt-card-head">
                <div>
                  <h2 className="rpt-card-title">Overtime summary</h2>
                  <div className="rpt-card-sub w-num">
                    {kpis.totalWorkedLabel} worked · {kpis.totalOvertimeLabel} overtime
                  </div>
                </div>
                <button
                  type="button"
                  className="rpt-link-btn"
                  onClick={() => setActiveTab('overtime')}
                >
                  View all
                </button>
              </div>
              {otStaff.length === 0 ? (
                <div className="rpt-empty-mini">
                  No overtime recorded in {report.monthLabel}.
                </div>
              ) : (
                <div className="rpt-mini-list">
                  {otStaff.slice(0, 6).map((s) => (
                    <div key={s.id} className="rpt-mini-row">
                      <div style={{ minWidth: 0 }}>
                        <div className="rpt-mini-name">{s.name}</div>
                        <div className="rpt-mini-meta w-num">
                          {s.department} · {s.overtimeDays} {s.overtimeDays === 1 ? 'shift' : 'shifts'} · {s.totalWorkedLabel} worked
                        </div>
                      </div>
                      <span className="rpt-badge is-ot w-num">+{s.overtimeLabel}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* SOPs Needing Attention */}
            <div className="w-card rpt-card">
              <div className="rpt-card-head">
                <div>
                  <h2 className="rpt-card-title">SOP punctuality check</h2>
                  <div className="rpt-card-sub w-num">
                    {kpis.totalSopOnTime} on time · {kpis.totalSopLate} late · {kpis.totalSopApproved} approved
                  </div>
                </div>
                <button
                  type="button"
                  className="rpt-link-btn"
                  onClick={() => setActiveTab('sops')}
                >
                  View all
                </button>
              </div>
              {attentionSops.length === 0 ? (
                <div className="rpt-empty-mini">
                  All checklists are on track for {report.monthLabel}.
                </div>
              ) : (
                <div className="rpt-mini-list">
                  {attentionSops.map((s) => (
                    <div key={s.id} className="rpt-mini-row">
                      <div style={{ minWidth: 0 }}>
                        <div className="rpt-mini-name">{s.title}</div>
                        <div className="rpt-mini-meta w-num">
                          {s.department} · Due {s.dueLabel} · {s.completed}/{s.expected} done
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                        {s.late > 0 && (
                          <span className="rpt-badge is-amber w-num">{s.late} late</span>
                        )}
                        {s.rejected > 0 && (
                          <span className="rpt-badge is-red w-num">{s.rejected} redo</span>
                        )}
                        {s.late === 0 && s.rejected === 0 && s.pending > 0 && (
                          <span className="rpt-badge is-neutral w-num">{s.pending} left</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="w-card rpt-card">
            <div className="rpt-card-head">
              <div>
                <h2 className="rpt-card-title">Attendance &amp; break highlights</h2>
                <div className="rpt-card-sub w-num">
                  {report.elapsedDaysCount} elapsed {report.elapsedDaysCount === 1 ? 'day' : 'days'} tracked in {report.monthLabel}
                </div>
              </div>
              <button
                type="button"
                className="rpt-link-btn"
                onClick={() => setActiveTab('staff')}
              >
                Staff report
              </button>
            </div>
            <div className="rpt-highlight-strip">
              <div className="rpt-highlight-item">
                <span className="rpt-highlight-val w-num">{kpis.totalPresent}</span>
                <span className="rpt-highlight-lbl">Present days</span>
              </div>
              <div className="rpt-highlight-item">
                <span className="rpt-highlight-val w-num is-red">{kpis.totalAbsent}</span>
                <span className="rpt-highlight-lbl">Absent days</span>
              </div>
              <div className="rpt-highlight-item">
                <span className="rpt-highlight-val w-num is-amber">{kpis.totalLateCheckIns}</span>
                <span className="rpt-highlight-lbl">Late check-ins</span>
              </div>
              <div className="rpt-highlight-item">
                <span className="rpt-highlight-val w-num is-amber">{kpis.totalEarlyOuts}</span>
                <span className="rpt-highlight-lbl">Early check-outs</span>
              </div>
              <div className="rpt-highlight-item">
                <span className="rpt-highlight-val w-num is-red">{kpis.totalLunchLate}</span>
                <span className="rpt-highlight-lbl">Lunch late</span>
              </div>
              <div className="rpt-highlight-item">
                <span className="rpt-highlight-val w-num">{kpis.totalWorkedLabel}</span>
                <span className="rpt-highlight-lbl">Total worked</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STAFF & OVERTIME TAB */}
      {activeTab === 'staff' && (
        <div className="w-card rpt-card">
          <div className="rpt-card-head">
            <div>
              <h2 className="rpt-card-title">Staff attendance, work &amp; overtime</h2>
              <div className="rpt-card-sub w-num">
                {report.staffRows.length} staff · {kpis.totalWorkedLabel} total worked · {kpis.totalOvertimeLabel} overtime
              </div>
            </div>
          </div>
          <div className="rpt-table-wrap">
            <table className="rpt-table w-num">
              <thead>
                <tr>
                  <th>Staff</th>
                  <th>Dept</th>
                  <th>Shift</th>
                  <th>Present</th>
                  <th>Absent</th>
                  <th>Late In</th>
                  <th>Early Out</th>
                  <th>Worked</th>
                  <th>Overtime</th>
                  <th>Lunch Late</th>
                  <th>SOPs Done</th>
                  <th>On-Time %</th>
                  <th>Redo</th>
                </tr>
              </thead>
              <tbody>
                {report.staffRows.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="rpt-td-empty">
                      No staff data found for {report.monthLabel}.
                    </td>
                  </tr>
                ) : (
                  report.staffRows.map((s) => (
                    <tr key={s.id}>
                      <td className="rpt-td-strong">{s.name}</td>
                      <td>{s.department}</td>
                      <td>{s.shiftLabel}</td>
                      <td>
                        <span className="rpt-inline-main">{s.presentDays}</span>
                        <span className="rpt-inline-sub"> ({s.attendancePct}%)</span>
                      </td>
                      <td className={s.absentDays > 0 ? 'rpt-text-red' : ''}>{s.absentDays}</td>
                      <td className={s.lateCheckInDays > 0 ? 'rpt-text-amber' : ''}>
                        {s.lateCheckInDays > 0 ? `${s.lateCheckInDays} (${s.lateCheckInLabel})` : '—'}
                      </td>
                      <td className={s.earlyCheckOutDays > 0 ? 'rpt-text-amber' : ''}>
                        {s.earlyCheckOutDays > 0 ? `${s.earlyCheckOutDays} (${s.earlyCheckOutLabel})` : '—'}
                      </td>
                      <td>{s.totalWorkedLabel}</td>
                      <td>
                        {s.overtimeMinutes > 0 ? (
                          <span className="rpt-badge is-ot">
                            +{s.overtimeLabel} ({s.overtimeDays}d)
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className={s.lunchLateDays > 0 ? 'rpt-text-red' : ''}>
                        {s.lunchLateDays > 0 ? s.lunchLateDays : '—'}
                      </td>
                      <td>{`${s.tasksCompleted}/${s.tasksAssigned}`}</td>
                      <td>
                        <span
                          className={`rpt-badge ${
                            s.taskOnTimePct >= 85
                              ? 'is-green'
                              : s.taskOnTimePct >= 65
                              ? 'is-amber'
                              : 'is-red'
                          }`}
                        >
                          {s.taskOnTimePct}%
                        </span>
                      </td>
                      <td className={s.tasksRejected > 0 ? 'rpt-text-red' : ''}>
                        {s.tasksRejected > 0 ? s.tasksRejected : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {report.staffRows.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={3}>Total / Average</td>
                    <td>{`${kpis.totalPresent} (${kpis.attendancePct}%)`}</td>
                    <td>{kpis.totalAbsent}</td>
                    <td>{`${kpis.totalLateCheckIns} (${kpis.totalLateCheckInLabel})`}</td>
                    <td>{kpis.totalEarlyOuts}</td>
                    <td>{kpis.totalWorkedLabel}</td>
                    <td>
                      <span className="rpt-badge is-ot">
                        {kpis.totalOvertimeMinutes > 0 ? `+${kpis.totalOvertimeLabel}` : '0m'}
                      </span>
                    </td>
                    <td>{kpis.totalLunchLate}</td>
                    <td>{`${kpis.totalSopCompleted}/${kpis.totalSopExpected}`}</td>
                    <td>{`${kpis.sopOnTimePct}%`}</td>
                    <td>{kpis.totalSopRejected}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* SOP REPORT TAB */}
      {activeTab === 'sops' && (
        <div className="rpt-section-stack">
          <div className="w-card rpt-card">
            <div className="rpt-card-head">
              <div>
                <h2 className="rpt-card-title">Monthly SOP report (on-time vs late)</h2>
                <div className="rpt-card-sub w-num">
                  {report.sopReportRows.length} checklists · {kpis.totalSopOnTime} on time · {kpis.totalSopLate} late
                </div>
              </div>
            </div>
            <div className="rpt-table-wrap">
              <table className="rpt-table w-num">
                <thead>
                  <tr>
                    <th>SOP</th>
                    <th>Dept</th>
                    <th>Type</th>
                    <th>Due Time</th>
                    <th>Expected</th>
                    <th>Done</th>
                    <th>On Time</th>
                    <th>Late</th>
                    <th>Pending</th>
                    <th>Redo</th>
                    <th>Photos</th>
                    <th>On-Time %</th>
                    <th>Completion %</th>
                  </tr>
                </thead>
                <tbody>
                  {report.sopReportRows.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="rpt-td-empty">
                        No SOPs found for this department filter.
                      </td>
                    </tr>
                  ) : (
                    report.sopReportRows.map((s) => (
                      <tr key={s.id}>
                        <td className="rpt-td-strong">{s.title}</td>
                        <td>{s.department}</td>
                        <td>{s.typeLabel}</td>
                        <td>{s.dueLabel}</td>
                        <td>{s.expected}</td>
                        <td>{s.completed}</td>
                        <td className={s.onTime > 0 ? 'rpt-text-green' : ''}>{s.onTime}</td>
                        <td className={s.late > 0 ? 'rpt-text-amber' : ''}>{s.late}</td>
                        <td>{s.pending}</td>
                        <td className={s.rejected > 0 ? 'rpt-text-red' : ''}>{s.rejected}</td>
                        <td>{s.photoProofCount}</td>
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
                        <td>{s.completionPct}%</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="w-card rpt-card">
            <div className="rpt-card-head">
              <div>
                <h2 className="rpt-card-title">SOP activity log</h2>
                <div className="rpt-card-sub w-num">
                  {report.sopActivityRows.length} submissions recorded in {report.monthLabel}
                </div>
              </div>
              <button
                type="button"
                className="rpt-link-btn"
                onClick={() => setShowSopLog((v) => !v)}
              >
                {showSopLog ? 'Hide log' : 'Show log'}
              </button>
            </div>
            {showSopLog && (
              <div className="rpt-table-wrap">
                <table className="rpt-table w-num">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>SOP</th>
                      <th>Staff</th>
                      <th>Due</th>
                      <th>Submitted</th>
                      <th>Timeliness</th>
                      <th>Review</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.sopActivityRows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="rpt-td-empty">
                          No checklist submissions in {report.monthLabel}.
                        </td>
                      </tr>
                    ) : (
                      report.sopActivityRows.slice(0, 120).map((r) => (
                        <tr key={r.id}>
                          <td>{r.dateLabel}</td>
                          <td className="rpt-td-strong">{r.sopTitle}</td>
                          <td>{r.workerName}</td>
                          <td>{r.dueLabel}</td>
                          <td>{r.submittedAt}</td>
                          <td>
                            <span
                              className={`rpt-badge ${
                                r.isLate ? 'is-amber' : r.isOnTime ? 'is-green' : 'is-neutral'
                              }`}
                            >
                              {r.timeliness}
                            </span>
                          </td>
                          <td>
                            <span
                              className={`rpt-badge ${
                                r.reviewStatus === 'Approved'
                                  ? 'is-green'
                                  : r.reviewStatus === 'Redo'
                                  ? 'is-red'
                                  : 'is-neutral'
                              }`}
                            >
                              {r.reviewStatus}
                            </span>
                          </td>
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

      {/* OVERTIME LOG TAB */}
      {activeTab === 'overtime' && (
        <div className="rpt-section-stack">
          <div className="rpt-kpi-grid rpt-kpi-grid-4">
            <KpiCard
              icon={Timer}
              label="Total overtime"
              value={kpis.totalOvertimeLabel}
              sub={report.monthLabel}
              tone={kpis.totalOvertimeMinutes > 0 ? 'indigo' : 'neutral'}
            />
            <KpiCard
              icon={CalendarDays}
              label="Overtime shifts"
              value={String(kpis.totalOvertimeShifts)}
              sub="Past shift end / hours"
              tone={kpis.totalOvertimeShifts > 0 ? 'indigo' : 'neutral'}
            />
            <KpiCard
              icon={Users}
              label="Staff with OT"
              value={String(otStaff.length)}
              sub={`of ${kpis.staffCount} staff`}
              tone="neutral"
            />
            <KpiCard
              icon={Clock}
              label="Total worked"
              value={kpis.totalWorkedLabel}
              sub={`${kpis.totalPresent} total shifts`}
              tone="green"
            />
          </div>

          <div className="w-card rpt-card">
            <div className="rpt-card-head">
              <div>
                <h2 className="rpt-card-title">Overtime totals by staff</h2>
                <div className="rpt-card-sub">
                  Ranked by total overtime hours this month
                </div>
              </div>
            </div>
            {otStaff.length === 0 ? (
              <div className="rpt-empty-mini">
                No staff worked overtime in {report.monthLabel}.
              </div>
            ) : (
              <div className="rpt-mini-list">
                {otStaff.map((s) => (
                  <div key={s.id} className="rpt-mini-row">
                    <div style={{ minWidth: 0 }}>
                      <div className="rpt-mini-name">{s.name}</div>
                      <div className="rpt-mini-meta w-num">
                        {s.department} · Shift {s.shiftLabel} · {s.overtimeDays} OT {s.overtimeDays === 1 ? 'shift' : 'shifts'} · {s.totalWorkedLabel} worked
                      </div>
                    </div>
                    <span className="rpt-badge is-ot w-num">+{s.overtimeLabel}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="w-card rpt-card">
            <div className="rpt-card-head">
              <div>
                <h2 className="rpt-card-title">Overtime shift details</h2>
                <div className="rpt-card-sub w-num">
                  Every shift worked past scheduled check-out time or work-hours target
                </div>
              </div>
            </div>
            <div className="rpt-table-wrap">
              <table className="rpt-table w-num">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Staff</th>
                    <th>Dept</th>
                    <th>Shift</th>
                    <th>Check-In</th>
                    <th>Check-Out</th>
                    <th>Worked</th>
                    <th>Overtime</th>
                  </tr>
                </thead>
                <tbody>
                  {report.overtimeShiftRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="rpt-td-empty">
                        No overtime shifts recorded in {report.monthLabel}.
                      </td>
                    </tr>
                  ) : (
                    report.overtimeShiftRows.map((r) => (
                      <tr key={r.id}>
                        <td>{r.dateLabel}</td>
                        <td className="rpt-td-strong">{r.workerName}</td>
                        <td>{r.department}</td>
                        <td>{r.shiftLabel}</td>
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
    </div>
  );
}

function KpiCard({ icon: Icon, label, value, sub, tone = 'neutral' }) {
  return (
    <div className={`rpt-kpi-card is-${tone}`}>
      <div className="rpt-kpi-top">
        <Icon size={14} strokeWidth={2.5} />
        <span>{label}</span>
      </div>
      <div className="rpt-kpi-val w-num">{value}</div>
      <div className="rpt-kpi-sub w-num">{sub}</div>
    </div>
  );
}
