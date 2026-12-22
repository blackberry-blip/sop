import { useState } from 'react';
import { Send, MessageCircle } from 'lucide-react';
import { supabase } from '../lib/supabase.js';

const CATEGORIES = [
  { id: 'issue', label: 'Issue' },
  { id: 'supply', label: 'Supply' },
  { id: 'shift', label: 'Shift' },
  { id: 'question', label: 'Question' },
];

const formatWhen = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · ${d.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  })}`;
};

export default function WorkerQueryTab({ queries, profile, onCreated }) {
  const [category, setCategory] = useState('issue');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sentNotice, setSentNotice] = useState(false);

  const handleSend = async (e) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed) {
      setError('Write a short message first.');
      return;
    }
    setBusy(true);
    setError('');
    setSentNotice(false);

    const { error: insertErr } = await supabase.from('queries').insert({
      restaurant_id: profile.restaurant_id,
      worker_id: profile.id,
      category,
      message: trimmed,
      manager_reply: null,
      replied_by: null,
      replied_at: null,
      status: 'open',
    });

    setBusy(false);
    if (insertErr) {
      setError(insertErr.message || 'Could not send message.');
      return;
    }

    setMessage('');
    setSentNotice(true);
    onCreated();
    setTimeout(() => setSentNotice(false), 2600);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Composer Card */}
      <form className="w-card" onSubmit={handleSend} style={{ padding: 20 }}>
        <h2 style={{ fontSize: 22, fontWeight: 900, margin: '0 0 4px', letterSpacing: '-0.02em' }}>
          Ask or report
        </h2>
        <p style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 700, color: 'var(--w-muted)' }}>
          Send a quick note straight to your manager.
        </p>

        <div className="w-cat-row" role="group" aria-label="Message type">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`w-cat-btn ${category === c.id ? 'active' : ''}`}
              onClick={() => setCategory(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>

        <label className="w-label" htmlFor="query-message">Message</label>
        <textarea
          id="query-message"
          className="w-textarea"
          rows={3}
          value={message}
          onChange={(e) => {
            setMessage(e.target.value);
            if (error) setError('');
          }}
          placeholder="Tell your manager what you need..."
        />

        {error && (
          <div role="alert" style={{ color: 'var(--w-red)', fontSize: 14, fontWeight: 800, marginTop: 10 }}>
            {error}
          </div>
        )}
        {sentNotice && (
          <div style={{ color: 'var(--w-green-ink)', fontSize: 14, fontWeight: 800, marginTop: 10 }}>
            Sent to your manager.
          </div>
        )}

        <button
          type="submit"
          className="w-btn w-btn-primary w-btn-full"
          disabled={busy}
          style={{ marginTop: 14 }}
        >
          <Send size={17} />
          <span>{busy ? 'Sending...' : 'Send to manager'}</span>
        </button>
      </form>

      {/* Sent Queries List */}
      <div>
        <div className="w-section-label w-num">
          Your messages · {queries.length}
        </div>

        {queries.length === 0 ? (
          <div className="w-card" style={{ textAlign: 'center', padding: '32px 20px' }}>
            <MessageCircle size={26} color="var(--w-muted)" style={{ marginBottom: 6 }} />
            <div style={{ fontSize: 16.5, fontWeight: 800 }}>No messages yet</div>
            <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--w-muted)', marginTop: 2 }}>
              Questions and replies will appear here.
            </div>
          </div>
        ) : (
          <div className="w-task-list">
            {queries.map((q) => {
              const catLabel = CATEGORIES.find((c) => c.id === q.category)?.label || 'Question';
              const isReplied = q.status === 'replied' && q.manager_reply;
              return (
                <div key={q.id} className="w-card" style={{ padding: 18 }}>
                  <div
                    className="w-num"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      fontSize: 13.5,
                      fontWeight: 800,
                      color: 'var(--w-muted)',
                      marginBottom: 8,
                    }}
                  >
                    <span>
                      {catLabel} · {formatWhen(q.created_at)}
                    </span>
                    <span style={{ color: isReplied ? 'var(--w-green-ink)' : 'var(--w-amber)' }}>
                      {isReplied ? 'Replied' : 'Waiting'}
                    </span>
                  </div>

                  <div style={{ fontSize: 16.5, fontWeight: 700, lineHeight: 1.4, color: 'var(--w-ink)' }}>
                    {q.message}
                  </div>

                  {isReplied && (
                    <div
                      style={{
                        marginTop: 12,
                        padding: '12px 14px',
                        borderRadius: 14,
                        background: 'var(--w-bg)',
                        border: '1px solid var(--w-line)',
                      }}
                    >
                      <div
                        className="w-num"
                        style={{ fontSize: 13, fontWeight: 800, color: 'var(--w-tab-accent)', marginBottom: 3 }}
                      >
                        Manager reply{q.replied_at ? ` · ${formatWhen(q.replied_at)}` : ''}
                      </div>
                      <div style={{ fontSize: 15.5, fontWeight: 700, lineHeight: 1.4, color: 'var(--w-ink)' }}>
                        {q.manager_reply}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
