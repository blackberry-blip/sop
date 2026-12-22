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
} from 'lucide-react';
import { todayKey, dayKeyFor, computeProgress } from '../lib/api.js';
import { formatDueTime, getSopDueTime, isTaskOverdue } from '../lib/dueTime.js';
import { getSopDepartment } from '../lib/departments.js';
import { getTimeGreeting } from '../lib/workerStats.js';

function getOriginFromEvent(e) {
  const rect = e?.currentTarget?.getBoundingClientRect?.();
  if (!rect) return null;
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export default function TodayProgress({
  sops,
  workers,
  completions,
  queries = [],
  notices = [],
  managerName,
  onOpenInbox,
}) {
  const [taskFilter, setTaskFilter] = useState('pending'); // 'pending' | 'completed'
  const [viewing, setViewing] = useState(null);
  const [viewOrigin, setViewOrigin] = useState(null);
  const [viewClosing, setViewClosing] = useState(false);
  const [activePhoto, setActivePhoto] = useState(null);
  const closeTimerRef = useRef(null);
  const today = todayKey();

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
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

  // Build per-row status list (sop x assigned worker)
  const rows = useMemo(() => {
    const out = [];
    sops.forEach((sop) => {
      const department = getSopDepartment(sop);
      (sop.assigned_to || []).forEach((workerId) => {
        const worker = workers.find((w) => w.id === workerId);
        if (!worker) return;
        const dKey = dayKeyFor(sop.type);
        const completion = completions.find(
          (c) => c.sop_id === sop.id && c.worker_id === workerId && c.day_key === dKey
        );

        if (sop.type === 'onetime' && completion?.completed_at) {
          out.push({
            id: `${sop.id}-${workerId}`,
            sop,
            worker,
            department,
            status: 'done-prior',
            completion,
            prog: { done: sop.steps.length, total: sop.steps.length, pct: 100 },
            dueTime: getSopDueTime(sop),
            overdue: false,
          });
          return;
        }

        const prog = computeProgress(sop, completion);
        const dueTime = getSopDueTime(sop);
        const overdue = isTaskOverdue(sop, completion);
        let status;
        if (completion?.completed_at) status = 'done';
        else if (prog.done > 0) status = 'in-progress';
        else status = 'not-started';

        out.push({
          id: `${sop.id}-${workerId}`,
          sop,
          worker,
          department,
          status,
          completion,
          prog,
          dueTime,
          overdue,
        });
      });
    });
    return out;
  }, [sops, workers, completions, today]);

  const completedRows = rows.filter((r) => r.status === 'done' || r.status === 'done-prior');
  const pendingRows = rows.filter((r) => r.status !== 'done' && r.status !== 'done-prior');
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

  const attentionCount = overdueRows.length + manualIssues.length;
  const totalAssigned = rows.length;
  const taskDonePct = totalAssigned > 0 ? Math.round((completedRows.length / totalAssigned) * 100) : 0;

  // Compact department rows (shows exact done/total ratio)
  const deptBreakdown = useMemo(() => {
    const map = new Map();
    rows.forEach((r) => {
      if (!map.has(r.department)) {
        map.set(r.department, { name: r.department, done: 0, total: 0 });
      }
      const entry = map.get(r.department);
      entry.total += 1;
      if (r.status === 'done' || r.status === 'done-prior') entry.done += 1;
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

  const shownRows = taskFilter === 'pending' ? pendingRows : completedRows;

  return (
    <div>
      {/* Solid filled greeting box on Today tab */}
      <section className="w-greeting-box">
        <h1 className="w-greeting-title">
          {greeting}, {firstName}
        </h1>
        <p className="w-greeting-sub">{formattedDate}</p>
      </section>

      {/* At-a-glance Today's Report Box */}
      <section className="w-card m-report-card" aria-label="Today's report">
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 14,
          }}
        >
          <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--w-ink)' }}>
            Today’s report
          </div>
          <div className="w-num" style={{ fontSize: 14.5, fontWeight: 900, color: 'var(--w-green-ink)' }}>
            {taskDonePct}% done
          </div>
        </div>

        {/* 3 Super-Clear Big Numbers: Done · Left · Delayed/Issues */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
          <div
            style={{
              background: 'rgba(209, 250, 229, 0.78)',
              borderRadius: 16,
              padding: '14px 12px',
              textAlign: 'center',
            }}
          >
            <div className="w-num" style={{ fontSize: 28, fontWeight: 900, color: '#0b5d40', lineHeight: 1.05 }}>
              {completedRows.length}
            </div>
            <div style={{ fontSize: 12.5, fontWeight: 800, color: '#0b5d40', marginTop: 4 }}>
              Done
            </div>
          </div>

          <div
            style={{
              background: 'rgba(255, 255, 255, 0.7)',
              borderRadius: 16,
              padding: '14px 12px',
              textAlign: 'center',
            }}
          >
            <div className="w-num" style={{ fontSize: 28, fontWeight: 900, color: 'var(--w-ink)', lineHeight: 1.05 }}>
              {pendingRows.length}
            </div>
            <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--w-muted)', marginTop: 4 }}>
              Not done
            </div>
          </div>

          <div
            style={{
              background: attentionCount > 0 ? 'rgba(254, 226, 226, 0.9)' : 'rgba(255, 255, 255, 0.52)',
              borderRadius: 16,
              padding: '14px 12px',
              textAlign: 'center',
            }}
          >
            <div
              className="w-num"
              style={{
                fontSize: 28,
                fontWeight: 900,
                color: attentionCount > 0 ? '#b91c1c' : 'var(--w-muted)',
                lineHeight: 1.05,
              }}
            >
              {attentionCount}
            </div>
            <div
              style={{
                fontSize: 12.5,
                fontWeight: 800,
                color: attentionCount > 0 ? '#b91c1c' : 'var(--w-muted)',
                marginTop: 4,
              }}
            >
              Delayed / Issues
            </div>
          </div>
        </div>

        {/* Single Clear Progress Bar */}
        <div
          style={{
            marginTop: 14,
            height: 12,
            borderRadius: 999,
            background: 'rgba(255, 255, 255, 0.65)',
            overflow: 'hidden',
          }}
          aria-label={`${completedRows.length} of ${totalAssigned} tasks completed`}
        >
          <div
            style={{
              height: '100%',
              width: `${taskDonePct}%`,
              borderRadius: 999,
              background: '#0f8a5f',
              transition: 'width 0.35s cubic-bezier(0.22,1,0.36,1)',
            }}
          />
        </div>
        <div className="w-num m-meta-line" style={{ marginTop: 6 }}>
          {completedRows.length} of {totalAssigned} tasks finished today
        </div>

        {/* Delayed Tasks, Issues & Notices inside the report box */}
        {(overdueRows.length > 0 || manualIssues.length > 0) && (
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
                    onClick={onOpenInbox}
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
                    background: 'rgba(254, 242, 242, 0.9)',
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

              {manualIssues.map((q) => {
                const w = workers.find((x) => x.id === q.worker_id);
                return (
                  <div
                    key={`iss-${q.id}`}
                    style={{
                      background: 'rgba(255, 247, 237, 0.92)',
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
              background: 'rgba(255, 255, 255, 0.56)',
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
              <Megaphone size={14} color="#b8540b" />
              <span>
                {notices.length} active {notices.length === 1 ? 'notice' : 'notices'}
              </span>
            </span>
            {onOpenInbox && (
              <button
                type="button"
                onClick={onOpenInbox}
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
                        background: dept.done === dept.total ? '#0f8a5f' : 'var(--w-tab-accent)',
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
      </section>

      {/* Pending / Completed Filter Buttons (same as Worker app) */}
      <div className="w-filter-row" role="tablist" aria-label="Task filter">
        <button
          type="button"
          role="tab"
          aria-selected={taskFilter === 'pending'}
          className={`w-filter-btn w-num ${taskFilter === 'pending' ? 'active' : ''}`}
          onClick={() => setTaskFilter('pending')}
        >
          Pending ({pendingRows.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={taskFilter === 'completed'}
          className={`w-filter-btn w-num ${taskFilter === 'completed' ? 'active' : ''}`}
          onClick={() => setTaskFilter('completed')}
        >
          Completed ({completedRows.length})
        </button>
      </div>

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
            {taskFilter === 'pending' ? 'Everything done today' : 'No completed tasks yet'}
          </div>
          <div style={{ fontSize: 15, color: 'var(--w-muted)', fontWeight: 600 }}>
            {taskFilter === 'pending'
              ? 'All assigned checklists are finished.'
              : 'Completed checklists will show up here.'}
          </div>
        </div>
      ) : (
        <div className="w-task-list">
          {shownRows.map((r) => {
            const isDone = r.status === 'done' || r.status === 'done-prior';
            return (
              <div
                key={r.id}
                className={`w-task-card ${isDone ? 'is-done' : ''} ${r.overdue ? 'is-overdue' : ''}`}
                role={r.completion ? 'button' : undefined}
                tabIndex={r.completion ? 0 : undefined}
                style={{ cursor: r.completion ? 'pointer' : 'default' }}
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
                      color: isDone ? 'var(--w-muted)' : 'var(--w-ink)',
                    }}
                  >
                    {r.sop.title}
                  </div>
                  <div className="m-meta-line w-num">
                    {r.department} · {r.worker.full_name} · {r.sop.type === 'onetime' ? 'One-time' : 'Daily'}
                  </div>

                  {r.dueTime && !isDone && (
                    <div
                      className="w-num"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        marginTop: 5,
                        fontSize: 13.5,
                        fontWeight: 800,
                        color: r.overdue ? 'var(--w-red)' : 'var(--w-tab-accent)',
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
                      <div className="w-num" style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--w-muted)', marginBottom: 4 }}>
                        {r.prog.done}/{r.prog.total} steps
                      </div>
                      <div className="w-progress">
                        <div className="w-progress-fill" style={{ width: `${r.prog.pct}%` }} />
                      </div>
                    </div>
                  )}

                  {isDone && (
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
                      <Check size={14} strokeWidth={3} />
                      <span>
                        {r.status === 'done-prior'
                          ? 'Completed earlier'
                          : `${r.prog.total}/${r.prog.total} completed today`}
                      </span>
                    </div>
                  )}
                </div>

                {r.completion ? (
                  <button
                    type="button"
                    className="w-btn w-btn-sm w-btn-subtle"
                    onClick={(e) => {
                      e.stopPropagation();
                      openViewer(r, e);
                    }}
                    aria-label={`View ${r.sop.title} progress`}
                  >
                    <Eye size={15} />
                    <span>View</span>
                  </button>
                ) : (
                  <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--w-muted)', whiteSpace: 'nowrap' }}>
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
          origin={viewOrigin}
          closing={viewClosing}
          onClose={closeViewer}
          onOpenPhoto={(photoUrl) => setActivePhoto(photoUrl)}
        />
      )}

      {activePhoto && (
        <PhotoLightboxModal url={activePhoto} onClose={() => setActivePhoto(null)} />
      )}
    </div>
  );
}

function CompletionViewer({ viewing, origin, closing, onClose, onOpenPhoto }) {
  const { sop, worker, department, completion } = viewing;
  const stepCs = completion.step_completions || {};

  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const sheetStyle = {
    '--pop-dx': `${origin ? Math.round(origin.x - vw / 2) : 0}px`,
    '--pop-dy': `${origin ? Math.round(origin.y - vh / 2) : 40}px`,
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
        className={`w-modal-sheet ${closing ? 'closing' : ''}`}
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-modal-head">
          <div>
            <div className="w-modal-sub">
              {department} · {worker.full_name}
            </div>
            <h2 className="w-modal-title">{sop.title}</h2>
          </div>
          <button type="button" className="w-icon-btn" onClick={onClose} aria-label="Close">
            <X size={22} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {sop.steps.map((step, i) => {
            const s = stepCs[step.id];
            return (
              <div
                key={step.id}
                style={{
                  display: 'flex',
                  gap: 12,
                  alignItems: 'flex-start',
                  padding: 12,
                  borderRadius: 16,
                  background: s?.done ? '#ecfdf5' : '#f8fafc',
                }}
              >
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 9,
                    background: s?.done ? '#0f8a5f' : '#e2e8f0',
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
                  {s?.ts && (
                    <div className="w-num" style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--w-muted)', marginTop: 3 }}>
                      Completed {new Date(s.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                    </div>
                  )}
                  {s?.photo_url && (
                    <div style={{ marginTop: 8 }}>
                      <img
                        src={s.photo_url}
                        alt="Proof"
                        style={{
                          width: 140,
                          height: 110,
                          objectFit: 'cover',
                          borderRadius: 12,
                          cursor: 'zoom-in',
                          display: 'block',
                        }}
                        onClick={() => onOpenPhoto(s.photo_url)}
                      />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function PhotoLightboxModal({ url, onClose }) {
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