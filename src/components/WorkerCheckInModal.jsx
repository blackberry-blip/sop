import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { X, QrCode, MapPin, Check, Camera } from 'lucide-react';
import { todayKey } from '../lib/api.js';
import {
  verifyDailyQrInput,
  getCurrentPositionPromise,
  calculateDistanceMeters,
  recordAttendanceCheckIn,
} from '../lib/attendance.js';

export default function WorkerCheckInModal({
  open,
  onClose,
  outlets = [],
  restaurantId,
  workerId,
  alreadyCheckedIn,
  onCheckedIn,
  origin,
}) {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanning(false);
  };

  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
      setErrorMsg('');
      setSuccessMsg('');
      setCodeInput('');
      return;
    }
    stopCamera();
    if (!rendered) return;
    setClosing(true);
    const t = window.setTimeout(() => {
      setRendered(false);
      setClosing(false);
    }, 220);
    return () => window.clearTimeout(t);
  }, [open, rendered]);

  useEffect(() => {
    return () => stopCamera();
  }, []);

  if (!rendered) return null;

  const verifyAndCheckIn = async (rawValue) => {
    setBusy(true);
    setErrorMsg('');
    setSuccessMsg('');

    const dayKey = todayKey();
    const check = verifyDailyQrInput(rawValue, outlets, dayKey);
    if (!check.ok) {
      setBusy(false);
      setErrorMsg(check.error);
      return;
    }

    const matchedOutlet = check.outlet;
    const hasGeofence =
      matchedOutlet?.lat !== null &&
      matchedOutlet?.lat !== undefined &&
      matchedOutlet?.lng !== null &&
      matchedOutlet?.lng !== undefined;

    let lat = null;
    let lng = null;
    let distanceMeters = null;

    if (hasGeofence) {
      try {
        const pos = await getCurrentPositionPromise();
        lat = pos.lat;
        lng = pos.lng;
        distanceMeters = calculateDistanceMeters(pos.lat, pos.lng, matchedOutlet.lat, matchedOutlet.lng);
        const allowed = Number(matchedOutlet.radius_meters) || 150;
        if (distanceMeters > allowed) {
          setBusy(false);
          setErrorMsg(
            `You appear to be ${distanceMeters}m away from ${matchedOutlet.name}. Move within ${allowed}m to check in.`
          );
          return;
        }
      } catch (err) {
        setBusy(false);
        setErrorMsg(err.message || 'GPS verification failed.');
        return;
      }
    }

    const { error } = await recordAttendanceCheckIn({
      restaurantId,
      outletId: matchedOutlet?.id || null,
      workerId,
      dayKey,
      lat,
      lng,
      distanceMeters,
      method: check.method,
    });
    setBusy(false);
    if (error) {
      setErrorMsg(error.message || 'Could not record attendance.');
      return;
    }

    stopCamera();
    setSuccessMsg(
      distanceMeters !== null
        ? `Checked in at ${matchedOutlet?.name || 'outlet'} (${distanceMeters}m away).`
        : `Checked in at ${matchedOutlet?.name || 'outlet'}.`
    );
    if (onCheckedIn) onCheckedIn();
  };

  const scanFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState !== 4) {
      rafRef.current = requestAnimationFrame(scanFrame);
      return;
    }
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const result = jsQR(imageData.data, imageData.width, imageData.height);
    if (result?.data) {
      stopCamera();
      verifyAndCheckIn(result.data);
      return;
    }
    rafRef.current = requestAnimationFrame(scanFrame);
  };

  const startScanner = async () => {
    setErrorMsg('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Camera scanning is not available here. Enter today’s 6-digit code below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setScanning(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          rafRef.current = requestAnimationFrame(scanFrame);
        }
      }, 60);
    } catch {
      setErrorMsg('Could not open camera. You can enter today’s 6-digit code below.');
    }
  };

  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const sheetStyle = {
    maxWidth: 440,
    '--pop-dx': `${origin ? Math.round(origin.x - vw / 2) : 0}px`,
    '--pop-dy': `${origin ? Math.round(origin.y - vh / 2) : 40}px`,
  };

  return (
    <div
      className={`w-modal-backdrop ${closing ? 'closing' : ''}`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Daily QR check-in"
    >
      <div
        className={`w-modal-sheet ${closing ? 'closing' : ''}`}
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-modal-head">
          <div>
            <h2 className="w-modal-title">Check in</h2>
            <div className="w-modal-sub">Scan the live counter QR (refreshes every 10s)</div>
          </div>
          <button type="button" className="w-icon-btn" onClick={onClose} aria-label="Close">
            <X size={22} />
          </button>
        </div>

        {alreadyCheckedIn && !successMsg ? (
          <div
            style={{
              background: '#ecfdf5',
              borderRadius: 18,
              padding: 20,
              textAlign: 'center',
              color: '#0b5d40',
            }}
          >
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 999,
                background: '#0f8a5f',
                color: '#fff',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 10,
              }}
            >
              <Check size={26} strokeWidth={3} />
            </div>
            <div style={{ fontSize: 18, fontWeight: 900 }}>Already checked in today</div>
            <div style={{ fontSize: 14, fontWeight: 700, marginTop: 4 }}>
              Your attendance for today is verified.
            </div>
          </div>
        ) : successMsg ? (
          <div
            style={{
              background: '#ecfdf5',
              borderRadius: 18,
              padding: 20,
              textAlign: 'center',
              color: '#0b5d40',
            }}
          >
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 999,
                background: '#0f8a5f',
                color: '#fff',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 10,
              }}
            >
              <Check size={26} strokeWidth={3} />
            </div>
            <div style={{ fontSize: 18, fontWeight: 900 }}>Attendance verified</div>
            <div style={{ fontSize: 14, fontWeight: 700, marginTop: 4 }}>{successMsg}</div>
          </div>
        ) : (
          <>
            {scanning ? (
              <div style={{ marginBottom: 14 }}>
                <div style={{ borderRadius: 18, overflow: 'hidden', background: '#000', position: 'relative', minHeight: 240 }}>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    style={{ width: '100%', display: 'block', objectFit: 'cover' }}
                  />
                  <canvas ref={canvasRef} style={{ display: 'none' }} />
                </div>
                <button
                  type="button"
                  className="w-btn w-btn-subtle w-btn-full"
                  style={{ marginTop: 10 }}
                  onClick={stopCamera}
                >
                  Stop camera
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="w-btn w-btn-green w-btn-full"
                style={{ marginBottom: 14 }}
                onClick={startScanner}
                disabled={busy}
              >
                <Camera size={18} />
                <span>Scan live QR code</span>
              </button>
            )}

            <div style={{ textAlign: 'center', fontSize: 13, fontWeight: 800, color: 'var(--w-muted)', marginBottom: 10 }}>
              or enter the live 6-digit backup code
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="w-input w-num"
                style={{
                  textAlign: 'center',
                  letterSpacing: '0.2em',
                  fontSize: 20,
                  background: '#f8fafc',
                }}
                inputMode="numeric"
                maxLength={6}
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
              />
              <button
                type="button"
                className="w-btn w-btn-primary"
                disabled={busy || codeInput.length !== 6}
                onClick={() => verifyAndCheckIn(codeInput)}
              >
                <QrCode size={17} />
                <span>{busy ? 'Checking...' : 'Verify'}</span>
              </button>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                marginTop: 12,
                fontSize: 12.5,
                fontWeight: 700,
                color: 'var(--w-muted)',
              }}
            >
              <MapPin size={14} />
              <span>GPS is checked automatically if this outlet has a geofence set.</span>
            </div>

            {errorMsg && (
              <div
                role="alert"
                style={{
                  marginTop: 12,
                  padding: '10px 14px',
                  borderRadius: 12,
                  background: 'var(--w-red-soft)',
                  color: 'var(--w-red)',
                  fontSize: 13.5,
                  fontWeight: 700,
                }}
              >
                {errorMsg}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
