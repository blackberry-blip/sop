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

export function NoticesSection({ notices, acks, workers, restaurantId, managerId, onChange }) {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [audience, setAudience] = useState('all'); // 'all' | 'selected'
  const [selectedIds, setSelectedIds] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sentNotice, setSentNotice] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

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
    window.setTimeout(() => setSentNotice(false), 2600);
  };

  const handleDelete = async (id) => {
    await deleteNotice(id);
    setConfirmDeleteId(null);
    onChange();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <form className="w-card" onSubmit={handleSend}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <Megaphone size={19} color="var(--w-tab-accent)" />
          <h2 style={{ fontSize: 19, fontWeight: 900, margin: 0 }}>Send announcement</h2>
        </div>
        <div className="m-meta-line" style={{ marginBottom: 14 }}>
          Replaces the greeting box on selected staff screens until acknowledged.
        </div>

        <label className="w-label" htmlFor="notice-title">Title (optional)</label>
        <input
          id="notice-title"
          className="w-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Shift briefing at 4 PM"
        />

        <div style={{ height: 12 }} />
        <label className="w-label" htmlFor="notice-message">Message</label>
        <textarea
          id="notice-message"
          className="w-textarea"
          rows={3}
          value={message}
          onChange={(e) => {
            setMessage(e.target.value);
            if (error) setError('');
          }}
          placeholder="Write the announcement clearly..."
        />

        <div style={{ height: 14 }} />
        <label className="w-label">Send to</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <button
            type="button"
            className={`m-chip-btn ${audience === 'all' ? 'active' : ''}`}
            onClick={() => setAudience('all')}
          >
            <Users size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} />
            All staff ({workers.length})
          </button>
          <button
            type="button"
            className={`m-chip-btn ${audience === 'selected' ? 'active' : ''}`}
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
                  className={`m-chip-btn ${active ? 'active' : ''}`}
                  onClick={() => toggleWorker(w.id)}
                >
                  {active ? '✓ ' : ''}
                  {w.full_name}
                </button>
              );
            })}
            {workers.length === 0 && (
              <span className="m-meta-line">Add staff in the Team tab first.</span>
            )}
          </div>
        )}

        {error && (
          <div style={{ color: 'var(--w-red)', fontSize: 13.5, fontWeight: 700, marginTop: 8 }}>
            {error}
          </div>
        )}
        {sentNotice && (
          <div style={{ color: 'var(--w-green-ink)', fontSize: 13.5, fontWeight: 800, marginTop: 8 }}>
            Announcement sent.
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="submit" className="w-btn w-btn-primary w-btn-sm" disabled={busy}>
            <Send size={15} />
            <span>{busy ? 'Sending...' : 'Send notice'}</span>
          </button>
        </div>
      </form>

      <div>
        <div className="m-dept-heading w-num">
          <span>Sent announcements</span>
          <span>{notices.length}</span>
        </div>
        {notices.length === 0 ? (
          <div className="w-card" style={{ textAlign: 'center', padding: '36px 20px', color: 'var(--w-muted)', fontWeight: 700 }}>
            No announcements sent yet.
          </div>
        ) : (
          <div className="w-task-list">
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

              const audienceLabel =
                n.audience === 'all'
                  ? 'All staff'
                  : targetWorkers.map((w) => w.full_name).join(', ') || 'Selected staff';

              return (
                <div
                  key={n.id}
                  className="w-card dept-solid-card"
                  style={{ background: '#4a66d6', padding: '15px 16px' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        className="w-num"
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          color: 'rgba(255, 255, 255, 0.88)',
                        }}
                      >
                        {audienceLabel} · {ackedCount}/{targetWorkers.length} seen
                      </div>
                      {n.title && (
                        <div style={{ fontWeight: 900, fontSize: 16, marginTop: 4, color: '#ffffff' }}>
                          {n.title}
                        </div>
                      )}
                      <div style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.4, marginTop: 4, color: '#ffffff' }}>
                        {n.message}
                      </div>
                      <div
                        className="w-num"
                        style={{
                          marginTop: 6,
                          fontSize: 12,
                          fontWeight: 700,
                          color: 'rgba(255, 255, 255, 0.85)',
                        }}
                      >
                        {formatWhen(n.created_at)}
                        {pendingNames.length > 0 ? ` · Waiting: ${pendingNames.length}` : ' · All seen'}
                      </div>
                    </div>

                    {confirmDeleteId === n.id ? (
                      <div className="m-confirm-bar">
                        <button
                          type="button"
                          className="w-btn w-btn-sm"
                          style={{ background: '#ffffff', color: '#dc2626', border: 0 }}
                          onClick={() => handleDelete(n.id)}
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          className="w-btn w-btn-sm"
                          style={{ background: 'rgba(255,255,255,0.2)', color: '#ffffff', border: 0 }}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="w-btn w-btn-sm"
                        style={{ background: 'rgba(255,255,255,0.2)', color: '#ffffff', border: 0 }}
                        onClick={() => setConfirmDeleteId(n.id)}
                        aria-label="Delete notice"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function HolidaysSection({ holidays = [], restaurantId, managerId, onHolidaysChange }) {
  const [holTitle, setHolTitle] = useState('');
  const [holDate, setHolDate] = useState('');
  const [holDetails, setHolDetails] = useState('');
  const [holBusy, setHolBusy] = useState(false);
  const [holError, setHolError] = useState('');
  const [holSaved, setHolSaved] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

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
    window.setTimeout(() => setHolSaved(false), 2600);
  };

  const handleDeleteHoliday = async (id) => {
    await deleteHoliday(id);
    setConfirmDeleteId(null);
    if (onHolidaysChange) onHolidaysChange();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <form className="w-card" onSubmit={handleAddHoliday}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <Calendar size={19} color="#141414" />
          <h2 style={{ fontSize: 19, fontWeight: 900, margin: 0 }}>Post a holiday</h2>
        </div>
        <div className="m-meta-line" style={{ marginBottom: 14 }}>
          Appears as a calendar card below all tasks on every worker’s screen.
        </div>

        <div className="m-grid-2">
          <div>
            <label className="w-label" htmlFor="holiday-title">Holiday name</label>
            <input
              id="holiday-title"
              className="w-input"
              value={holTitle}
              onChange={(e) => {
                setHolTitle(e.target.value);
                if (holError) setHolError('');
              }}
              placeholder="e.g. Republic Day"
            />
          </div>
          <div>
            <label className="w-label" htmlFor="holiday-date">Date</label>
            <input
              id="holiday-date"
              type="date"
              className="w-input"
              value={holDate}
              onChange={(e) => {
                setHolDate(e.target.value);
                if (holError) setHolError('');
              }}
            />
          </div>
        </div>

        <div style={{ height: 12 }} />
        <label className="w-label" htmlFor="holiday-details">Details (optional)</label>
        <textarea
          id="holiday-details"
          className="w-textarea"
          rows={2}
          value={holDetails}
          onChange={(e) => setHolDetails(e.target.value)}
          placeholder="e.g. Restaurant closed — paid day off"
        />

        {holError && (
          <div style={{ color: 'var(--w-red)', fontSize: 13.5, fontWeight: 700, marginTop: 8 }}>
            {holError}
          </div>
        )}
        {holSaved && (
          <div style={{ color: 'var(--w-green-ink)', fontSize: 13.5, fontWeight: 800, marginTop: 8 }}>
            <Check size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />
            Holiday added.
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="submit" className="w-btn w-btn-primary w-btn-sm" disabled={holBusy}>
            <Calendar size={15} />
            <span>{holBusy ? 'Saving...' : 'Add holiday'}</span>
          </button>
        </div>
      </form>

      <div>
        <div className="m-dept-heading w-num">
          <span>Upcoming holidays</span>
          <span>{holidays.length}</span>
        </div>
        {holidays.length === 0 ? (
          <div className="w-card" style={{ textAlign: 'center', padding: '36px 20px', color: 'var(--w-muted)', fontWeight: 700 }}>
            No holidays posted yet.
          </div>
        ) : (
          <div className="w-task-list">
            {holidays.map((h) => (
              <div key={h.id} className="w-holiday-box" style={{ alignItems: 'center' }}>
                <div className="w-holiday-icon" aria-hidden="true">
                  <Calendar size={22} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="w-holiday-kicker">{formatHolidayDate(h.holiday_date)}</div>
                  <div className="w-holiday-title">{h.title}</div>
                  {h.details && <div className="w-holiday-details">{h.details}</div>}
                </div>
                {confirmDeleteId === h.id ? (
                  <div className="m-confirm-bar">
                    <button
                      type="button"
                      className="w-btn w-btn-sm"
                      style={{ background: '#ffffff', color: '#dc2626' }}
                      onClick={() => handleDeleteHoliday(h.id)}
                    >
                      Remove
                    </button>
                    <button
                      type="button"
                      className="w-btn w-btn-sm"
                      style={{ background: 'rgba(255,255,255,0.2)', color: '#ffffff' }}
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="w-btn w-btn-sm"
                    style={{ background: 'rgba(255,255,255,0.2)', color: '#ffffff' }}
                    onClick={() => setConfirmDeleteId(h.id)}
                    aria-label={`Delete ${h.title}`}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ManagerNotices(props) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <NoticesSection
        notices={props.notices}
        acks={props.acks}
        workers={props.workers}
        restaurantId={props.restaurantId}
        managerId={props.managerId}
        onChange={props.onChange}
      />
      <HolidaysSection
        holidays={props.holidays}
        restaurantId={props.restaurantId}
        managerId={props.managerId}
        onHolidaysChange={props.onHolidaysChange}
      />
    </div>
  );
}
