import { useState, useMemo, useRef, useEffect } from 'react';
import {
  Check,
  Eye,
  X,
  ZoomIn,
  ZoomOut,
  Download,
  RotateCcw,
  Clock,
  AlertTriangle,
  Megaphone,
  ChevronRight,
  ShieldCheck,
  XCircle,
  Banknote,
  Package,
  Thermometer,
  Calendar,
  BarChart3,
  Video,
  FileText,
  Star,
  PenTool,
  MessageSquare,
  Hash,
  ListChecks,
  ArrowRightLeft,
} from 'lucide-react';
import { todayKey, dayKeyFor, computeProgress } from '../lib/api.js';
import { formatDueTime, getSopDueTime, isTaskOverdue } from '../lib/dueTime.js';
import { getSopDepartment, getDepartmentColor } from '../lib/departments.js';
import { getTimeGreeting } from '../lib/workerStats.js';
import { getCompletionReview, approveCompletion, rejectCompletion } from '../lib/reviews.js';
import {
  getStepType,
  CASH_DENOMINATIONS,
  calcCashTotal,
  formatCashAmount,
  calcInventoryDiff,
  evaluateTemperature,
  evaluateExpiry,
} from '../lib/stepLogs.js';
import { getSopMeta, getStepPhotos, isSopScheduledForDate } from '../lib/sopEngine.js';
import { isHandoverActiveOnDate } from '../lib/handovers.js';

function getOriginFromEvent(e) {
  const rect = e?.currentTarget?.getBoundingClientRect?.();
  if (!rect) return null;
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export default function TodayProgress({
  sops,
  workers,
  allWorkers = null,
  completions,
  queries = [],
  notices = [],
  handovers = [],
  managerName,
  restaurantId,
  managerId,
  onReviewed,
  onOpenInbox,
  onOpenReports,
  initialReviewTarget = null,
  onConsumeReviewTarget,
}) {
  const lookupWorkers = allWorkers && allWorkers.length > 0 ? allWorkers : workers;
  const [taskFilter, setTaskFilter] = useState('pending'); // 'pending' | 'completed' | 'approved'
  const [viewing, setViewing] = useState(null);
  const [viewOrigin, setViewOrigin] = useState(null);
  const [viewClosing, setViewClosing] = useState(false);
  const [activePhoto, setActivePhoto] = useState(null);
  const [showReport, setShowReport] = useState(false);
  const [reportOrigin, setReportOrigin] = useState(null);
  const [reportClosing, setReportClosing] = useState(false);
  const closeTimerRef = useRef(null);
  const reportCloseTimerRef = useRef(null);
  const listRef = useRef(null);
  const today = todayKey();

  const openReport = (e) => {
    if (onOpenReports) {
      onOpenReports(e);
      return;
    }
    if (reportCloseTimerRef.current) {
      window.clearTimeout(reportCloseTimerRef.current);
      reportCloseTimerRef.current = null;
    }
    setReportOrigin(getOriginFromEvent(e));
    setReportClosing(false);
    setShowReport(true);
  };

  const closeReport = () => {
    if (reportCloseTimerRef.current) window.clearTimeout(reportCloseTimerRef.current);
    setReportClosing(true);
    reportCloseTimerRef.current = window.setTimeout(() => {
      setShowReport(false);
      setReportClosing(false);
      reportCloseTimerRef.current = null;
    }, 220);
  };

  const jumpToFilter = (nextFilter) => {
    setTaskFilter(nextFilter);
    if (showReport) closeReport();
    window.setTimeout(() => {
      listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 30);
  };

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
      if (reportCloseTimerRef.current) window.clearTimeout(reportCloseTimerRef.current);
    };
  }, []);

  const openViewer = (row, e) => {
    if (!row.completion) return;
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    setViewOrigin(getOriginFromEvent(e));
    setViewClosing(false);
    setViewing(row);
  };

  const closeViewer = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    setViewClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      setViewing(null);
      setViewClosing(false);
      closeTimerRef.current = null;
    }, 220);
  };

  // Build per-row status list (honoring shared "any one completes" mode and active task handovers)
  const rows = useMemo(() => {
    const out = [];
    const buildRow = (sop, worker, department, dKey, handedOverFrom = null, isShared = false, sharedTeamSize = 0) => {
      const workerId = worker.id;
      const completion =
        completions.find(
          (c) => c.sop_id === sop.id && c.worker_id === workerId && c.day_key === dKey
        ) ||
        (sop.type === 'onetime'
          ? completions.find(
              (c) => c.sop_id === sop.id && c.worker_id === workerId && c.completed_at
            )
          : undefined);

      const review = getCompletionReview(completion);

      if (sop.type === 'onetime' && completion?.completed_at) {
        return {
          id: `${sop.id}-${workerId}`,
          sop,
          worker,
          department,
          status: review.status === 'approved' ? 'approved' : 'done-prior',
          review,
          completion,
          prog: { done: sop.steps.length, total: sop.steps.length, pct: 100 },
          dueTime: getSopDueTime(sop),
          overdue: false,
          handedOverFrom,
          isShared,
          sharedTeamSize,
        };
      }

      const prog = computeProgress(sop, completion);
      const dueTime = getSopDueTime(sop);
      const overdue = isTaskOverdue(sop, completion);
      let status;
      if (completion?.completed_at && review.status === 'approved') status = 'approved';
      else if (completion?.completed_at) status = 'done';
      else if (review.status === 'rejected') status = 'rejected';
      else if (prog.done > 0) status = 'in-progress';
      else status = 'not-started';

      return {
        id: `${sop.id}-${workerId}`,
        sop,
        worker,
        department,
        status,
        review,
        completion,
        prog,
        dueTime,
        overdue,
        handedOverFrom,
        isShared,
        sharedTeamSize,
      };
    };

    sops.forEach((sop) => {
      if (!isSopScheduledForDate(sop, today)) return;
      const department = getSopDepartment(sop);
      const dKey = dayKeyFor(sop.type);
      const meta = getSopMeta(sop);
      const isAnyOne = meta.completion_mode === 'any_one' && (sop.assigned_to || []).length >= 2;

      // Map active handovers for this SOP today
      const activeHandovers = handovers.filter(
        (h) => h.sop_id === sop.id && isHandoverActiveOnDate(h, today)
      );
      const handedOutIds = new Set(activeHandovers.map((h) => h.from_worker_id));
      const effectiveEntries = [];
      const seenWorkerIds = new Set();

      (sop.assigned_to || []).forEach((workerId) => {
        if (handedOutIds.has(workerId)) return;
        const worker = workers.find((w) => w.id === workerId);
        if (!worker || seenWorkerIds.has(workerId)) return;
        seenWorkerIds.add(workerId);
        effectiveEntries.push({ worker, handedOverFrom: null });
      });

      activeHandovers.forEach((h) => {
        const toWorker = lookupWorkers.find((w) => w.id === h.to_worker_id);
        const fromWorker = lookupWorkers.find((w) => w.id === h.from_worker_id);
        if (!toWorker || seenWorkerIds.has(toWorker.id)) return;
        seenWorkerIds.add(toWorker.id);
        effectiveEntries.push({
          worker: toWorker,
          handedOverFrom: fromWorker?.full_name || 'Teammate',
        });
      });

      if (isAnyOne && effectiveEntries.length >= 2) {
        const candidates = effectiveEntries.map((entry) =>
          buildRow(sop, entry.worker, department, dKey, entry.handedOverFrom, true, effectiveEntries.length)
        );
        const winner =
          candidates.find((c) => c.status === 'approved') ||
          candidates.find((c) => c.status === 'done' || c.status === 'done-prior') ||
          candidates.find((c) => c.status === 'rejected') ||
          candidates.find((c) => c.status === 'in-progress') ||
          candidates.find((c) => Boolean(c.handedOverFrom)) ||
          candidates[0];
        if (winner) out.push(winner);
        return;
      }

      effectiveEntries.forEach((entry) => {
        out.push(
          buildRow(sop, entry.worker, department, dKey, entry.handedOverFrom, isAnyOne, effectiveEntries.length)
        );
      });
    });
    return out;
  }, [sops, workers, lookupWorkers, completions, handovers, today]);

  useEffect(() => {
    if (!initialReviewTarget || rows.length === 0) return;
    const match = rows.find((r) => {
      if (initialReviewTarget.completionId && r.completion?.id === initialReviewTarget.completionId) {
        return true;
      }
      if (
        initialReviewTarget.sopId &&
        initialReviewTarget.workerId &&
        r.sop.id === initialReviewTarget.sopId &&
        r.worker.id === initialReviewTarget.workerId
      ) {
        return true;
      }
      return false;
    });
    if (!match || !match.completion) return;
    setTaskFilter(match.status === 'approved' ? 'approved' : 'completed');
    setViewOrigin(null);
    setViewClosing(false);
    setViewing(match);
    if (onConsumeReviewTarget) onConsumeReviewTarget();
  }, [initialReviewTarget, rows, onConsumeReviewTarget]);

  const approvedRows = rows.filter((r) => r.status === 'approved');
  const completedRows = rows.filter((r) => r.status === 'done' || r.status === 'done-prior');
  const pendingRows = rows
    .filter(
      (r) => r.status !== 'approved' && r.status !== 'done' && r.status !== 'done-prior'
    )
    .sort((a, b) => {
      const aRej = a.status === 'rejected' ? 1 : 0;
      const bRej = b.status === 'rejected' ? 1 : 0;
      return bRej - aRej;
    });
  const rejectedRows = rows.filter((r) => r.status === 'rejected');
  const overdueRows = rows.filter((r) => r.overdue);

  // Open non-duplicate staff queries / issues from the last 6 hours
  const openIssues = useMemo(
    () => queries.filter((q) => q.status === 'open'),
    [queries]
  );
  const manualIssues = useMemo(
    () => openIssues.filter((q) => !String(q.message || '').startsWith('Overdue task:')),
    [openIssues]
  );

  const attentionCount = overdueRows.length + rejectedRows.length + manualIssues.length;
  const totalAssigned = rows.length;
  const totalFinishedCount = approvedRows.length + completedRows.length;
  const approvedPct = totalAssigned > 0 ? Math.round((approvedRows.length / totalAssigned) * 100) : 0;
  const completedOnlyPct = totalAssigned > 0 ? Math.round((completedRows.length / totalAssigned) * 100) : 0;
  const taskDonePct = totalAssigned > 0 ? Math.round((totalFinishedCount / totalAssigned) * 100) : 0;

  // Compact department rows (shows exact done/total ratio)
  const deptBreakdown = useMemo(() => {
    const map = new Map();
    rows.forEach((r) => {
      if (!map.has(r.department)) {
        map.set(r.department, { name: r.department, done: 0, total: 0 });
      }
      const entry = map.get(r.department);
      entry.total += 1;
      if (r.status === 'approved' || r.status === 'done' || r.status === 'done-prior') entry.done += 1;
    });
    return Array.from(map.values())
      .map((d) => ({
        ...d,
        pct: d.total > 0 ? Math.round((d.done / d.total) * 100) : 0,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [rows]);

  const greeting = getTimeGreeting();
  const firstName = (managerName || 'Manager').split(' ')[0];
  const formattedDate = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const shownRows = useMemo(() => {
    const rank = (r) => {
      if (r.status === 'rejected') return 0; // Redo first
      if (r.overdue) return 1; // Delayed next
      if (r.status === 'in-progress') return 2;
      return 3; // Not started
    };
    return rows
      .filter((r) => r.status !== 'approved' && r.status !== 'done' && r.status !== 'done-prior')
      .sort((a, b) => rank(a) - rank(b));
  }, [rows]);

  return (
    <div>
      {/* Clean Tasks header with Reports button */}
      <div className="own-d-page-head" style={{ marginBottom: 14 }}>
        <h1 className="own-d-page-title">Tasks</h1>
        <button
          type="button"
          className="own-cap-btn is-dark is-sm"
          onClick={openReport}
          aria-label="Open reports"
        >
          <BarChart3 size={14} />
          <span>Reports</span>
        </button>
      </div>

      {/* Big Solid Cobalt Blue Today's Task Progress Bar */}
      <div style={{ marginBottom: 16 }}>
        <button
          type="button"
          className="own-fillbar-card is-blue"
          onClick={(e) => {
            if (reportCloseTimerRef.current) {
              window.clearTimeout(reportCloseTimerRef.current);
              reportCloseTimerRef.current = null;
            }
            setReportOrigin(getOriginFromEvent(e));
            setReportClosing(false);
            setShowReport(true);
          }}
          aria-label={`Today's task progress: ${taskDonePct}% done`}
        >
          <div
            className="own-fillbar-fill"
            style={{ width: `${Math.min(100, Math.max(taskDonePct, 28))}%` }}
          />
          <div className="own-fillbar-content">
            <div className="own-fillbar-top">
              <span className="own-fillbar-label">Today&apos;s task</span>
              <span className="own-fillbar-sub w-num">
                {totalFinishedCount}/{totalAssigned} done
                {overdueRows.length > 0 ? ` · ${overdueRows.length} delayed` : ''}
              </span>
            </div>
            <div className="own-fillbar-bottom">
              <span className="own-fillbar-icon"><Check size={22} strokeWidth={2.8} /></span>
              <span className="own-fillbar-pct w-num">{taskDonePct}<small>%</small></span>
            </div>
          </div>
        </button>
      </div>

      <div ref={listRef} style={{ scrollMarginTop: 72 }} />

      {/* Today's Report Pop-up Modal */}
      {showReport && (
        <div
          className={`w-modal-backdrop ${reportClosing ? 'closing' : ''}`}
          onClick={closeReport}
          role="dialog"
          aria-modal="true"
          aria-label="Today's report"
        >
          <div
            className={`w-modal-sheet ${reportClosing ? 'closing' : ''}`}
            style={{
              maxWidth: 480,
              '--pop-dx': `${reportOrigin ? Math.round(reportOrigin.x - (typeof window !== 'undefined' ? window.innerWidth : 400) / 2) : 0}px`,
              '--pop-dy': `${reportOrigin ? Math.round(reportOrigin.y - (typeof window !== 'undefined' ? window.innerHeight : 800) / 2) : 40}px`,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-modal-head">
              <div>
                <h2 className="w-modal-title">Today’s report</h2>
                <div className="w-modal-sub w-num">{taskDonePct}% done · {formattedDate}</div>
              </div>
              <button type="button" className="w-icon-btn" onClick={closeReport} aria-label="Close report">
                <X size={22} />
              </button>
            </div>

            {/* 4 Clear Glanceable Tiles: Approved · Needs review · Not done · Delayed / Issues */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
              <button
                type="button"
                className={`m-report-tile-btn ${taskFilter === 'approved' ? 'is-selected-green' : ''}`}
                onClick={() => jumpToFilter('approved')}
                style={{
                  background: '#16a34a',
                  color: '#ffffff',
                  borderRadius: 16,
                  padding: '13px 12px',
                  textAlign: 'center',
                }}
                aria-label={`View ${approvedRows.length} approved tasks`}
              >
                <div className="w-num" style={{ fontSize: 26, fontWeight: 900, color: '#ffffff', lineHeight: 1.05 }}>
                  {approvedRows.length}
                </div>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: 'rgba(255, 255, 255, 0.92)', marginTop: 4 }}>
                  Approved
                </div>
              </button>

              <button
                type="button"
                className={`m-report-tile-btn ${taskFilter === 'completed' ? 'is-selected' : ''}`}
                onClick={() => jumpToFilter('completed')}
                style={{
                  background: completedRows.length > 0 ? 'var(--w-tab-soft)' : '#f1f5f9',
                  borderRadius: 16,
                  padding: '13px 12px',
                  textAlign: 'center',
                }}
                aria-label={`View ${completedRows.length} tasks needing review`}
              >
                <div
                  className="w-num"
                  style={{
                    fontSize: 26,
                    fontWeight: 900,
                    color: completedRows.length > 0 ? 'var(--w-tab-accent)' : 'var(--w-muted)',
                    lineHeight: 1.05,
                  }}
                >
                  {completedRows.length}
                </div>
                <div
                  style={{
                    fontSize: 12.5,
                    fontWeight: 800,
                    color: completedRows.length > 0 ? 'var(--w-tab-accent)' : 'var(--w-muted)',
                    marginTop: 4,
                  }}
                >
                  Needs review
                </div>
              </button>

              <button
                type="button"
                className={`m-report-tile-btn ${taskFilter === 'pending' ? 'is-selected-ink' : ''}`}
                onClick={() => jumpToFilter('pending')}
                style={{
                  background: '#f8fafc',
                  borderRadius: 16,
                  padding: '13px 12px',
                  textAlign: 'center',
                }}
                aria-label={`View ${pendingRows.length} pending tasks`}
              >
                <div className="w-num" style={{ fontSize: 26, fontWeight: 900, color: 'var(--w-ink)', lineHeight: 1.05 }}>
                  {pendingRows.length}
                </div>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--w-muted)', marginTop: 4 }}>
                  Not done
                </div>
              </button>

              <div
                style={{
                  background: attentionCount > 0 ? '#dc2626' : '#f8fafc',
                  borderRadius: 16,
                  padding: '13px 12px',
                  textAlign: 'center',
                }}
              >
                <div
                  className="w-num"
                  style={{
                    fontSize: 26,
                    fontWeight: 900,
                    color: attentionCount > 0 ? '#ffffff' : 'var(--w-muted)',
                    lineHeight: 1.05,
                  }}
                >
                  {attentionCount}
                </div>
                <div
                  style={{
                    fontSize: 12.5,
                    fontWeight: 800,
                    color: attentionCount > 0 ? 'rgba(255, 255, 255, 0.92)' : 'var(--w-muted)',
                    marginTop: 4,
                  }}
                >
                  Delayed / Issues
                </div>
              </div>
            </div>

            {/* Stacked Progress Bar: Approved (green) + Needs review (indigo) */}
            <div
              style={{
                marginTop: 14,
                height: 12,
                borderRadius: 999,
                background: '#e2e8f0',
                overflow: 'hidden',
                display: 'flex',
              }}
              aria-label={`${approvedRows.length} approved, ${completedRows.length} awaiting review of ${totalAssigned}`}
            >
              <div
                style={{
                  height: '100%',
                  width: `${approvedPct}%`,
                  background: '#16a34a',
                  transition: 'width 0.35s cubic-bezier(0.22,1,0.36,1)',
                }}
              />
              <div
                style={{
                  height: '100%',
                  width: `${completedOnlyPct}%`,
                  background: '#73736e',
                  transition: 'width 0.35s cubic-bezier(0.22,1,0.36,1)',
                }}
              />
            </div>
            <div className="w-num m-meta-line" style={{ marginTop: 6 }}>
              {approvedRows.length} approved · {completedRows.length} submitted · {pendingRows.length} pending
            </div>

            {/* Delayed Tasks, Redo Requests, Issues & Notices inside the report modal */}
            {(overdueRows.length > 0 || rejectedRows.length > 0 || manualIssues.length > 0) && (
              <>
                <div className="m-report-divider" />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: 13.5,
                        fontWeight: 900,
                        color: '#b91c1c',
                      }}
                    >
                      <AlertTriangle size={15} />
                      <span>Needs attention</span>
                    </span>
                    {onOpenInbox && manualIssues.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          closeReport();
                          onOpenInbox();
                        }}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          fontFamily: 'inherit',
                          fontSize: 13,
                          fontWeight: 800,
                          color: 'var(--w-tab-accent)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 2,
                          cursor: 'pointer',
                        }}
                      >
                        <span>Open Inbox</span>
                        <ChevronRight size={14} />
                      </button>
                    )}
                  </div>

                  {overdueRows.map((r) => (
                    <div
                      key={`od-${r.id}`}
                      style={{
                        background: '#ffffff',
                        border: '1px solid #dc2626',
                        borderRadius: 12,
                        padding: '9px 12px',
                        fontSize: 13.5,
                        fontWeight: 700,
                        color: 'var(--w-ink)',
                      }}
                    >
                      <strong style={{ color: '#b91c1c' }}>Delayed:</strong> {r.sop.title} · {r.worker.full_name} (due{' '}
                      {formatDueTime(r.dueTime)})
                    </div>
                  ))}

                  {rejectedRows.map((r) => (
                    <div
                      key={`rej-${r.id}`}
                      style={{
                        background: '#ffffff',
                        border: '1px solid #dc2626',
                        borderRadius: 12,
                        padding: '9px 12px',
                        fontSize: 13.5,
                        fontWeight: 700,
                        color: 'var(--w-ink)',
                      }}
                    >
                      <strong style={{ color: '#b91c1c' }}>Redo sent:</strong> {r.sop.title} · {r.worker.full_name}
                      {r.review?.reason ? ` — ${r.review.reason}` : ''}
                    </div>
                  ))}

                  {manualIssues.map((q) => {
                    const w = workers.find((x) => x.id === q.worker_id);
                    return (
                      <div
                        key={`iss-${q.id}`}
                        style={{
                          background: '#ffffff',
                          border: '1px solid rgba(20, 20, 20, 0.14)',
                          borderRadius: 12,
                          padding: '9px 12px',
                          fontSize: 13.5,
                          fontWeight: 700,
                          color: 'var(--w-ink)',
                        }}
                      >
                        <strong style={{ color: '#b8540b' }}>
                          {q.category === 'issue' ? 'Issue' : 'Query'}:
                        </strong>{' '}
                        {q.message}
                        {w ? ` — ${w.full_name}` : ''}
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {/* Active Notices quick indicator */}
            {notices.length > 0 && (
              <div
                style={{
                  marginTop: 12,
                  padding: '9px 12px',
                  borderRadius: 12,
                  background: '#f8fafc',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  fontSize: 13.5,
                  fontWeight: 800,
                  color: 'var(--w-ink)',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Megaphone size={14} color="var(--w-tab-accent)" />
                  <span>
                    {notices.length} active {notices.length === 1 ? 'notice' : 'notices'}
                  </span>
                </span>
                {onOpenInbox && (
                  <button
                    type="button"
                    onClick={() => {
                      closeReport();
                      onOpenInbox();
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      fontFamily: 'inherit',
                      fontSize: 13,
                      fontWeight: 800,
                      color: 'var(--w-tab-accent)',
                      cursor: 'pointer',
                    }}
                  >
                    Manage
                  </button>
                )}
              </div>
            )}

            {/* Simple Department Breakdown */}
            {deptBreakdown.length > 0 && (
              <>
                <div className="m-report-divider" />
                <div className="m-dept-bars">
                  {deptBreakdown.map((dept) => (
                    <div key={dept.name} className="m-dept-bar-row" style={{ gridTemplateColumns: '96px 1fr 56px' }}>
                      <div className="m-dept-bar-name" title={dept.name}>
                        {dept.name}
                      </div>
                      <div className="m-dept-bar-track">
                        <div
                          className="m-dept-bar-fill"
                          style={{
                            width: `${dept.pct}%`,
                            background: dept.done === dept.total ? '#16a34a' : '#52524e',
                          }}
                        />
                      </div>
                      <div className="m-dept-bar-pct w-num">
                        {dept.done}/{dept.total} done
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Filtered Task List */}
      {rows.length === 0 ? (
        <div className="w-card" style={{ textAlign: 'center', padding: '44px 20px' }}>
          <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>No tasks assigned</div>
          <div style={{ fontSize: 15, color: 'var(--w-muted)', fontWeight: 600 }}>
            Create and assign SOPs from the SOPs tab.
          </div>
        </div>
      ) : shownRows.length === 0 ? (
        <div className="w-card" style={{ textAlign: 'center', padding: '36px 20px' }}>
          <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>
            All caught up today
          </div>
          <div style={{ fontSize: 15, color: 'var(--w-muted)', fontWeight: 600 }}>
            Review submitted tasks on Home. Approved tasks are in Team &rarr; Logs.
          </div>
        </div>
      ) : (
        <div className="w-task-list">
          {shownRows.map((r) => {
            const isApproved = r.status === 'approved';
            const isSubmitted = r.status === 'done' || r.status === 'done-prior';
            const isDone = isApproved || isSubmitted;
            const isRejected = r.status === 'rejected';
            const isDelayed = Boolean(r.overdue && !isDone && !isRejected);
            const isSolid = !isApproved;
            const deptColor = getDepartmentColor(r.department);
            const cardBg = isRejected
              ? '#b91c1c'
              : isDelayed
              ? '#dc2626'
              : isSolid
              ? deptColor.accent
              : undefined;
            return (
              <div
                key={r.id}
                className={`w-task-card ${isApproved ? 'is-done' : ''} ${isSolid ? 'dept-solid-card' : ''}`}
                role={r.completion ? 'button' : undefined}
                tabIndex={r.completion ? 0 : undefined}
                style={{
                  cursor: r.completion ? 'pointer' : 'default',
                  ...(isSolid
                    ? {
                        background: cardBg,
                        color: '#ffffff',
                      }
                    : {
                        borderLeftWidth: 5,
                        borderLeftColor: deptColor.accent,
                      }),
                }}
                onClick={(e) => r.completion && openViewer(r, e)}
                onKeyDown={(e) => {
                  if (r.completion && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    openViewer(r, e);
                  }
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 17,
                      fontWeight: 800,
                      color: isSolid ? '#ffffff' : 'var(--w-muted)',
                    }}
                  >
                    {isRejected && <span className="w-redo-badge">Redo</span>}
                    {isDelayed && <span className="w-redo-badge">Delayed</span>}
                    {r.sop.title}
                  </div>
                  <div
                    className="m-meta-line w-num"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 5,
                      color: isSolid ? 'rgba(255, 255, 255, 0.9)' : undefined,
                    }}
                  >
                    <span
                      style={{
                        color: isSolid ? '#ffffff' : deptColor.text,
                        fontWeight: 800,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: 999,
                          background: isSolid ? '#ffffff' : deptColor.accent,
                          display: 'inline-block',
                        }}
                      />
                      {r.department}
                    </span>
                    {r.handedOverFrom ? (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 3,
                          fontWeight: 800,
                          color: isSolid ? '#ffffff' : '#4338ca',
                        }}
                      >
                        <ArrowRightLeft size={12} />
                        <span>Handed to {r.worker.full_name}</span>
                      </span>
                    ) : (
                      <span>
                        · {r.worker.full_name}
                        {r.isShared && !r.completion ? ` (any of ${r.sharedTeamSize})` : r.isShared ? ' (shared)' : ''}
                      </span>
                    )}
                    <span>· {r.sop.type === 'onetime' ? 'One-time' : 'Daily'}</span>
                  </div>

                  {isRejected && (
                    <div className="w-redo-reason-box">
                      <XCircle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                      <span>
                        Reason: {r.review?.reason || 'Sent back to redo — awaiting resubmission.'}
                      </span>
                    </div>
                  )}

                  {r.dueTime && !isDone && !isRejected && (
                    <div
                      className="w-num"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        marginTop: 5,
                        fontSize: 13.5,
                        fontWeight: 800,
                        color: isSolid ? (r.overdue ? '#fef08a' : '#ffffff') : r.overdue ? 'var(--w-red)' : 'var(--w-tab-accent)',
                      }}
                    >
                      {r.overdue ? <AlertTriangle size={14} /> : <Clock size={14} />}
                      <span>
                        {r.overdue
                          ? `Delayed · Due ${formatDueTime(r.dueTime)}`
                          : `Due by ${formatDueTime(r.dueTime)}`}
                      </span>
                    </div>
                  )}

                  {!isDone && r.prog.done > 0 && (
                    <div style={{ marginTop: 10 }}>
                      <div
                        className="w-num"
                        style={{
                          fontSize: 12.5,
                          fontWeight: 800,
                          color: isSolid ? 'rgba(255, 255, 255, 0.9)' : 'var(--w-muted)',
                          marginBottom: 4,
                        }}
                      >
                        {r.prog.done}/{r.prog.total} steps
                      </div>
                      <div className="w-progress">
                        <div className="w-progress-fill" style={{ width: `${r.prog.pct}%` }} />
                      </div>
                    </div>
                  )}

                  {isApproved && (
                    <div
                      className="w-num"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 13.5,
                        fontWeight: 800,
                        color: 'var(--w-green-ink)',
                        marginTop: 4,
                      }}
                    >
                      <ShieldCheck size={15} strokeWidth={2.5} />
                      <span>Approved</span>
                    </div>
                  )}

                  {isSubmitted && (
                    <div
                      className="w-num"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 13.5,
                        fontWeight: 800,
                        color: '#ffffff',
                        marginTop: 4,
                      }}
                    >
                      <Check size={14} strokeWidth={3} />
                      <span>
                        {r.status === 'done-prior'
                          ? 'Submitted earlier · review'
                          : `${r.prog.total}/${r.prog.total} submitted · review`}
                      </span>
                    </div>
                  )}
                </div>

                {r.completion ? (
                  <button
                    type="button"
                    className={`w-btn w-btn-sm ${isSolid ? '' : 'w-btn-blue'}`}
                    style={
                      isSolid
                        ? {
                            background: '#ffffff',
                            color: '#111317',
                            border: '0',
                            flexShrink: 0,
                          }
                        : undefined
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      openViewer(r, e);
                    }}
                    aria-label={`${isSubmitted ? 'Review' : 'View'} ${r.sop.title}`}
                  >
                    <Eye size={15} />
                    <span>{isSubmitted ? 'Review' : 'View'}</span>
                  </button>
                ) : (
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 800,
                      color: isSolid ? 'rgba(255, 255, 255, 0.85)' : 'var(--w-muted)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Not started
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {viewing && (
        <CompletionViewer
          viewing={viewing}
          restaurantId={restaurantId}
          managerId={managerId}
          origin={viewOrigin}
          closing={viewClosing}
          onClose={closeViewer}
          onReviewed={(action) => {
            closeViewer();
            if (action === 'rejected') setTaskFilter('pending');
            if (onReviewed) onReviewed();
          }}
          onOpenPhoto={(photoUrl) => setActivePhoto(photoUrl)}
        />
      )}

      {activePhoto && (
        <PhotoLightboxModal url={activePhoto} onClose={() => setActivePhoto(null)} />
      )}
    </div>
  );
}

const REJECT_PRESETS = [
  'Unclear photo',
  'Needs more cleaning',
  'Wrong area',
  'Recount needed',
];

export function CompletionViewer({
  viewing,
  restaurantId,
  managerId,
  origin,
  closing,
  onClose,
  onReviewed,
  onOpenPhoto,
}) {
  const { sop, worker, department, completion, review } = viewing;
  const stepCs = completion.step_completions || {};
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const canReview = Boolean(completion.completed_at) && review?.status !== 'approved';
  const isApproved = review?.status === 'approved';
  const isRejected = review?.status === 'rejected';
  const isAwaitingReview = Boolean(completion.completed_at) && !isApproved && !isRejected;
  const heroBg = isApproved
    ? '#16a34a'
    : isRejected
    ? '#dc2626'
    : isAwaitingReview
    ? '#f1522a'
    : '#111317';
  const heroStatus = isApproved
    ? 'Approved'
    : isRejected
    ? 'Redo requested'
    : isAwaitingReview
    ? 'Awaiting review'
    : 'In progress';
  const submittedTime = completion.completed_at
    ? new Date(completion.completed_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : '';

  const handleApprove = async () => {
    setBusy(true);
    setErrorMsg('');
    const { error } = await approveCompletion({ completion, managerId });
    setBusy(false);
    if (error) {
      setErrorMsg(error.message || 'Could not approve task.');
      return;
    }
    if (onReviewed) onReviewed('approved');
  };

  const handleReject = async () => {
    const clean = reason.trim();
    if (!clean) {
      setErrorMsg('Please pick a quick reason or write what needs fixing.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    const { error } = await rejectCompletion({
      completion,
      sop,
      managerId,
      restaurantId,
      reason: clean,
    });
    setBusy(false);
    if (error) {
      setErrorMsg(error.message || 'Could not send back for redo.');
      return;
    }
    if (onReviewed) onReviewed('rejected');
  };

  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const sheetStyle = {
    '--pop-dx': `${origin ? Math.round(origin.x - vw / 2) : 0}px`,
    '--pop-dy': `${origin ? Math.round(origin.y - vh / 2) : 40}px`,
    background: '#ffffff',
  };

  return (
    <div
      className={`w-modal-backdrop ${closing ? 'closing' : ''}`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={sop.title}
    >
      <div
        className={`w-modal-sheet review-modal-sheet ${closing ? 'closing' : ''}`}
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="review-hero-head" style={{ background: heroBg }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="review-hero-kicker">
              <span>{heroStatus}</span>
              {submittedTime ? <span className="w-num">· {submittedTime}</span> : null}
            </div>
            <h2 className="review-hero-title">{sop.title}</h2>
            <div className="review-hero-sub">
              {department} ·{' '}
              {viewing.handedOverFrom
                ? `Handed to ${worker.full_name} (from ${viewing.handedOverFrom})`
                : worker.full_name}
            </div>
          </div>
          <button
            type="button"
            className="review-hero-close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        <div className="review-modal-body">
          {review?.status === 'rejected' && !completion?.completed_at && (
            <div className="review-redo-banner">
              <XCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                <div style={{ fontWeight: 900 }}>Sent back to redo</div>
                <div style={{ marginTop: 2, opacity: 0.94 }}>
                  Reason: {review.reason || 'Please check the instructions and redo this task.'}
                </div>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {sop.steps.map((step, i) => {
              const s = stepCs[step.id];
              const stepType = getStepType(step);
              const cashTotal = stepType === 'cash' ? calcCashTotal(s?.cash_counts) : 0;
              const invDiff = stepType === 'inventory' ? calcInventoryDiff(s?.opening_count, s?.closing_count) : null;
              const tempEval = stepType === 'temperature' ? evaluateTemperature(s?.temp_c, step.minTemp, step.maxTemp) : null;
              const expEval = stepType === 'expiry' ? evaluateExpiry(s?.expiry_date) : null;

              return (
                <div
                  key={step.id}
                  style={{
                    display: 'flex',
                    gap: 12,
                    alignItems: 'flex-start',
                    padding: 13,
                    borderRadius: 18,
                    background: '#f3f4f6',
                    border: s?.done ? '1.5px solid rgba(22, 163, 74, 0.45)' : '1.5px solid rgba(17, 19, 23, 0.06)',
                  }}
                >
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 9,
                    background: s?.done ? '#16a34a' : 'rgba(20, 20, 20, 0.14)',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {s?.done && <Check size={16} strokeWidth={3} />}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--w-ink)' }}>
                    <span className="w-num" style={{ color: 'var(--w-muted)', marginRight: 5 }}>
                      {i + 1}.
                    </span>
                    {step.text}
                  </div>

                  {/* Cash Denomination Breakdown */}
                  {stepType === 'cash' && s?.cash_counts && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: '9px 11px',
                        borderRadius: 12,
                        background: '#ffffff',
                        border: '1px solid rgba(20, 20, 20, 0.14)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 800, color: 'var(--w-muted)' }}>
                          <Banknote size={14} /> Drawer cash total
                        </span>
                        <span className="w-num" style={{ fontSize: 16, fontWeight: 900, color: '#065f46' }}>
                          {formatCashAmount(cashTotal)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {CASH_DENOMINATIONS.filter((d) => Number(s.cash_counts[d] || s.cash_counts[String(d)] || 0) > 0).length > 0 ? (
                          CASH_DENOMINATIONS.filter((d) => Number(s.cash_counts[d] || s.cash_counts[String(d)] || 0) > 0).map(
                            (d) => (
                              <span
                                key={d}
                                className="w-num"
                                style={{
                                  fontSize: 12,
                                  fontWeight: 800,
                                  padding: '3px 8px',
                                  borderRadius: 8,
                                  background: '#f1f5f9',
                                  color: 'var(--w-ink)',
                                }}
                              >
                                ₹{d} × {s.cash_counts[d] || s.cash_counts[String(d)]}
                              </span>
                            )
                          )
                        ) : (
                          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--w-muted)' }}>
                            No bills or coins logged (₹0 drawer)
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Inventory Diff Breakdown */}
                  {stepType === 'inventory' && (s?.opening_count !== undefined || s?.closing_count !== undefined) && (
                    <div
                      className="w-num"
                      style={{
                        marginTop: 8,
                        padding: '8px 11px',
                        borderRadius: 12,
                        background: '#ffffff',
                        border: '1px solid #e2e8f0',
                        fontSize: 13.5,
                        fontWeight: 800,
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 10,
                        alignItems: 'center',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--w-muted)' }}>
                        <Package size={14} />
                        Open: {s.opening_count ?? '—'} → Close: {s.closing_count ?? '—'} {step.unit || ''}
                      </span>
                      {invDiff !== null && (
                        <span style={{ color: invDiff < 0 ? '#dc2626' : '#065f46' }}>
                          Used: {invDiff} {step.unit || ''}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Temperature Log Breakdown */}
                  {stepType === 'temperature' && s?.temp_c !== undefined && s?.temp_c !== '' && (
                    <div
                      className="w-num"
                      style={{
                        marginTop: 8,
                        padding: '8px 11px',
                        borderRadius: 12,
                        background: '#ffffff',
                        border: `1.5px solid ${tempEval?.ok === false ? '#dc2626' : '#e2e8f0'}`,
                        fontSize: 13.5,
                        fontWeight: 900,
                        color: tempEval?.ok === false ? '#dc2626' : '#065f46',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <Thermometer size={14} />
                      <span>
                        {s.temp_c}°C {tempEval?.label ? `· ${tempEval.label}` : ''}
                      </span>
                    </div>
                  )}

                  {/* Expiry Date Log Breakdown */}
                  {stepType === 'expiry' && s?.expiry_date && (
                    <div
                      className="w-num"
                      style={{
                        marginTop: 8,
                        padding: '8px 11px',
                        borderRadius: 12,
                        background: '#ffffff',
                        border: `1.5px solid ${expEval?.status === 'expired' ? '#dc2626' : 'rgba(20, 20, 20, 0.14)'}`,
                        fontSize: 13.5,
                        fontWeight: 800,
                        color: expEval?.status === 'expired' ? '#dc2626' : expEval?.status === 'soon' ? '#dc2626' : '#065f46',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <Calendar size={14} />
                      <span>
                        {s.expiry_date}
                        {expEval?.label ? ` · ${expEval.label}` : ''}
                        {s.expiry_note ? ` (${s.expiry_note})` : ''}
                      </span>
                    </div>
                  )}

                  {/* Yes / No */}
                  {stepType === 'yes_no' && s?.answer && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: '8px 11px',
                        borderRadius: 12,
                        background: '#ffffff',
                        border: `1.5px solid ${s.answer === 'no' ? '#dc2626' : 'rgba(20, 20, 20, 0.14)'}`,
                        fontSize: 13.5,
                        fontWeight: 800,
                        color: s.answer === 'no' ? '#dc2626' : '#065f46',
                      }}
                    >
                      <div>{s.answer === 'yes' ? 'Yes' : 'No'}</div>
                      {s.note && (
                        <div style={{ marginTop: 3, fontSize: 12.5, fontWeight: 600, color: 'var(--w-muted)' }}>
                          {s.note}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Text Response */}
                  {stepType === 'text' && s?.text_value && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: '8px 11px',
                        borderRadius: 12,
                        background: '#ffffff',
                        border: '1px solid #e2e8f0',
                        fontSize: 13.5,
                        fontWeight: 600,
                        color: 'var(--w-ink)',
                        display: 'flex',
                        gap: 6,
                        alignItems: 'flex-start',
                      }}
                    >
                      <MessageSquare size={14} style={{ flexShrink: 0, marginTop: 2, color: 'var(--w-muted)' }} />
                      <span style={{ whiteSpace: 'pre-wrap' }}>{s.text_value}</span>
                    </div>
                  )}

                  {/* Number Input */}
                  {stepType === 'number' && s?.number_value !== undefined && s?.number_value !== '' && (() => {
                    const num = Number(s.number_value);
                    const outOfRange =
                      (step.minVal !== undefined && num < Number(step.minVal)) ||
                      (step.maxVal !== undefined && num > Number(step.maxVal));
                    return (
                      <div
                        className="w-num"
                        style={{
                          marginTop: 8,
                          padding: '8px 11px',
                          borderRadius: 12,
                          background: '#ffffff',
                          border: `1.5px solid ${outOfRange ? '#dc2626' : '#e2e8f0'}`,
                          fontSize: 13.5,
                          fontWeight: 900,
                          color: outOfRange ? '#dc2626' : '#065f46',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <Hash size={14} />
                        <span>
                          {s.number_value}{step.unit ? ` ${step.unit}` : ''}
                          {outOfRange ? ' · Out of range' : ''}
                        </span>
                      </div>
                    );
                  })()}

                  {/* Multiple Choice */}
                  {stepType === 'multi_choice' && (s?.choices?.length > 0 || s?.choice) && (
                    <div
                      style={{
                        marginTop: 8,
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 6,
                        alignItems: 'center',
                      }}
                    >
                      <ListChecks size={14} style={{ color: 'var(--w-muted)' }} />
                      {(Array.isArray(s.choices) && s.choices.length > 0 ? s.choices : [s.choice]).map((opt) => (
                        <span
                          key={opt}
                          style={{
                            fontSize: 12.5,
                            fontWeight: 800,
                            padding: '4px 9px',
                            borderRadius: 8,
                            background: 'rgba(20, 20, 20, 0.08)',
                            color: '#141414',
                          }}
                        >
                          {opt}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Video Evidence */}
                  {stepType === 'video' && s?.video_url && (
                    <div style={{ marginTop: 8 }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 800, color: 'var(--w-muted)', marginBottom: 4 }}>
                        <Video size={13} /> Video proof
                      </div>
                      <video
                        src={s.video_url}
                        controls
                        playsInline
                        style={{ width: '100%', maxWidth: 260, maxHeight: 180, borderRadius: 12, background: '#000', display: 'block' }}
                      />
                    </div>
                  )}

                  {/* File / Document Evidence */}
                  {stepType === 'file' && s?.file_url && (
                    <div style={{ marginTop: 8 }}>
                      <a
                        href={s.file_url}
                        target="_blank"
                        rel="noreferrer"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '7px 11px',
                          borderRadius: 10,
                          background: '#ffffff',
                          border: '1px solid #e2e8f0',
                          fontSize: 13,
                          fontWeight: 800,
                          color: '#141414',
                          textDecoration: 'none',
                        }}
                      >
                        <FileText size={15} />
                        <span>{s.file_name || 'Open document'}</span>
                      </a>
                    </div>
                  )}

                  {/* Signature / Acknowledgement */}
                  {stepType === 'signature' && (s?.signature_data || s?.signed_name) && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: '8px 11px',
                        borderRadius: 12,
                        background: '#ffffff',
                        border: '1px solid #e2e8f0',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 800, color: 'var(--w-muted)' }}>
                        <PenTool size={13} /> Signed acknowledgement
                      </span>
                      {s.signature_data && (
                        <img
                          src={s.signature_data}
                          alt="Signature"
                          style={{
                            maxWidth: 220,
                            height: 70,
                            objectFit: 'contain',
                            borderRadius: 8,
                            border: '1px solid #f1f5f9',
                            background: '#fff',
                          }}
                        />
                      )}
                      {s.signed_name && (
                        <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--w-ink)' }}>
                          {s.signed_name}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Timer Task */}
                  {stepType === 'timer' && (s?.elapsed_sec || s?.timer_done) && (
                    <div
                      className="w-num"
                      style={{
                        marginTop: 8,
                        padding: '7px 11px',
                        borderRadius: 10,
                        background: '#ffffff',
                        border: '1px solid rgba(20, 20, 20, 0.14)',
                        fontSize: 13,
                        fontWeight: 800,
                        color: '#065f46',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <Clock size={14} />
                      <span>
                        Timer completed ({Math.round(Number(s.elapsed_sec || step.durationSec || 0))}s)
                      </span>
                    </div>
                  )}

                  {/* Approval Step */}
                  {stepType === 'approval' && (s?.approval_requested || s?.approval_status || s?.done) && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: '7px 11px',
                        borderRadius: 10,
                        background: '#ffffff',
                        border: '1px solid #e2e8f0',
                        fontSize: 13,
                        fontWeight: 800,
                        color: s.approval_status === 'approved' ? '#065f46' : '#141414',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <ShieldCheck size={14} />
                      <span>
                        {s.approval_status === 'approved' ? 'Manager approved' : 'Approval requested'}
                      </span>
                    </div>
                  )}

                  {/* Date & Time Input */}
                  {stepType === 'datetime' && s?.datetime_value && (
                    <div
                      className="w-num"
                      style={{
                        marginTop: 8,
                        padding: '7px 11px',
                        borderRadius: 10,
                        background: '#ffffff',
                        border: '1px solid #e2e8f0',
                        fontSize: 13,
                        fontWeight: 800,
                        color: 'var(--w-ink)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <Clock size={14} style={{ color: 'var(--w-muted)' }} />
                      <span>
                        {new Date(s.datetime_value).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  )}

                  {/* Rating / Score */}
                  {stepType === 'rating' && Number(s?.rating_value) > 0 && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: '8px 11px',
                        borderRadius: 12,
                        background: '#ffffff',
                        border: '1px solid #e2e8f0',
                        fontSize: 13.5,
                        fontWeight: 900,
                        color: '#141414',
                      }}
                    >
                      <span className="w-num" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Star size={14} />
                        {s.rating_value} / {Number(step.ratingScale) === 10 ? 10 : 5}
                      </span>
                      {s.note && (
                        <div style={{ marginTop: 3, fontSize: 12.5, fontWeight: 600, color: 'var(--w-muted)' }}>
                          {s.note}
                        </div>
                      )}
                    </div>
                  )}

                  {Array.isArray(s?.history) && s.history.length > 0 && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: '8px 11px',
                        borderRadius: 12,
                        background: '#ffffff',
                        border: '1px solid rgba(20, 20, 20, 0.14)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 800, color: '#141414' }}>
                        Repeat checks ({s.history.length})
                      </div>
                      {s.history.map((h, hIdx) => (
                        <div
                          key={`${h.ts}-${hIdx}`}
                          className="w-num"
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: 8,
                            fontSize: 12.5,
                            fontWeight: 700,
                            color: 'var(--w-ink)',
                          }}
                        >
                          <span>{h.summary || 'Checked'}</span>
                          <span style={{ color: 'var(--w-muted)' }}>
                            {new Date(h.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {s?.ts && (
                    <div className="w-num" style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--w-muted)', marginTop: 4 }}>
                      Completed {new Date(s.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                    </div>
                  )}
                  {(() => {
                    const stepPhotos = getStepPhotos(s);
                    if (stepPhotos.length === 0) return null;
                    return (
                      <div className="m-review-photo-grid" style={{ marginTop: 8 }}>
                        {stepPhotos.map((photo, pIdx) => (
                          <img
                            key={`${photo.url}-${pIdx}`}
                            src={photo.url}
                            alt={`Proof ${pIdx + 1}`}
                            style={{
                              width: stepPhotos.length === 1 ? 140 : 108,
                              height: stepPhotos.length === 1 ? 110 : 88,
                              objectFit: 'cover',
                              borderRadius: 12,
                              cursor: 'zoom-in',
                              display: 'block',
                            }}
                            onClick={() => onOpenPhoto(photo.url)}
                          />
                        ))}
                      </div>
                    );
                  })()}
                </div>
              </div>
            );
          })}
        </div>

          {/* Easy Manager Approve / Reject Actions */}
          {canReview && (
            <div className="review-action-bar">
              {showRejectBox ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: 14, fontWeight: 900, color: '#dc2626' }}>
                    Tell {worker.full_name} what to redo:
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                    {REJECT_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className={`m-chip-btn ${reason === preset ? 'active' : ''}`}
                        style={{
                          border: 'none',
                          borderRadius: 999,
                          background: reason === preset ? '#dc2626' : '#f3f4f6',
                          color: reason === preset ? '#ffffff' : '#111317',
                          fontSize: 12.5,
                          fontWeight: 800,
                          padding: '8px 13px',
                        }}
                        onClick={() => setReason(preset)}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <input
                    className="w-input"
                    style={{ background: '#f3f4f6', borderColor: 'transparent', borderRadius: 14 }}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Write a short reason..."
                  />
                  {errorMsg && (
                    <div style={{ color: '#dc2626', fontSize: 13, fontWeight: 700 }}>{errorMsg}</div>
                  )}
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="review-pill-btn is-neutral"
                      style={{ flex: 1 }}
                      disabled={busy}
                      onClick={() => {
                        setShowRejectBox(false);
                        setErrorMsg('');
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="review-pill-btn is-reject"
                      style={{ flex: 2 }}
                      disabled={busy}
                      onClick={handleReject}
                    >
                      <XCircle size={16} />
                      <span>{busy ? 'Sending...' : 'Send back to redo'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {errorMsg && (
                    <div style={{ color: '#dc2626', fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                      {errorMsg}
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 10 }}>
                    <button
                      type="button"
                      className="review-pill-btn is-reject"
                      style={{ flex: 1 }}
                      disabled={busy}
                      onClick={() => setShowRejectBox(true)}
                    >
                      <XCircle size={17} />
                      <span>Reject</span>
                    </button>
                    <button
                      type="button"
                      className="review-pill-btn is-approve"
                      style={{ flex: 1.4 }}
                      disabled={busy}
                      onClick={handleApprove}
                    >
                      <ShieldCheck size={17} />
                      <span>{busy ? 'Approving...' : 'Approve'}</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PhotoLightboxModal({ url, onClose }) {
  const [zoom, setZoom] = useState(1);
  const zoomIn = () => setZoom((prev) => Math.min(prev + 0.35, 3.5));
  const zoomOut = () => setZoom((prev) => Math.max(prev - 0.35, 0.7));
  const resetZoom = () => setZoom(1);

  const handleDownload = async () => {
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `sop-photo-proof-${Date.now()}.jpg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    } catch {
      const a = document.createElement('a');
      a.href = url;
      a.download = `sop-photo-proof-${Date.now()}.jpg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  return (
    <div
      className="modal-backdrop"
      style={{ zIndex: 10000, background: 'rgba(0,0,0,0.9)' }}
      onClick={onClose}
    >
      <div
        style={{
          position: 'relative',
          maxWidth: '92vw',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            background: 'rgba(255,255,255,0.14)',
            padding: '8px 14px',
            borderRadius: 999,
            marginBottom: 14,
            backdropFilter: 'blur(8px)',
            color: '#fff',
          }}
        >
          <button
            type="button"
            onClick={zoomOut}
            style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', padding: 4 }}
            title="Zoom out"
          >
            <ZoomOut size={18} />
          </button>
          <span className="w-num" style={{ fontSize: 13, minWidth: 44, textAlign: 'center', fontWeight: 700 }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={zoomIn}
            style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', padding: 4 }}
            title="Zoom in"
          >
            <ZoomIn size={18} />
          </button>
          <button
            type="button"
            onClick={resetZoom}
            style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', padding: 4 }}
            title="Reset zoom"
          >
            <RotateCcw size={16} />
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="w-btn w-btn-sm w-btn-green"
            style={{ minHeight: 34, padding: '6px 12px' }}
          >
            <Download size={14} /> Download
          </button>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', padding: 4 }}
            aria-label="Close photo"
          >
            <X size={20} />
          </button>
        </div>

        <div style={{ overflow: 'auto', maxWidth: '100%', maxHeight: '75vh', borderRadius: 14 }}>
          <img
            src={url}
            alt="Photo proof"
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: 'center center',
              transition: 'transform 0.15s ease',
              maxWidth: '100%',
              maxHeight: '75vh',
              objectFit: 'contain',
              borderRadius: 10,
              cursor: zoom > 1 ? 'grab' : 'zoom-in',
            }}
            onClick={() => setZoom((prev) => (prev === 1 ? 1.8 : 1))}
          />
        </div>
      </div>
    </div>
  );
}