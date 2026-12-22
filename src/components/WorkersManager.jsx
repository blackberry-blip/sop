import { useState, useRef, useEffect } from 'react';
import { Plus, Trash2, X, Check } from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import { createWorker } from '../lib/api.js';

function getOriginFromEvent(e) {
  const rect = e?.currentTarget?.getBoundingClientRect?.();
  if (!rect) return null;
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export default function WorkersManager({ workers, onChange }) {
  const [showAdd, setShowAdd] = useState(false);
  const [addOrigin, setAddOrigin] = useState(null);
  const [addClosing, setAddClosing] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [form, setForm] = useState({ name: '', phone: '', password: '', workerRole: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [listError, setListError] = useState('');
  const closeTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  const openAdd = (e) => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    setError('');
    setAddOrigin(getOriginFromEvent(e));
    setAddClosing(false);
    setShowAdd(true);
  };

  const closeAdd = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    setAddClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      setShowAdd(false);
      setAddClosing(false);
      setError('');
      closeTimerRef.current = null;
    }, 220);
  };

  const add = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.phone.trim() || !form.password) {
      setError('Name, phone, and password are required.');
      return;
    }
    if (form.password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setBusy(true);
    setError('');
    const { error: createErr } = await createWorker({
      name: form.name.trim(),
      phone: form.phone.trim(),
      password: form.password,
      workerRole: form.workerRole.trim(),
    });
    setBusy(false);
    if (createErr) {
      setError(createErr.message || 'Could not add staff member.');
      return;
    }
    setForm({ name: '', phone: '', password: '', workerRole: '' });
    closeAdd();
    onChange();
  };

  const remove = async (id) => {
    setListError('');
    const { error: delErr } = await supabase.from('profiles').delete().eq('id', id);
    if (delErr) {
      setListError(delErr.message || 'Could not remove worker.');
      return;
    }
    setConfirmDeleteId(null);
    onChange();
  };

  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const sheetStyle = {
    '--pop-dx': `${addOrigin ? Math.round(addOrigin.x - vw / 2) : 0}px`,
    '--pop-dy': `${addOrigin ? Math.round(addOrigin.y - vh / 2) : 40}px`,
  };

  return (
    <div>
      {/* Lavender-Indigo Header Box matching Worker Profile tab */}
      <section
        className="w-greeting-box"
        style={{ boxShadow: '0 12px 28px rgba(76, 67, 214, 0.2), inset 0 1px 0 rgba(255,255,255,0.24)' }}
      >
        <h1 className="w-greeting-title">Team</h1>
        <p className="w-greeting-sub w-num">
          {workers.length} {workers.length === 1 ? 'staff member' : 'staff members'}
        </p>
      </section>

      <div className="m-toolbar">
        <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--w-muted)' }}>
          Manage staff accounts
        </div>
        <button type="button" className="w-btn w-btn-primary w-btn-sm" onClick={openAdd}>
          <Plus size={16} />
          <span>Add staff</span>
        </button>
      </div>

      {listError && (
        <div
          role="alert"
          style={{
            marginBottom: 12,
            padding: '10px 14px',
            borderRadius: 12,
            background: 'var(--w-red-soft)',
            color: 'var(--w-red)',
            fontSize: 13.5,
            fontWeight: 700,
          }}
        >
          {listError}
        </div>
      )}

      {workers.length === 0 ? (
        <div className="w-card" style={{ textAlign: 'center', padding: '44px 20px' }}>
          <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>No staff yet</div>
          <div style={{ fontSize: 15, color: 'var(--w-muted)', fontWeight: 600 }}>
            Tap Add staff to create their login credentials.
          </div>
        </div>
      ) : (
        <div className="m-grid-2">
          {workers.map((w) => (
            <div key={w.id} className="w-card" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 999,
                  background: 'var(--w-tab-soft)',
                  color: 'var(--w-tab-accent)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 20,
                  fontWeight: 900,
                  flexShrink: 0,
                }}
              >
                {w.full_name?.[0] || 'E'}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 16.5, fontWeight: 900, color: 'var(--w-ink)' }}>
                  {w.full_name}
                </div>
                <div className="m-meta-line w-num">
                  {w.worker_role || 'Staff'} · {w.phone}
                </div>
              </div>

              {confirmDeleteId === w.id ? (
                <div className="m-confirm-bar">
                  <button
                    type="button"
                    className="w-btn w-btn-danger w-btn-sm"
                    onClick={() => remove(w.id)}
                  >
                    Remove
                  </button>
                  <button
                    type="button"
                    className="w-btn w-btn-subtle w-btn-sm"
                    onClick={() => setConfirmDeleteId(null)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="w-btn w-btn-danger w-btn-sm"
                  onClick={() => setConfirmDeleteId(w.id)}
                  aria-label={`Remove ${w.full_name}`}
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {showAdd && (
        <div
          className={`w-modal-backdrop ${addClosing ? 'closing' : ''}`}
          onClick={closeAdd}
          role="dialog"
          aria-modal="true"
          aria-label="Add staff member"
        >
          <form
            className={`w-modal-sheet ${addClosing ? 'closing' : ''}`}
            style={sheetStyle}
            onSubmit={add}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-modal-head">
              <div>
                <h2 className="w-modal-title">Add staff</h2>
                <div className="w-modal-sub">Create a phone login for your team member</div>
              </div>
              <button type="button" className="w-icon-btn" onClick={closeAdd} aria-label="Close">
                <X size={22} />
              </button>
            </div>

            <label className="w-label" htmlFor="worker-name">Full name</label>
            <input
              id="worker-name"
              className="w-input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Priya Sharma"
            />

            <div style={{ height: 12 }} />
            <div className="m-grid-2">
              <div>
                <label className="w-label" htmlFor="worker-phone">Phone (login ID)</label>
                <input
                  id="worker-phone"
                  className="w-input"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="9876543210"
                />
              </div>
              <div>
                <label className="w-label" htmlFor="worker-password">Password (min 6)</label>
                <input
                  id="worker-password"
                  type="password"
                  className="w-input"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="••••••"
                />
              </div>
            </div>

            <div style={{ height: 12 }} />
            <label className="w-label" htmlFor="worker-role">Role (optional)</label>
            <input
              id="worker-role"
              className="w-input"
              value={form.workerRole}
              onChange={(e) => setForm({ ...form, workerRole: e.target.value })}
              placeholder="e.g. Line cook"
            />

            {error && (
              <div style={{ color: 'var(--w-red)', fontSize: 13.5, fontWeight: 700, marginTop: 10 }}>
                {error}
              </div>
            )}

            <div style={{ display: 'flex', gap: 10, marginTop: 20, justifyContent: 'flex-end' }}>
              <button type="button" className="w-btn w-btn-subtle" onClick={closeAdd} disabled={busy}>
                Cancel
              </button>
              <button type="submit" className="w-btn w-btn-primary" disabled={busy}>
                <Check size={16} />
                <span>{busy ? 'Creating...' : 'Add staff'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
