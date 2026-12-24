import { useState, useEffect } from 'react';
import { Send, Check, Clock } from 'lucide-react';
import { replyToQuery, isQueryExpired, formatQueryTimeLeft } from '../lib/queries.js';

const CATEGORY_LABELS = {
  issue: 'Issue',
  supply: 'Supply',
  shift: 'Shift',
  question: 'Question',
};

const formatWhen = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · ${d.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  })}`;
};

export default function ManagerInbox({ queries, workers, managerId, onChange }) {
  const [activeId, setActiveId] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Tick every 30s so remaining time updates and 6-hour expired queries disappear automatically
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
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
      setError('Write a reply before sending.');
      return;
    }
    setBusyId(queryId);
    setError('');
    const { error: updateErr } = await replyToQuery({
      queryId,
      reply: trimmed,
      managerId,
    });
    setBusyId(null);

    if (updateErr) {
      setError(updateErr.message || 'Could not send reply.');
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
      ? 'Noted — please scan the outlet QR and check back in from lunch.'
      : isOverdueAlert
      ? 'Noted — please complete this delayed task as soon as possible.'
      : 'Acknowledged — thanks for letting us know.';
    setBusyId(q.id);
    setError('');
    const { error: updateErr } = await replyToQuery({
      queryId: q.id,
      reply: ackText,
      managerId,
    });
    setBusyId(null);
    if (updateErr) {
      setError(updateErr.message || 'Could not acknowledge query.');
      return;
    }
    onChange();
  };

  return (
    <div>
      <div
        className="m-meta-line"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          marginTop: 0,
          marginBottom: 12,
        }}
      >
        <Clock size={14} />
        <span>Queries automatically clear after 6 hours</span>
      </div>

      {activeQueries.length === 0 ? (
        <div className="w-card" style={{ textAlign: 'center', padding: '40px 20px' }}>
          <div style={{ fontSize: 17.5, fontWeight: 800, marginBottom: 4 }}>No active queries</div>
          <div style={{ fontSize: 14.5, color: 'var(--w-muted)', fontWeight: 600 }}>
            New staff messages and overdue alerts appear here for 6 hours.
          </div>
        </div>
      ) : (
        <div className="w-task-list">
          {activeQueries.map((q) => {
            const worker = workers.find((w) => w.id === q.worker_id);
            const isReplying = activeId === q.id;
            const isReplied = q.status === 'replied';
            const isLunchAlert = String(q.message || '').startsWith('Lunch break overdue:');
            const isOverdueAlert = String(q.message || '').startsWith('Overdue task:') || isLunchAlert;
            const timeLeft = formatQueryTimeLeft(q, nowMs);

            return (
              <div
                key={q.id}
                className="w-card"
                style={
                  isOverdueAlert && !isReplied
                    ? { borderColor: 'rgba(220,38,38,0.42)', background: 'rgba(255,245,245,0.78)' }
                    : undefined
                }
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 900, fontSize: 16.5, color: 'var(--w-ink)' }}>
                      {worker?.full_name || 'Staff member'}
                    </div>
                    <div className="m-meta-line w-num">
                      {isLunchAlert ? 'Lunch break' : isOverdueAlert ? 'Delayed task' : CATEGORY_LABELS[q.category] || 'Question'} ·{' '}
                      {formatWhen(q.created_at)}
                      {timeLeft ? ` · ${timeLeft}` : ''}
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 800,
                      color: isReplied ? 'var(--w-green-ink)' : isOverdueAlert ? 'var(--w-red)' : 'var(--w-tab-accent)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {isReplied && <Check size={14} strokeWidth={3} />}
                    <span>{isReplied ? 'Replied' : 'Open'}</span>
                  </span>
                </div>

                <div className="m-msg-box">{q.message}</div>

                {isReplied && !isReplying && (
                  <div className="m-reply-box">
                    <div className="m-meta-line w-num" style={{ marginTop: 0, marginBottom: 4 }}>
                      Your reply · {formatWhen(q.replied_at)}
                    </div>
                    <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--w-ink)' }}>
                      {q.manager_reply}
                    </div>
                  </div>
                )}

                {isReplying ? (
                  <div style={{ marginTop: 12 }}>
                    {isOverdueAlert && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                        {(isLunchAlert
                          ? ['Scan outlet QR now', 'Please return from lunch ASAP']
                          : ['Finish this task ASAP', 'Please complete within 15 min', 'Let me know once done']
                        ).map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className="m-chip-btn"
                            style={{ minHeight: 28, padding: '0 10px', fontSize: 12 }}
                            onClick={() => setReplyText(preset)}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    )}
                    <label className="w-label" htmlFor={`reply-${q.id}`}>
                      {isOverdueAlert ? 'Send reminder to staff' : 'Reply'}
                    </label>
                    <textarea
                      id={`reply-${q.id}`}
                      className="w-textarea"
                      rows={2}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={isOverdueAlert ? 'Write a custom reminder or tap a quick message above...' : 'Write a quick reply...'}
                    />
                    {error && (
                      <div style={{ color: 'var(--w-red)', fontSize: 13, fontWeight: 700, marginTop: 6 }}>
                        {error}
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 8, marginTop: 10, justifyContent: 'flex-end' }}>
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
                        <Send size={14} />
                        <span>{busyId === q.id ? 'Sending...' : 'Send reply'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className={`w-btn w-btn-sm ${isReplied ? 'w-btn-subtle' : 'w-btn-primary'}`}
                      onClick={() => startReply(q)}
                    >
                      {isReplied ? 'Edit reply' : 'Reply'}
                    </button>
                    {!isReplied && (
                      <button
                        type="button"
                        className="w-btn w-btn-subtle w-btn-sm"
                        disabled={busyId === q.id}
                        onClick={() => quickAcknowledge(q)}
                      >
                        <Check size={14} strokeWidth={2.8} />
                        <span>{busyId === q.id ? 'Saving...' : 'Acknowledge'}</span>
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
