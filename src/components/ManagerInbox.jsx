import { useState, useMemo } from 'react';
import { Send, Check } from 'lucide-react';
import { supabase } from '../lib/supabase.js';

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
  const [filter, setFilter] = useState('open'); // 'open' | 'all' | 'replied'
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
    const { error: updateErr } = await supabase
      .from('queries')
      .update({
        manager_reply: trimmed,
        replied_by: managerId,
        replied_at: new Date().toISOString(),
        status: 'replied',
      })
      .eq('id', queryId);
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
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div>
          <h2 className="display" style={{ fontSize: 24, margin: 0 }}>
            Inbox
          </h2>
          <div className="mono" style={{ marginTop: 2 }}>
            {openCount} open · {queries.length} total
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          {[
            { id: 'open', label: `Open (${openCount})` },
            { id: 'all', label: 'All' },
            { id: 'replied', label: 'Replied' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              className={`btn ${filter === item.id ? 'btn-primary' : 'btn-ghost'}`}
              style={{ padding: '7px 14px', fontSize: 13 }}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 48, color: 'var(--ink-mute)' }}>
          {filter === 'open' ? 'No open queries right now.' : 'No queries in this view.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {filtered.map((q) => {
            const worker = workers.find((w) => w.id === q.worker_id);
            const isReplying = activeId === q.id;
            const isReplied = q.status === 'replied';
            return (
              <div key={q.id} className="card">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 12,
                    flexWrap: 'wrap',
                    marginBottom: 8,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 16 }}>
                      {worker?.full_name || 'Staff member'}
                      {worker?.worker_role ? ` · ${worker.worker_role}` : ''}
                    </div>
                    <div className="mono" style={{ marginTop: 2 }}>
                      {CATEGORY_LABELS[q.category] || 'Question'} · {formatWhen(q.created_at)}
                    </div>
                  </div>
                  <span className={`pill ${isReplied ? 'pill-done' : 'pill-recurring'}`}>
                    {isReplied ? <><Check size={11} /> Replied</> : 'Open'}
                  </span>
                </div>

                <div style={{ fontSize: 15, lineHeight: 1.5, color: 'var(--ink)', marginBottom: 12 }}>
                  {q.message}
                </div>

                {isReplied && !isReplying && (
                  <div
                    style={{
                      background: 'var(--bg)',
                      border: '1px solid var(--line)',
                      borderRadius: 12,
                      padding: '12px 14px',
                      marginBottom: 12,
                    }}
                  >
                    <div className="mono" style={{ marginBottom: 4 }}>
                      Your reply · {formatWhen(q.replied_at)}
                    </div>
                    <div style={{ fontSize: 14, color: 'var(--ink)' }}>{q.manager_reply}</div>
                  </div>
                )}

                {isReplying ? (
                  <div style={{ marginTop: 6 }}>
                    <label className="label" htmlFor={`reply-${q.id}`}>Reply</label>
                    <textarea
                      id={`reply-${q.id}`}
                      className="textarea input"
                      rows={2}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a quick reply..."
                    />
                    {error && (
                      <div style={{ color: 'var(--bad)', fontSize: 13, marginTop: 6 }}>{error}</div>
                    )}
                    <div style={{ display: 'flex', gap: 8, marginTop: 10, justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn-ghost"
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
                        className="btn btn-primary"
                        disabled={busyId === q.id}
                        onClick={() => sendReply(q.id)}
                      >
                        <Send size={14} /> {busyId === q.id ? 'Sending...' : 'Send reply'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={`btn ${isReplied ? 'btn-ghost' : 'btn-primary'}`}
                    style={{ padding: '7px 14px', fontSize: 13 }}
                    onClick={() => startReply(q)}
                  >
                    {isReplied ? 'Edit reply' : 'Reply'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
