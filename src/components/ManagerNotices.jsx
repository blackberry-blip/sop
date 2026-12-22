import { useState } from 'react';
import { Megaphone, Send, Trash2, Check, Users, Calendar } from 'lucide-react';
import { createNotice, deleteNotice } from '../lib/notices.js';
import { createHoliday, deleteHoliday, formatHolidayDate } from '../lib/holidays.js';

const formatWhen = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · ${d.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  })}`;
};

export default function ManagerNotices({
  notices,
  acks,
  holidays = [],
  workers,
  restaurantId,
  managerId,
  onChange,
  onHolidaysChange,
}) {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [audience, setAudience] = useState('all'); // 'all' | 'selected'
  const [selectedIds, setSelectedIds] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sentNotice, setSentNotice] = useState(false);

  const [holTitle, setHolTitle] = useState('');
  const [holDate, setHolDate] = useState('');
  const [holDetails, setHolDetails] = useState('');
  const [holBusy, setHolBusy] = useState(false);
  const [holError, setHolError] = useState('');
  const [holSaved, setHolSaved] = useState(false);

  const toggleWorker = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSend = async (e) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed) {
      setError('Write a notice message first.');
      return;
    }
    if (audience === 'selected' && selectedIds.length === 0) {
      setError('Select at least one employee or choose All staff.');
      return;
    }
    setBusy(true);
    setError('');
    setSentNotice(false);

    const { error: sendErr } = await createNotice({
      restaurantId,
      createdBy: managerId,
      title,
      message: trimmed,
      audience,
      targetWorkerIds: audience === 'selected' ? selectedIds : [],
    });

    setBusy(false);
    if (sendErr) {
      setError(sendErr.message || 'Could not send notice.');
      return;
    }

    setTitle('');
    setMessage('');
    setAudience('all');
    setSelectedIds([]);
    setSentNotice(true);
    onChange();
    setTimeout(() => setSentNotice(false), 2600);
  };

  const handleDelete = async (id) => {
    if (!confirm('Remove this notice?')) return;
    await deleteNotice(id);
    onChange();
  };

  const handleAddHoliday = async (e) => {
    e.preventDefault();
    if (!holTitle.trim() || !holDate) {
      setHolError('Enter both a holiday name and date.');
      return;
    }
    setHolBusy(true);
    setHolError('');
    setHolSaved(false);
    const { error: err } = await createHoliday({
      restaurantId,
      createdBy: managerId,
      title: holTitle,
      holidayDate: holDate,
      details: holDetails,
    });
    setHolBusy(false);
    if (err) {
      setHolError(err.message || 'Could not add holiday.');
      return;
    }
    setHolTitle('');
    setHolDate('');
    setHolDetails('');
    setHolSaved(true);
    if (onHolidaysChange) onHolidaysChange();
    setTimeout(() => setHolSaved(false), 2600);
  };

  const handleDeleteHoliday = async (id) => {
    if (!confirm('Remove this holiday?')) return;
    await deleteHoliday(id);
    if (onHolidaysChange) onHolidaysChange();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <form className="card" onSubmit={handleSend}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <Megaphone size={20} />
          <h2 className="display" style={{ fontSize: 22, margin: 0 }}>
            Send notice or announcement
          </h2>
        </div>
        <p style={{ fontSize: 13.5, color: 'var(--ink-mute)', margin: '0 0 16px' }}>
          Replaces the greeting box on selected staff screens until they tap Acknowledge.
        </p>

        <label className="label" htmlFor="notice-title">Title (optional)</label>
        <input
          id="notice-title"
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Shift briefing at 4 PM"
        />

        <div style={{ height: 12 }} />
        <label className="label" htmlFor="notice-message">Message</label>
        <textarea
          id="notice-message"
          className="textarea input"
          rows={3}
          value={message}
          onChange={(e) => {
            setMessage(e.target.value);
            if (error) setError('');
          }}
          placeholder="Write the announcement clearly..."
        />

        <div style={{ height: 14 }} />
        <label className="label">Send to</label>
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <button
            type="button"
            className={`btn ${audience === 'all' ? 'btn-primary' : 'btn-ghost'}`}
            style={{ padding: '7px 14px', fontSize: 13 }}
            onClick={() => setAudience('all')}
          >
            <Users size={14} /> All staff ({workers.length})
          </button>
          <button
            type="button"
            className={`btn ${audience === 'selected' ? 'btn-primary' : 'btn-ghost'}`}
            style={{ padding: '7px 14px', fontSize: 13 }}
            onClick={() => setAudience('selected')}
          >
            Select employees
          </button>
        </div>

        {audience === 'selected' && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
            {workers.map((w) => {
              const active = selectedIds.includes(w.id);
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => toggleWorker(w.id)}
                  style={{
                    padding: '7px 12px',
                    borderRadius: 999,
                    border: '1px solid var(--line)',
                    fontSize: 13,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    background: active ? 'var(--ink)' : 'var(--bg-card)',
                    color: active ? 'var(--bg)' : 'var(--ink-soft)',
                  }}
                >
                  {active ? '✓ ' : ''}{w.full_name}
                </button>
              );
            })}
            {workers.length === 0 && (
              <span style={{ fontSize: 12.5, color: 'var(--ink-mute)' }}>Add workers first.</span>
            )}
          </div>
        )}

        {error && (
          <div style={{ color: 'var(--bad)', fontSize: 13, marginTop: 8 }}>{error}</div>
        )}
        {sentNotice && (
          <div style={{ color: 'var(--green)', fontSize: 13, fontWeight: 600, marginTop: 8 }}>
            Notice sent.
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="submit" className="btn btn-accent" disabled={busy}>
            <Send size={14} /> {busy ? 'Sending...' : 'Send notice'}
          </button>
        </div>
      </form>

      <div>
        <h3 className="display" style={{ fontSize: 20, margin: '0 0 12px' }}>
          Sent notices ({notices.length})
        </h3>
        {notices.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--ink-mute)' }}>
            No notices sent yet.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {notices.map((n) => {
              const targetWorkers =
                n.audience === 'all'
                  ? workers
                  : workers.filter((w) => (n.target_worker_ids || []).includes(w.id));
              const noticeAcks = acks.filter((a) => a.notice_id === n.id);
              const ackIds = new Set(noticeAcks.map((a) => a.worker_id));
              const ackedCount = targetWorkers.filter((w) => ackIds.has(w.id)).length;
              const pendingNames = targetWorkers
                .filter((w) => !ackIds.has(w.id))
                .map((w) => w.full_name);

              return (
                <div key={n.id} className="card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 6 }}>
                        <span className="pill pill-recurring">
                          {n.audience === 'all'
                            ? 'All staff'
                            : targetWorkers.map((w) => w.full_name).join(', ') || 'Selected staff'}
                        </span>
                        <span
                          className={`pill ${
                            targetWorkers.length > 0 && ackedCount === targetWorkers.length
                              ? 'pill-done'
                              : 'pill-pending'
                          }`}
                        >
                          <Check size={11} /> {ackedCount}/{targetWorkers.length} acknowledged
                        </span>
                      </div>
                      {n.title && (
                        <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 2 }}>{n.title}</div>
                      )}
                      <div style={{ fontSize: 14.5, lineHeight: 1.5, color: 'var(--ink)' }}>
                        {n.message}
                      </div>
                      <div className="mono" style={{ marginTop: 8 }}>
                        {formatWhen(n.created_at)}
                        {pendingNames.length > 0 ? ` · Waiting: ${pendingNames.join(', ')}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{ padding: 8 }}
                      onClick={() => handleDelete(n.id)}
                      title="Delete notice"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Holidays Section */}
      <form className="card" onSubmit={handleAddHoliday} style={{ marginTop: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <Calendar size={20} color="#1d4ed8" />
          <h2 className="display" style={{ fontSize: 22, margin: 0 }}>
            Post a holiday
          </h2>
        </div>
        <p style={{ fontSize: 13.5, color: 'var(--ink-mute)', margin: '0 0 16px' }}>
          Shown as a blue card below all tasks on every worker’s screen.
        </p>

        <div className="grid-2">
          <div>
            <label className="label" htmlFor="holiday-title">Holiday name</label>
            <input
              id="holiday-title"
              className="input"
              value={holTitle}
              onChange={(e) => {
                setHolTitle(e.target.value);
                if (holError) setHolError('');
              }}
              placeholder="e.g. Republic Day"
            />
          </div>
          <div>
            <label className="label" htmlFor="holiday-date">Date</label>
            <input
              id="holiday-date"
              type="date"
              className="input"
              value={holDate}
              onChange={(e) => {
                setHolDate(e.target.value);
                if (holError) setHolError('');
              }}
            />
          </div>
        </div>

        <div style={{ height: 12 }} />
        <label className="label" htmlFor="holiday-details">Details (optional)</label>
        <textarea
          id="holiday-details"
          className="textarea input"
          rows={2}
          value={holDetails}
          onChange={(e) => setHolDetails(e.target.value)}
          placeholder="e.g. Restaurant closed — paid day off"
        />

        {holError && (
          <div style={{ color: 'var(--bad)', fontSize: 13, marginTop: 8 }}>{holError}</div>
        )}
        {holSaved && (
          <div style={{ color: 'var(--green)', fontSize: 13, fontWeight: 600, marginTop: 8 }}>
            Holiday added.
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="submit" className="btn btn-primary" disabled={holBusy}>
            <Calendar size={14} /> {holBusy ? 'Saving...' : 'Add holiday'}
          </button>
        </div>
      </form>

      {holidays.length > 0 && (
        <div>
          <h3 className="display" style={{ fontSize: 20, margin: '0 0 12px' }}>
            Upcoming holidays ({holidays.length})
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {holidays.map((h) => (
              <div key={h.id} className="card" style={{ borderColor: '#bfdbfe', background: '#eff6ff' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#1d4ed8', fontWeight: 700, fontSize: 13, marginBottom: 4 }}>
                      <Calendar size={14} />
                      <span>{formatHolidayDate(h.holiday_date)}</span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 16 }}>{h.title}</div>
                    {h.details && (
                      <div style={{ fontSize: 13.5, color: 'var(--ink-soft)', marginTop: 3 }}>
                        {h.details}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger"
                    style={{ padding: 8 }}
                    onClick={() => handleDeleteHoliday(h.id)}
                    title="Delete holiday"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
