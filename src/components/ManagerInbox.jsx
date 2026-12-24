import { useState, useEffect, useMemo } from 'react';
import {
  Send,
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
} from 'lucide-react';
import {
  replyToQuery,
  isQueryExpired,
  formatQueryTimeLeft,
  isOverdueTaskQuery,
  extractOverdueTaskTitle,
} from '../lib/queries.js';

const CATEGORY_META = {
  issue: { label: 'Issue', icon: AlertTriangle, color: '#dc2626' },
  supply: { label: 'Supply', icon: Package, color: '#b45309' },
  shift: { label: 'Shift', icon: CalendarDays, color: '#4f46e5' },
  question: { label: 'Question', icon: HelpCircle, color: '#52524e' },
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
  const [activeId, setActiveId] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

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
    // Prefer exact worker's completion for that day; fallback to any teammate (shared/handed-over task)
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

  const startReply = (q) => {
    setError('');
    if (activeId === q.id) {
      setActiveId(null);
      setReplyText('');
      return;
    }
    setActiveId(q.id);
    setReplyText(q.manager_reply || '');
  };

  const sendReply = async (queryId) => {
    const trimmed = replyText.trim();
    if (!trimmed) {
      setError('Write a reply first.');
      return;
    }
    setBusyId(queryId);
    setError('');
    const { error: updateErr } = await replyToQuery({ queryId, reply: trimmed, managerId });
    setBusyId(null);
    if (updateErr) {
      setError(updateErr.message || 'Could not send.');
      return;
    }
    setActiveId(null);
    setReplyText('');
    onChange();
  };

  const sendQuickRemind = async (q, taskTitle) => {
    const text = taskTitle
      ? `Reminder: please complete "${taskTitle}" now.`
      : 'Reminder: please finish this delayed task now.';
    setBusyId(q.id);
    setError('');
    const { error: updateErr } = await replyToQuery({ queryId: q.id, reply: text, managerId });
    setBusyId(null);
    if (updateErr) {
      setError(updateErr.message || 'Could not send reminder.');
      return;
    }
    onChange();
  };

  const quickAcknowledge = async (q) => {
    const isLunchAlert = String(q.message || '').startsWith('Lunch break overdue:');
    const ackText = isLunchAlert ? 'Scan outlet QR & return now.' : 'Noted — thanks.';
    setBusyId(q.id);
    setError('');
    const { error: updateErr } = await replyToQuery({ queryId: q.id, reply: ackText, managerId });
    setBusyId(null);
    if (updateErr) {
      setError(updateErr.message || 'Could not save.');
      return;
    }
    onChange();
  };

  return (
    <div>
      <div
        className="m-meta-line w-num"
        style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 0, marginBottom: 10, fontSize: 12.5 }}
      >
        <Clock size={13} />
        <span>Auto-clears in 6h</span>
      </div>

      {error && (
        <div
          className="w-card"
          style={{
            padding: '8px 12px',
            marginBottom: 10,
            borderColor: '#dc2626',
            color: '#b91c1c',
            fontSize: 12.5,
            fontWeight: 700,
          }}
        >
          {error}
        </div>
      )}

      {activeQueries.length === 0 ? (
        <div className="w-card" style={{ textAlign: 'center', padding: '36px 20px' }}>
          <div style={{ fontSize: 16.5, fontWeight: 800, marginBottom: 4 }}>No queries</div>
          <div style={{ fontSize: 13.5, color: 'var(--w-muted)', fontWeight: 600 }}>
            Staff issues &amp; alerts show here for 6h.
          </div>
        </div>
      ) : (
        <div className="w-task-list" style={{ gap: 8 }}>
          {activeQueries.map((q) => {
            const worker = workers.find((w) => w.id === q.worker_id);
            const workerName = worker?.full_name || 'Staff';
            const isReplying = activeId === q.id;
            const isReplied = q.status === 'replied';
            const isLunchAlert = String(q.message || '').startsWith('Lunch break overdue:');
            const isOverdueTask = isOverdueTaskQuery(q);
            const isOverdueAlert = isOverdueTask || isLunchAlert;
            const timeLeft = formatQueryTimeLeft(q, nowMs).replace(' left', '');

            // Compact one-line overdue task row with Remind button / Done at timestamp
            if (isOverdueTask) {
              const taskTitle = extractOverdueTaskTitle(q.message) || cleanMessage(q.message);
              const dueLabel = extractDueLabelFromQuery(q.message);
              const completedRow = findOverdueCompletion(q);
              const isTaskDone = Boolean(completedRow?.completed_at);

              return (
                <div
                  key={q.id}
                  className="w-card"
                  style={{
                    padding: '10px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    borderColor: isTaskDone ? 'rgba(22,163,74,0.32)' : 'rgba(220,38,38,0.35)',
                    background: isTaskDone ? '#f0fdf4' : 'rgba(255,245,245,0.75)',
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 9,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: isTaskDone ? '#dcfce7' : '#fee2e2',
                      color: isTaskDone ? '#15803d' : '#dc2626',
                      flexShrink: 0,
                    }}
                  >
                    {isTaskDone ? <CheckCircle2 size={15} strokeWidth={2.4} /> : <Clock size={14} strokeWidth={2.4} />}
                  </span>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 13.5,
                        fontWeight: 800,
                        color: 'var(--w-ink)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {taskTitle}
                    </div>
                    <div className="m-meta-line w-num" style={{ marginTop: 1, fontSize: 12 }}>
                      {workerName}
                      {dueLabel ? ` · Due ${dueLabel}` : ''}
                      {isReplied && !isTaskDone ? ' · Reminded' : ''}
                    </div>
                  </div>

                  {isTaskDone ? (
                    <span
                      className="w-num"
                      style={{
                        fontSize: 11.5,
                        fontWeight: 800,
                        color: '#15803d',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                      }}
                    >
                      <Check size={13} strokeWidth={3} />
                      <span>Done {formatTimeShort(completedRow.completed_at)}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className={`w-btn w-btn-sm ${isReplied ? 'w-btn-subtle' : 'w-btn-danger'}`}
                      style={{ minHeight: 32, padding: '0 10px', fontSize: 12, flexShrink: 0 }}
                      disabled={busyId === q.id}
                      onClick={() => sendQuickRemind(q, taskTitle)}
                    >
                      <Bell size={13} strokeWidth={2.4} />
                      <span>{busyId === q.id ? '...' : isReplied ? 'Remind again' : 'Remind'}</span>
                    </button>
                  )}
                </div>
              );
            }

            const meta = isLunchAlert
              ? { label: 'Lunch', icon: UtensilsCrossed, color: '#dc2626' }
              : CATEGORY_META[q.category] || { label: 'Query', icon: MessageSquare, color: '#52524e' };
            const CatIcon = meta.icon;

            return (
              <div
                key={q.id}
                className="w-card"
                style={{
                  padding: '12px 13px',
                  ...(isOverdueAlert && !isReplied
                    ? { borderColor: 'rgba(220,38,38,0.4)', background: 'rgba(255,245,245,0.75)' }
                    : {}),
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 9,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: isOverdueAlert ? '#fef2f2' : '#f4f4f2',
                      color: meta.color,
                      flexShrink: 0,
                    }}
                  >
                    <CatIcon size={14} strokeWidth={2.4} />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontWeight: 900, fontSize: 14.5, color: 'var(--w-ink)' }}>
                        {workerName}
                      </span>
                      <span
                        className="w-num"
                        style={{
                          fontSize: 11.5,
                          fontWeight: 800,
                          color: isReplied ? 'var(--w-green-ink)' : isOverdueAlert ? 'var(--w-red)' : 'var(--w-muted)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 3,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {isReplied ? <Check size={12} strokeWidth={3} /> : <Clock size={11} />}
                        <span>{isReplied ? 'Done' : timeLeft || 'Open'}</span>
                      </span>
                    </div>
                    <div className="m-meta-line w-num" style={{ marginTop: 1, fontSize: 11.5 }}>
                      {meta.label} · {formatTimeShort(q.created_at)}
                    </div>
                  </div>
                </div>

                <div className="m-msg-box" style={{ marginTop: 8, padding: '7px 10px', fontSize: 13 }}>
                  {cleanMessage(q.message)}
                </div>

                {isReplied && !isReplying && (
                  <div className="m-reply-box" style={{ marginTop: 6, padding: '6px 10px', fontSize: 12.5 }}>
                    <strong>↩</strong> {q.manager_reply}
                  </div>
                )}

                {isReplying ? (
                  <div style={{ marginTop: 8 }}>
                    {isLunchAlert && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 7 }}>
                        {['Scan QR now', 'Return ASAP'].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className="m-chip-btn"
                            style={{ minHeight: 26, padding: '0 9px', fontSize: 11.5 }}
                            onClick={() => setReplyText(preset)}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    )}
                    <textarea
                      id={`reply-${q.id}`}
                      className="w-textarea"
                      rows={2}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Short reply..."
                      aria-label="Reply message"
                    />
                    <div style={{ display: 'flex', gap: 7, marginTop: 8, justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="w-btn w-btn-subtle w-btn-sm"
                        onClick={() => {
                          setActiveId(null);
                          setReplyText('');
                          setError('');
                        }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="w-btn w-btn-primary w-btn-sm"
                        disabled={busyId === q.id}
                        onClick={() => sendReply(q.id)}
                      >
                        <Send size={13} />
                        <span>{busyId === q.id ? '...' : 'Send'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ marginTop: 8, display: 'flex', gap: 7 }}>
                    <button
                      type="button"
                      className={`w-btn w-btn-sm ${isReplied ? 'w-btn-subtle' : 'w-btn-primary'}`}
                      onClick={() => startReply(q)}
                    >
                      <Send size={13} />
                      <span>{isReplied ? 'Edit' : 'Reply'}</span>
                    </button>
                    {!isReplied && (
                      <button
                        type="button"
                        className="w-btn w-btn-subtle w-btn-sm"
                        disabled={busyId === q.id}
                        onClick={() => quickAcknowledge(q)}
                      >
                        <Check size={14} strokeWidth={2.8} />
                        <span>{busyId === q.id ? '...' : 'Ack'}</span>
                      </button>
                    )}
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
