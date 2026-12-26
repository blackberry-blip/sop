import { useState, useEffect, useMemo } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  AlertTriangle,
  UtensilsCrossed,
  Package,
  CalendarDays,
  HelpCircle,
  MessageSquare,
  Bell,
  ChevronDown,
} from 'lucide-react';
import {
  replyToQuery,
  isQueryExpired,
  isOverdueTaskQuery,
  extractOverdueTaskTitle,
  getQueryAlertSummary,
} from '../lib/queries.js';

const CATEGORY_META = {
  issue: { label: 'Issue', icon: AlertTriangle, bg: '#dc2626' },
  supply: { label: 'Supply', icon: Package, bg: '#f1522a' },
  shift: { label: 'Shift', icon: CalendarDays, bg: '#7c3aed' },
  question: { label: 'Question', icon: HelpCircle, bg: '#4a66d6' },
};

const formatTimeShort = (iso) => {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

function cleanMessage(msg) {
  return String(msg || '')
    .trim()
    .replace(/^Overdue task:\s*/i, '')
    .replace(/^Lunch break overdue:\s*/i, '');
}

function extractDayKeyFromQuery(q) {
  const m = String(q?.message || '').match(/\((\d{4}-\d{2}-\d{2})\)/);
  if (m) return m[1];
  if (q?.created_at) {
    const dt = new Date(q.created_at);
    if (!Number.isNaN(dt.getTime())) {
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate()
      ).padStart(2, '0')}`;
    }
  }
  return '';
}

function extractDueLabelFromQuery(msg) {
  const m = String(msg || '').match(/(?:was due by|Due)\s+([0-9: ]+(?:AM|PM))/i);
  return m ? m[1].trim() : '';
}

export default function ManagerInbox({
  queries,
  workers,
  sops = [],
  completions = [],
  managerId,
  onChange,
}) {
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [expandedIds, setExpandedIds] = useState({});

  const toggleExpanded = (id) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const sopByTitle = useMemo(() => {
    const map = new Map();
    sops.forEach((s) => {
      if (s?.title) map.set(String(s.title).trim().toLowerCase(), s);
    });
    return map;
  }, [sops]);

  const activeQueries = queries.filter((q) => !isQueryExpired(q, nowMs));

  const findOverdueCompletion = (q) => {
    const title = extractOverdueTaskTitle(q.message);
    if (!title) return null;
    const sop = sopByTitle.get(title.toLowerCase());
    if (!sop) return null;
    const dayKey = extractDayKeyFromQuery(q);
    const exact = completions.find(
      (c) =>
        c.sop_id === sop.id &&
        c.worker_id === q.worker_id &&
        (sop.type === 'onetime' || !dayKey || c.day_key === dayKey) &&
        c.completed_at
    );
    if (exact) return exact;
    return (
      completions.find(
        (c) =>
          c.sop_id === sop.id &&
          (sop.type === 'onetime' || !dayKey || c.day_key === dayKey) &&
          c.completed_at
      ) || null
    );
  };

  const sendQuickRemind = async (q, reminderText) => {
    setBusyId(q.id);
    setError('');
    const { error: updateErr } = await replyToQuery({
      queryId: q.id,
      reply: reminderText,
      managerId,
    });
    setBusyId(null);
    if (updateErr) {
      setError(updateErr.message || 'Could not send reminder.');
      return;
    }
    onChange();
  };

  return (
    <div>
      {error && (
        <div
          className="w-card"
          style={{
            padding: '10px 12px',
            marginBottom: 10,
            background: '#dc2626',
            borderColor: '#dc2626',
            color: '#ffffff',
            fontSize: 13,
            fontWeight: 700,
          }}
        >
          {error}
        </div>
      )}

      {activeQueries.length === 0 ? (
        <div className="own-review-empty" style={{ justifyContent: 'center', padding: '28px 20px' }}>
          <span>No open queries</span>
        </div>
      ) : (
        <div className="logs-solid-stack">
          {activeQueries.map((q) => {
            const worker = workers.find((w) => w.id === q.worker_id);
            const workerName = worker?.full_name || 'Staff';
            const isReplied = q.status === 'replied';
            const isLunchAlert = String(q.message || '').startsWith('Lunch break overdue:');
            const isOverdueTask = isOverdueTaskQuery(q);
            const isExpanded = Boolean(expandedIds[q.id]);
            const summary = getQueryAlertSummary(q, workerName, {
              lateLunch: 'Late lunch',
              overdueTask: 'Overdue task',
            });

            if (isOverdueTask) {
              const taskTitle = extractOverdueTaskTitle(q.message) || cleanMessage(q.message);
              const dueLabel = extractDueLabelFromQuery(q.message);
              const completedRow = findOverdueCompletion(q);
              const isTaskDone = Boolean(completedRow?.completed_at);

              return (
                <div
                  key={q.id}
                  className="logs-solid-card is-clickable"
                  style={{ background: isTaskDone ? '#16a34a' : '#dc2626', flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
                  role="button"
                  tabIndex={0}
                  aria-expanded={isExpanded}
                  onClick={() => toggleExpanded(q.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleExpanded(q.id);
                    }
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 11, width: '100%' }}>
                    <span className="logs-solid-icon" aria-hidden="true">
                      {isTaskDone ? (
                        <CheckCircle2 size={16} strokeWidth={2.5} />
                      ) : (
                        <Clock size={16} strokeWidth={2.5} />
                      )}
                    </span>

                    <div className="logs-solid-body">
                      <div className="logs-solid-what" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{summary.title}</span>
                        <ChevronDown
                          size={14}
                          className={`logs-solid-chevron ${isExpanded ? 'is-open' : ''}`}
                          aria-hidden="true"
                        />
                      </div>
                      <div className="logs-solid-who w-num">
                        {dueLabel ? <span>Due {dueLabel}</span> : <span>{formatTimeShort(q.created_at)}</span>}
                        {isReplied && !isTaskDone ? <span>· Reminded</span> : null}
                      </div>
                    </div>

                    {isTaskDone ? (
                      <span className="logs-solid-when w-num" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Check size={12} strokeWidth={3} />
                        <span>Done {formatTimeShort(completedRow.completed_at)}</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="solid-white-btn"
                        disabled={busyId === q.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          sendQuickRemind(q, `Reminder: please complete "${taskTitle}" now.`);
                        }}
                      >
                        <Bell size={13} strokeWidth={2.5} />
                        <span>{busyId === q.id ? '...' : 'Remind'}</span>
                      </button>
                    )}
                  </div>

                  {isExpanded && (
                    <div className="logs-solid-reason">
                      <div style={{ fontWeight: 800, marginBottom: 2 }}>{taskTitle}</div>
                      <div>{cleanMessage(q.message)}</div>
                    </div>
                  )}
                </div>
              );
            }

            const meta = isLunchAlert
              ? { label: 'Lunch', icon: UtensilsCrossed, bg: '#f1522a' }
              : CATEGORY_META[q.category] || { label: 'Query', icon: MessageSquare, bg: '#4a66d6' };
            const CatIcon = meta.icon;
            const cardBg = isReplied ? '#16a34a' : meta.bg;
            const reminderText = isLunchAlert
              ? 'Reminder: scan outlet QR & return from lunch now.'
              : 'Reminder: noted — following up on this.';

            return (
              <div
                key={q.id}
                className="logs-solid-card is-clickable"
                style={{ background: cardBg, flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
                role="button"
                tabIndex={0}
                aria-expanded={isExpanded}
                onClick={() => toggleExpanded(q.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggleExpanded(q.id);
                  }
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 11, width: '100%' }}>
                  <span className="logs-solid-icon" aria-hidden="true">
                    <CatIcon size={16} strokeWidth={2.5} />
                  </span>

                  <div className="logs-solid-body">
                    <div className="logs-solid-what" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{summary.title}</span>
                      <ChevronDown
                        size={14}
                        className={`logs-solid-chevron ${isExpanded ? 'is-open' : ''}`}
                        aria-hidden="true"
                      />
                    </div>
                    <div className="logs-solid-who w-num">
                      <span>{meta.label}</span>
                      <span>· {formatTimeShort(q.created_at)}</span>
                    </div>
                  </div>

                  {isReplied ? (
                    <span className="logs-solid-when w-num" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Check size={12} strokeWidth={3} />
                      <span>{q.replied_at ? formatTimeShort(q.replied_at) : 'Reminded'}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="solid-white-btn"
                      disabled={busyId === q.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        sendQuickRemind(q, reminderText);
                      }}
                    >
                      <Bell size={13} strokeWidth={2.5} />
                      <span>{busyId === q.id ? '...' : 'Remind'}</span>
                    </button>
                  )}
                </div>

                {isExpanded && (
                  <div className="logs-solid-reason">
                    {cleanMessage(q.message)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
