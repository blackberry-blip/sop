import { useState, useEffect } from 'react';
import { X, Plus, MapPin, Check, Trash2, Building2 } from 'lucide-react';
import { createOutlet, deleteOutlet } from '../lib/outlets.js';

export default function OutletsModal({
  open,
  onClose,
  outlets = [],
  activeOutletId,
  onSelectOutlet,
  restaurantId,
  onChanged,
  origin,
}) {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [radius, setRadius] = useState('150');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
      setShowCreate(false);
      setErrorMsg('');
      setConfirmDeleteId(null);
      return;
    }
    if (!rendered) return;
    setClosing(true);
    const t = window.setTimeout(() => {
      setRendered(false);
      setClosing(false);
    }, 220);
    return () => window.clearTimeout(t);
  }, [open, rendered]);

  if (!rendered) return null;

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Enter an outlet name.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    const { data, error } = await createOutlet({
      restaurantId,
      name: name.trim(),
      address: address.trim(),
      radiusMeters: Number(radius) || 150,
    });
    setBusy(false);
    if (error) {
      setErrorMsg(error.message || 'Could not add outlet.');
      return;
    }
    setName('');
    setAddress('');
    setRadius('150');
    setShowCreate(false);
    if (onChanged) onChanged();
    if (data?.id && onSelectOutlet) onSelectOutlet(data.id);
  };

  const handleDelete = async (id) => {
    setBusy(true);
    await deleteOutlet(id);
    setBusy(false);
    setConfirmDeleteId(null);
    if (activeOutletId === id && onSelectOutlet) onSelectOutlet('all');
    if (onChanged) onChanged();
  };

  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const sheetStyle = {
    maxWidth: 460,
    '--pop-dx': `${origin ? Math.round(origin.x - vw / 2) : 0}px`,
    '--pop-dy': `${origin ? Math.round(origin.y - vh / 2) : 40}px`,
  };

  return (
    <div
      className={`w-modal-backdrop ${closing ? 'closing' : ''}`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Outlets"
    >
      <div
        className={`w-modal-sheet ${closing ? 'closing' : ''}`}
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-modal-head">
          <div>
            <h2 className="w-modal-title">Outlets</h2>
            <div className="w-modal-sub">Switch branches or add a new outlet</div>
          </div>
          <button type="button" className="w-icon-btn" onClick={onClose} aria-label="Close">
            <X size={22} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
          <button
            type="button"
            className="w-card"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '13px 16px',
              background: activeOutletId === 'all' ? '#ecfdf5' : 'rgba(255, 255, 255, 0.72)',
              borderColor: activeOutletId === 'all' ? '#16a34a' : 'rgba(20, 20, 20, 0.12)',
              cursor: 'pointer',
              boxShadow: 'none',
            }}
            onClick={() => {
              onSelectOutlet('all');
              onClose();
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 900, fontSize: 15.5 }}>
              <Building2 size={18} color={activeOutletId === 'all' ? '#16a34a' : '#141414'} />
              All outlets ({outlets.length})
            </span>
            {activeOutletId === 'all' && <Check size={18} color="#16a34a" strokeWidth={3} />}
          </button>

          {outlets.map((o) => {
            const active = activeOutletId === o.id;
            const hasGps = o.lat !== null && o.lat !== undefined && o.lng !== null && o.lng !== undefined;
            return (
              <div
                key={o.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '12px 14px',
                  borderRadius: 16,
                  background: active ? '#ecfdf5' : 'rgba(255, 255, 255, 0.72)',
                  border: `1.5px solid ${active ? '#16a34a' : 'rgba(20, 20, 20, 0.12)'}`,
                }}
              >
                <button
                  type="button"
                  style={{
                    flex: 1,
                    textAlign: 'left',
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                  onClick={() => {
                    onSelectOutlet(o.id);
                    onClose();
                  }}
                >
                  <div style={{ fontWeight: 900, fontSize: 15.5, color: 'var(--w-ink)' }}>{o.name}</div>
                  <div className="m-meta-line" style={{ marginTop: 2 }}>
                    {o.address || (o.is_primary ? 'Primary outlet' : 'Branch')} ·{' '}
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <MapPin size={11} />
                      {hasGps ? `${o.radius_meters || 150}m geofence` : 'No GPS set'}
                    </span>
                  </div>
                </button>
                {active && <Check size={18} color="#16a34a" strokeWidth={3} />}
                {!o.is_primary && outlets.length > 1 && (
                  confirmDeleteId === o.id ? (
                    <button
                      type="button"
                      className="w-btn w-btn-danger w-btn-sm"
                      disabled={busy}
                      onClick={() => handleDelete(o.id)}
                    >
                      Confirm
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="w-btn w-btn-danger w-btn-sm"
                      onClick={() => setConfirmDeleteId(o.id)}
                      aria-label={`Delete ${o.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  )
                )}
              </div>
            );
          })}
        </div>

        {showCreate ? (
          <form onSubmit={handleCreate} style={{ background: '#f8fafc', borderRadius: 16, padding: 14 }}>
            <label className="w-label" htmlFor="new-outlet-name">Outlet name</label>
            <input
              id="new-outlet-name"
              className="w-input"
              style={{ background: '#fff' }}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. City Mall Branch"
            />
            <div style={{ height: 10 }} />
            <div className="m-grid-2">
              <div>
                <label className="w-label" htmlFor="new-outlet-addr">Address (optional)</label>
                <input
                  id="new-outlet-addr"
                  className="w-input"
                  style={{ background: '#fff' }}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Street / area"
                />
              </div>
              <div>
                <label className="w-label" htmlFor="new-outlet-rad">GPS radius (m)</label>
                <input
                  id="new-outlet-rad"
                  type="number"
                  min="25"
                  className="w-input"
                  style={{ background: '#fff' }}
                  value={radius}
                  onChange={(e) => setRadius(e.target.value)}
                />
              </div>
            </div>
            {errorMsg && (
              <div style={{ color: 'var(--w-red)', fontSize: 13, fontWeight: 700, marginTop: 8 }}>
                {errorMsg}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 12, justifyContent: 'flex-end' }}>
              <button type="button" className="w-btn w-btn-subtle w-btn-sm" onClick={() => setShowCreate(false)}>
                Cancel
              </button>
              <button type="submit" className="w-btn w-btn-primary w-btn-sm" disabled={busy}>
                <Check size={15} />
                <span>{busy ? 'Adding...' : 'Add outlet'}</span>
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            className="w-btn w-btn-primary w-btn-full"
            onClick={() => setShowCreate(true)}
          >
            <Plus size={16} />
            <span>Add outlet</span>
          </button>
        )}
      </div>
    </div>
  );
}
