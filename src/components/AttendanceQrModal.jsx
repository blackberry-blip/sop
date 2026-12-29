import { useOutletQr } from '../lib/useOutletQr.js';
import { useEffect, useState, useMemo } from 'react';
import QRCode from 'qrcode';
import { X, MapPin, Check, RefreshCw, Crosshair, Copy, ExternalLink, Link2 } from 'lucide-react';
import { todayKey } from '../lib/api.js';
import {
  QR_ROTATION_SECONDS,
  getRotationSlot,
  getSecondsUntilNextRotation,
  getCurrentPositionPromise,
  listAttendanceLogs,
  ATTENDANCE_CHANGED_EVENT,
} from '../lib/attendance.js';
import { updateOutlet } from '../lib/outlets.js';

export default function AttendanceQrModal({
  open,
  onClose,
  outlet,
  restaurantName = '',
  workers = [],
  restaurantId,
  onOutletUpdated,
  origin,
}) {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const [qrUrl, setQrUrl] = useState('');
  const [logs, setLogs] = useState([]);
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [radius, setRadius] = useState('150');
  const [gpsBusy, setGpsBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [tick, setTick] = useState(() => Date.now());
  const [linkCopied, setLinkCopied] = useState(false);

  const today = useMemo(() => todayKey(), [tick]);
  const slot = getRotationSlot(tick);
  const secondsLeft = getSecondsUntilNextRotation(tick);
  const outletId = outlet?.id || 'main';
  const { code6, qrPayload, displayKey } = useOutletQr(outletId);

  const publicQrUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams();
    if (outlet?.name) params.set('name', outlet.name);
    if (restaurantName) params.set('org', restaurantName);
    if (displayKey) params.set('key', displayKey);
    const qs = params.toString();
    return `${window.location.origin}/qr/${encodeURIComponent(outletId)}${qs ? `?${qs}` : ''}`;
  }, [outletId, outlet?.name, restaurantName, displayKey]);

  const copyPublicLink = async () => {
    if (!publicQrUrl) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(publicQrUrl);
      } else {
        const ta = document.createElement('textarea');
        ta.value = publicQrUrl;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2200);
    } catch {
      setErrorMsg('Could not copy link automatically. Select and copy the URL below.');
    }
  };

  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
      setTick(Date.now());
      setLat(outlet?.lat !== null && outlet?.lat !== undefined ? String(outlet.lat) : '');
      setLng(outlet?.lng !== null && outlet?.lng !== undefined ? String(outlet.lng) : '');
      setRadius(String(outlet?.radius_meters || 150));
      setStatusMsg('');
      setErrorMsg('');
      return;
    }
    if (!rendered) return;
    setClosing(true);
    const t = window.setTimeout(() => {
      setRendered(false);
      setClosing(false);
    }, 220);
    return () => window.clearTimeout(t);
  }, [open, rendered, outlet]);

  // Rotate QR & backup code automatically every 10 seconds while open
  useEffect(() => {
    if (!open) return;
    const interval = window.setInterval(() => setTick(Date.now()), 500);
    return () => window.clearInterval(interval);
  }, [open]);

  // Regenerate QR image whenever the 10-second rotation payload changes
  useEffect(() => {
    if (!open) return;
    QRCode.toDataURL(qrPayload, {
      width: 280,
      margin: 2,
      color: { dark: '#0f1c18', light: '#ffffff' },
    })
      .then((url) => setQrUrl(url))
      .catch(() => setQrUrl(''));
  }, [open, qrPayload]);

  // Load and auto-refresh today's checked-in list
  useEffect(() => {
    if (!open) return;
    const loadLogs = () => {
      listAttendanceLogs({ restaurantId, dayKey: today }).then(({ data }) => {
        setLogs((data || []).filter((l) => !outlet?.id || !l.outlet_id || l.outlet_id === outlet.id));
      });
    };
    loadLogs();
    const onChanged = () => {
      loadLogs();
      setTick(Date.now());
    };
    const onStorage = (e) => {
      if (
        e?.key === 'sop_fast_attendance_logs_v1' ||
        e?.key === 'sop_fast_attendance_checkouts_v1' ||
        e?.key === 'sop_fast_staff_work_hours_v1'
      ) {
        onChanged();
      }
    };
    window.addEventListener(ATTENDANCE_CHANGED_EVENT, onChanged);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ATTENDANCE_CHANGED_EVENT, onChanged);
      window.removeEventListener('storage', onStorage);
    };
  }, [open, restaurantId, today, outlet?.id]);

  if (!rendered) return null;

  const useCurrentLocation = async () => {
    setGpsBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const pos = await getCurrentPositionPromise();
      setLat(pos.lat.toFixed(6));
      setLng(pos.lng.toFixed(6));
      setStatusMsg(`Detected (±${pos.accuracy}m). Tap Save location to apply.`);
    } catch (err) {
      setErrorMsg(err.message || 'Could not detect location.');
    }
    setGpsBusy(false);
  };

  const saveGeofence = async () => {
    if (!outlet?.id) return;
    setSaving(true);
    setErrorMsg('');
    setStatusMsg('');
    const { error } = await updateOutlet(outlet.id, {
      lat: lat.trim() === '' ? null : Number(lat),
      lng: lng.trim() === '' ? null : Number(lng),
      radius_meters: Number(radius) || 150,
    });
    setSaving(false);
    if (error) {
      setErrorMsg(error.message || 'Could not save location.');
      return;
    }
    setStatusMsg('Geofence saved.');
    if (onOutletUpdated) onOutletUpdated();
  };

  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const sheetStyle = {
    maxWidth: 500,
    '--pop-dx': `${origin ? Math.round(origin.x - vw / 2) : 0}px`,
    '--pop-dy': `${origin ? Math.round(origin.y - vh / 2) : 40}px`,
  };

  return (
    <div
      className={`w-modal-backdrop ${closing ? 'closing' : ''}`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Attendance QR and geofence"
    >
      <div
        className={`w-modal-sheet ${closing ? 'closing' : ''}`}
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-modal-head">
          <div>
            <h2 className="w-modal-title">Attendance QR</h2>
            <div className="w-modal-sub">
              {outlet?.name || 'Main outlet'} · auto-rotates every {QR_ROTATION_SECONDS}s
            </div>
          </div>
          <button type="button" className="w-icon-btn" onClick={onClose} aria-label="Close">
            <X size={22} />
          </button>
        </div>

        {/* Live 10-Second Rotating QR Code */}
        <div
          style={{
            background: '#f8fafc',
            borderRadius: 20,
            padding: 18,
            textAlign: 'center',
            marginBottom: 16,
          }}
        >
          {qrUrl ? (
            <img
              src={qrUrl}
              alt="Live rotating attendance QR code"
              style={{
                width: 210,
                height: 210,
                borderRadius: 14,
                display: 'block',
                margin: '0 auto',
                background: '#fff',
              }}
            />
          ) : (
            <div style={{ height: 210, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--w-muted)' }}>
              <RefreshCw size={22} />
            </div>
          )}

          <div
            style={{
              width: 210,
              height: 6,
              borderRadius: 999,
              background: '#e2e8f0',
              margin: '12px auto 0',
              overflow: 'hidden',
            }}
            aria-hidden="true"
          >
            <div
              style={{
                height: '100%',
                width: `${(secondsLeft / QR_ROTATION_SECONDS) * 100}%`,
                background: secondsLeft <= 3 ? '#dc2626' : 'var(--w-tab-accent)',
                borderRadius: 999,
                transition: 'width 0.45s linear, background-color 0.25s ease',
              }}
            />
          </div>
          <div
            className="w-num"
            style={{
              fontSize: 12.5,
              fontWeight: 800,
              color: secondsLeft <= 3 ? '#dc2626' : 'var(--w-tab-accent)',
              marginTop: 6,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <RefreshCw size={12} />
            <span>New QR & code in {secondsLeft}s</span>
          </div>

          <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--w-muted)', marginTop: 10 }}>
            Backup code (changes every {QR_ROTATION_SECONDS}s)
          </div>
          <div
            className="w-num"
            style={{
              fontSize: 28,
              fontWeight: 900,
              letterSpacing: '0.18em',
              color: 'var(--w-ink)',
              marginTop: 2,
            }}
          >
            {code6}
          </div>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--w-muted)', marginTop: 4 }}>
            Show this at the counter. Screenshots expire automatically.
          </div>
        </div>

        {/* Public Kiosk Display Link */}
        <div className="m-qr-link-card">
          <div className="m-qr-link-head">
            <Link2 size={15} color="var(--w-tab-accent)" />
            <span>Public display link for shop devices</span>
          </div>
          <p className="m-qr-link-desc">
            Open this link on any counter tablet or phone and tap <strong>Install QR App</strong> to
            save it as a dedicated app that opens straight to this QR — no login required.
          </p>
          <div className="m-qr-link-row">
            <input
              type="text"
              readOnly
              value={publicQrUrl}
              onFocus={(e) => e.target.select()}
              className="m-qr-link-input"
              aria-label="Public attendance QR display URL"
            />
            <button
              type="button"
              className="w-btn w-btn-subtle w-btn-sm"
              onClick={copyPublicLink}
            >
              {linkCopied ? <Check size={14} color="#065f46" /> : <Copy size={14} />}
              <span>{linkCopied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <a
            href={publicQrUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-btn w-btn-primary w-btn-sm w-btn-full"
            style={{ marginTop: 10, textDecoration: 'none' }}
          >
            <ExternalLink size={14} />
            <span>Open public QR display</span>
          </a>
        </div>

        {/* GPS Geofence Settings */}
        <div style={{ background: '#f8fafc', borderRadius: 18, padding: 14, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 900, fontSize: 15 }}>
              <MapPin size={16} color="var(--w-tab-accent)" />
              GPS geofence
            </span>
            <button
              type="button"
              className="w-btn w-btn-subtle w-btn-sm"
              onClick={useCurrentLocation}
              disabled={gpsBusy}
            >
              <Crosshair size={14} />
              <span>{gpsBusy ? 'Locating...' : 'Use current location'}</span>
            </button>
          </div>

          <div className="m-grid-2">
            <div>
              <label className="w-label" htmlFor="geo-lat">Latitude</label>
              <input
                id="geo-lat"
                className="w-input"
                style={{ minHeight: 42, fontSize: 14, background: '#fff' }}
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                placeholder="e.g. 8.524139"
              />
            </div>
            <div>
              <label className="w-label" htmlFor="geo-lng">Longitude</label>
              <input
                id="geo-lng"
                className="w-input"
                style={{ minHeight: 42, fontSize: 14, background: '#fff' }}
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                placeholder="e.g. 76.936638"
              />
            </div>
          </div>

          <div style={{ marginTop: 10, display: 'flex', gap: 10, alignItems: 'flex-end' }}>
            <div style={{ flex: 1 }}>
              <label className="w-label" htmlFor="geo-radius">Allowed radius (meters)</label>
              <input
                id="geo-radius"
                type="number"
                min="25"
                max="2000"
                className="w-input"
                style={{ minHeight: 42, fontSize: 14, background: '#fff' }}
                value={radius}
                onChange={(e) => setRadius(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="w-btn w-btn-primary w-btn-sm"
              style={{ minHeight: 42 }}
              onClick={saveGeofence}
              disabled={saving}
            >
              <Check size={15} />
              <span>{saving ? 'Saving...' : 'Save'}</span>
            </button>
          </div>

          {errorMsg && (
            <div style={{ color: 'var(--w-red)', fontSize: 13, fontWeight: 700, marginTop: 8 }}>
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div style={{ color: 'var(--w-green-ink)', fontSize: 13, fontWeight: 800, marginTop: 8 }}>
              {statusMsg}
            </div>
          )}
        </div>

        {/* Verified Check-ins Today */}
        <div>
          <div style={{ fontSize: 14, fontWeight: 900, color: 'var(--w-muted)', marginBottom: 8 }}>
            Checked in today ({logs.length})
          </div>
          {logs.length === 0 ? (
            <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--w-muted)', padding: '8px 0' }}>
              No QR check-ins logged today yet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {logs.map((l) => {
                const w = workers.find((x) => x.id === l.worker_id);
                return (
                  <div
                    key={l.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                      borderRadius: 12,
                      background: 'rgba(255, 255, 255, 0.86)',
                      border: '1px solid rgba(20, 20, 20, 0.1)',
                      fontSize: 14,
                      fontWeight: 700,
                    }}
                  >
                    <span>{w?.full_name || 'Staff member'}</span>
                    <span className="w-num" style={{ fontSize: 12.5, color: '#065f46' }}>
                      {new Date(l.checked_in_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                      {l.distance_meters !== null && l.distance_meters !== undefined ? ` · ${l.distance_meters}m` : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
