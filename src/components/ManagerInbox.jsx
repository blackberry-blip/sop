import { useState, useEffect } from 'react';
import {
  Send,
  Check,
  Clock,
  AlertTriangle,
  UtensilsCrossed,
  Package,
  CalendarDays,
  HelpCircle,
  MessageSquare,
} from 'lucide-react';
import { replyToQuery, isQueryExpired, formatQueryTimeLeft } from '../lib/queries.js';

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

export default function ManagerInbox({ queries, workers, managerId, onChange }) {
  const [activeId, setActiveId] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const activeQueries = queries.filter((q) => !isQueryExpired(q, nowMs));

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

  const quickAcknowledge = async (q) => {
    const isLunchAlert = String(q.message || '').startsWith('Lunch break overdue:');
    const isOverdueAlert = String(q.message || '').startsWith('Overdue task:') || isLunchAlert;
    const ackText = isLunchAlert
      ? 'Scan outlet QR & return now.'
      : isOverdueAlert
      ? 'Please finish this delayed task ASAP.'
      : 'Noted — thanks.';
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

      {activeQueries.length === 0 ? (
        <div className="w-card" style={{ textAlign: 'center', padding: '36px 20px' }}>
          <div style={{ fontSize: 16.5, fontWeight: 800, marginBottom: 4 }}>No queries</div>
          <div style={{ fontSize: 13.5, color: 'var(--w-muted)', fontWeight: 600 }}>
            Staff issues &amp; alerts show here for 6h.
          </div>
        </div>
      ) : (
        <div className="w-task-list" style={{ gap: 10 }}>
          {activeQueries.map((q) => {
            const worker = workers.find((w) => w.id === q.worker_id);
            const isReplying = activeId === q.id;
            const isReplied = q.status === 'replied';
            const isLunchAlert = String(q.message || '').startsWith('Lunch break overdue:');
            const isOverdueAlert = String(q.message || '').startsWith('Overdue task:') || isLunchAlert;
            const timeLeft = formatQueryTimeLeft(q, nowMs).replace(' left', '');

            const meta = isLunchAlert
              ? { label: 'Lunch', icon: UtensilsCrossed, color: '#dc2626' }
              : isOverdueAlert
              ? { label: 'Delayed', icon: Clock, color: '#dc2626' }
              : CATEGORY_META[q.category] || { label: 'Query', icon: MessageSquare, color: '#52524e' };
            const CatIcon = meta.icon;

            return (
              <div
                key={q.id}
                className="w-card"
                style={{
                  padding: '13px 14px',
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
                      <span style={{ fontWeight: 900, fontSize: 15, color: 'var(--w-ink)' }}>
                        {worker?.full_name || 'Staff'}
                      </span>
                      <span
                        className="w-num"
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          color: isReplied ? 'var(--w-green-ink)' : isOverdueAlert ? 'var(--w-red)' : 'var(--w-muted)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 3,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {isReplied ? <Check size={13} strokeWidth={3} /> : <Clock size={11} />}
                        <span>{isReplied ? 'Done' : timeLeft || 'Open'}</span>
                      </span>
                    </div>
                    <div className="m-meta-line w-num" style={{ marginTop: 1, fontSize: 12 }}>
                      {meta.label} · {formatTimeShort(q.created_at)}
                    </div>
                  </div>
                </div>

                <div className="m-msg-box" style={{ marginTop: 9, padding: '8px 11px', fontSize: 13.5 }}>
                  {cleanMessage(q.message)}
                </div>

                {isReplied && !isReplying && (
                  <div className="m-reply-box" style={{ marginTop: 7, padding: '7px 11px', fontSize: 13 }}>
                    <strong>↩</strong> {q.manager_reply}
                  </div>
                )}

                {isReplying ? (
                  <div style={{ marginTop: 9 }}>
                    {isOverdueAlert && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 7 }}>
                        {(isLunchAlert
                          ? ['Scan QR now', 'Return ASAP']
                          : ['Do this now', '15 min left', 'Update once done']
                        ).map((preset) => (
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
                    {error && (
                      <div style={{ color: 'var(--w-red)', fontSize: 12.5, fontWeight: 700, marginTop: 5 }}>
                        {error}
                      </div>
                    )}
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
                  <div style={{ marginTop: 9, display: 'flex', gap: 7 }}>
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
