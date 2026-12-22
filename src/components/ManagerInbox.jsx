import { useState, useMemo } from 'react';
import { Send, Check } from 'lucide-react';
import { replyToQuery } from '../lib/queries.js';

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
  const [filter, setFilter] = useState('open'); // 'open' | 'replied' | 'all'
  const [activeId, setActiveId] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  const filtered = useMemo(() => {
    if (filter === 'open') return queries.filter((q) => q.status === 'open');
    if (filter === 'replied') return queries.filter((q) => q.status === 'replied');
    return queries;
  }, [queries, filter]);

  const openCount = queries.filter((q) => q.status === 'open').length;
  const repliedCount = queries.filter((q) => q.status === 'replied').length;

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

  return (
    <div>
      <div className="m-filter-scroll" role="tablist" aria-label="Filter queries">
        <button
          type="button"
          className={`m-chip-btn w-num ${filter === 'open' ? 'active' : ''}`}
          onClick={() => setFilter('open')}
        >
          Open ({openCount})
        </button>
        <button
          type="button"
          className={`m-chip-btn w-num ${filter === 'replied' ? 'active' : ''}`}
          onClick={() => setFilter('replied')}
        >
          Replied ({repliedCount})
        </button>
        <button
          type="button"
          className={`m-chip-btn w-num ${filter === 'all' ? 'active' : ''}`}
          onClick={() => setFilter('all')}
        >
          All ({queries.length})
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="w-card" style={{ textAlign: 'center', padding: '40px 20px' }}>
          <div style={{ fontSize: 17.5, fontWeight: 800, marginBottom: 4 }}>
            {filter === 'open' ? 'No open queries' : 'No queries here'}
          </div>
          <div style={{ fontSize: 14.5, color: 'var(--w-muted)', fontWeight: 600 }}>
            Staff messages and overdue task reports appear here.
          </div>
        </div>
      ) : (
        <div className="w-task-list">
          {filtered.map((q) => {
            const worker = workers.find((w) => w.id === q.worker_id);
            const isReplying = activeId === q.id;
            const isReplied = q.status === 'replied';
            const isOverdueAlert = String(q.message || '').startsWith('Overdue task:');

            return (
              <div
                key={q.id}
                className={`w-card ${isOverdueAlert && !isReplied ? 'is-overdue' : ''}`}
                style={
                  isOverdueAlert && !isReplied
                    ? { borderColor: 'rgba(220,38,38,0.45)', background: 'rgba(255,245,245,0.78)' }
                    : undefined
                }
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 900, fontSize: 16.5, color: 'var(--w-ink)' }}>
                      {worker?.full_name || 'Staff member'}
                    </div>
                    <div className="m-meta-line w-num">
                      {worker?.worker_role ? `${worker.worker_role} · ` : ''}
                      {isOverdueAlert ? 'Overdue alert' : CATEGORY_LABELS[q.category] || 'Question'} ·{' '}
                      {formatWhen(q.created_at)}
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
                    <label className="w-label" htmlFor={`reply-${q.id}`}>
                      Reply
                    </label>
                    <textarea
                      id={`reply-${q.id}`}
                      className="w-textarea"
                      rows={2}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a quick reply..."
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
                  <div style={{ marginTop: 12 }}>
                    <button
                      type="button"
                      className={`w-btn w-btn-sm ${isReplied ? 'w-btn-subtle' : 'w-btn-primary'}`}
                      onClick={() => startReply(q)}
                    >
                      {isReplied ? 'Edit reply' : 'Reply'}
                    </button>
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
