import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Send, MessageCircle, Plus, X, Check } from 'lucide-react';
import { createQuery } from '../lib/queries.js';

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
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerClosing, setComposerClosing] = useState(false);
  const [category, setCategory] = useState('issue');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sentNotice, setSentNotice] = useState(false);
  const closeTimerRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  const openComposer = () => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setError('');
    setComposerClosing(false);
    setComposerOpen(true);
    window.setTimeout(() => inputRef.current?.focus?.(), 60);
  };

  const closeComposer = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    setComposerClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      setComposerOpen(false);
      setComposerClosing(false);
      closeTimerRef.current = null;
    }, 200);
  };

  const handleSend = async (e) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed) {
      setError('Write a short message first.');
      return;
    }
    setBusy(true);
    setError('');

    const { error: insertErr } = await createQuery({
      restaurantId: profile.restaurant_id,
      workerId: profile.id,
      category,
      message: trimmed,
    });

    setBusy(false);
    if (insertErr) {
      setError(insertErr.message || 'Could not send message.');
      return;
    }

    setMessage('');
    setCategory('issue');
    setSentNotice(true);
    closeComposer();
    onCreated();
    window.setTimeout(() => setSentNotice(false), 2800);
  };

  const openCount = queries.filter((q) => q.status === 'open').length;

  const floatingControls =
    typeof document !== 'undefined'
      ? createPortal(
          <>
            <button
              type="button"
              className="w-query-fab"
              onClick={openComposer}
              aria-label="Ask or report a query"
            >
              <Plus size={22} strokeWidth={2.6} />
              <span>Ask / Report</span>
            </button>

            {composerOpen && (
              <div
                className={`w-modal-backdrop ${composerClosing ? 'closing' : ''}`}
                onClick={closeComposer}
                role="dialog"
                aria-modal="true"
                aria-label="Ask or report"
              >
                <form
                  className={`w-modal-sheet ${composerClosing ? 'closing' : ''}`}
                  style={{ maxWidth: 460 }}
                  onClick={(e) => e.stopPropagation()}
                  onSubmit={handleSend}
                >
                  <div className="w-modal-head">
                    <div>
                      <h2 className="w-modal-title">Ask or report</h2>
                      <div className="w-modal-sub">
                        Send a quick note straight to your manager.
                      </div>
                    </div>
                    <button
                      type="button"
                      className="w-icon-btn"
                      onClick={closeComposer}
                      aria-label="Close"
                    >
                      <X size={22} />
                    </button>
                  </div>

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

                  <label className="w-label" htmlFor="query-message">
                    Message
                  </label>
                  <textarea
                    ref={inputRef}
                    id="query-message"
                    className="w-textarea"
                    rows={4}
                    value={message}
                    onChange={(e) => {
                      setMessage(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="Tell your manager what you need..."
                  />

                  {error && (
                    <div
                      role="alert"
                      style={{
                        color: 'var(--w-red)',
                        fontSize: 14,
                        fontWeight: 800,
                        marginTop: 10,
                      }}
                    >
                      {error}
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
                    <button
                      type="button"
                      className="w-btn w-btn-subtle"
                      style={{ flex: 1 }}
                      onClick={closeComposer}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="w-btn w-btn-primary"
                      disabled={busy}
                      style={{ flex: 2 }}
                    >
                      <Send size={17} />
                      <span>{busy ? 'Sending...' : 'Send to manager'}</span>
                    </button>
                  </div>
                </form>
              </div>
            )}
          </>,
          document.body
        )
      : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingBottom: 88 }}>
      <div>
        <h1
          style={{
            fontSize: 26,
            fontWeight: 900,
            letterSpacing: '-0.02em',
            margin: 0,
            color: 'var(--w-ink)',
          }}
        >
          Queries
        </h1>
        <div className="m-meta-line w-num">
          {openCount > 0
            ? `${openCount} awaiting reply · ${queries.length} total`
            : queries.length > 0
            ? `All answered · ${queries.length} total`
            : 'Raise a question or report an issue anytime'}
        </div>
      </div>

      {sentNotice && (
        <div
          role="status"
          style={{
            padding: '10px 14px',
            borderRadius: 14,
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: 'var(--w-green-ink)',
            fontSize: 14,
            fontWeight: 800,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            width: 'fit-content',
          }}
        >
          <Check size={16} strokeWidth={2.8} />
          <span>Sent to your manager</span>
        </div>
      )}

      {queries.length === 0 ? (
        <div className="w-card" style={{ textAlign: 'center', padding: '44px 20px' }}>
          <MessageCircle size={28} color="var(--w-muted)" style={{ marginBottom: 8 }} />
          <div style={{ fontSize: 17.5, fontWeight: 800 }}>No queries yet</div>
          <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--w-muted)', marginTop: 3 }}>
            Tap Ask / Report below to message your manager or owner.
          </div>
        </div>
      ) : (
        <div className="w-task-list">
          {queries.map((q) => {
            const catLabel = CATEGORIES.find((c) => c.id === q.category)?.label || 'Question';
            const isOverdueAlert = String(q.message || '').startsWith('Overdue task:');
            const isReplied = q.status === 'replied' && q.manager_reply;
            return (
              <div
                key={q.id}
                className="w-card"
                style={{
                  padding: 18,
                  ...(isOverdueAlert && !isReplied
                    ? { borderColor: 'rgba(220,38,38,0.42)', background: 'rgba(255,245,245,0.78)' }
                    : {}),
                }}
              >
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
                    {isOverdueAlert ? 'Delayed task' : catLabel} · {formatWhen(q.created_at)}
                  </span>
                  <span style={{ color: isReplied ? 'var(--w-green-ink)' : isOverdueAlert ? 'var(--w-red)' : 'var(--w-amber)' }}>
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

      {floatingControls}
    </div>
  );
}
