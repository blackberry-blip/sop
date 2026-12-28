import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { X, Check, CameraOff } from 'lucide-react';
import { todayKey } from '../lib/api.js';
import {
  verifyDailyQrInput,
  getCurrentPositionPromise,
  calculateDistanceMeters,
  recordAttendanceCheckIn,
  recordAttendanceCheckOut,
} from '../lib/attendance.js';
import { recordLunchReturn } from '../lib/lunchBreak.js';

export default function WorkerCheckInModal({
  open,
  onClose,
  outlets = [],
  restaurantId,
  workerId,
  alreadyCheckedIn,
  onCheckedIn,
  mode = 'checkin',
  existingLog = null,
  onCheckedOut,
  onLunchReturned,
  origin,
}) {
  const isCheckout = mode === 'checkout';
  const isLunchReturn = mode === 'lunch_return';
  const alreadyDone = isLunchReturn
    ? Boolean(existingLog?.lunch_returned_at)
    : isCheckout
    ? Boolean(existingLog?.checked_out_at)
    : Boolean(alreadyCheckedIn);

  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraFailed, setCameraFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [verified, setVerified] = useState(false);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const verifyingRef = useRef(false);
  const scanPausedUntilRef = useRef(0);
  const autoCloseTimerRef = useRef(null);
  const openRef = useRef(open);
  openRef.current = open;
  const alreadyDoneRef = useRef(alreadyDone);
  alreadyDoneRef.current = alreadyDone;
  const wasOpenRef = useRef(false);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  }, []);

  const verifyAndCheckIn = useCallback(
    async (rawValue, { fromCamera = false } = {}) => {
      if (verifyingRef.current) return;
      verifyingRef.current = true;
      setBusy(true);
      setErrorMsg('');

      const dayKey = todayKey();
      const check = await verifyDailyQrInput(rawValue, outlets);
      if (!check.ok) {
        verifyingRef.current = false;
        setBusy(false);
        setErrorMsg(check.error || 'Invalid code');
        if (fromCamera) {
          scanPausedUntilRef.current = Date.now() + 1200;
        }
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
            verifyingRef.current = false;
            setBusy(false);
            setErrorMsg(`${distanceMeters}m away`);
            if (fromCamera) {
              scanPausedUntilRef.current = Date.now() + 1500;
            }
            return;
          }
        } catch (err) {
          verifyingRef.current = false;
          setBusy(false);
          setErrorMsg(err.message || 'Location required');
          if (fromCamera) {
            scanPausedUntilRef.current = Date.now() + 1500;
          }
          return;
        }
      }

      if (isLunchReturn) {
        const { data, error } = await recordLunchReturn({
          log: existingLog,
          workerId,
          dayKey,
        });

        if (error) {
          verifyingRef.current = false;
          setBusy(false);
          setErrorMsg(error.message || 'Could not log lunch return');
          if (fromCamera) {
            scanPausedUntilRef.current = Date.now() + 1200;
          }
          return;
        }

        stopCamera();
        setBusy(false);
        setVerified(true);
        verifyingRef.current = false;
        if (onLunchReturned) onLunchReturned(data);

        if (autoCloseTimerRef.current) window.clearTimeout(autoCloseTimerRef.current);
        autoCloseTimerRef.current = window.setTimeout(() => {
          autoCloseTimerRef.current = null;
          if (onClose) onClose(true);
        }, 650);
        return;
      }

      if (isCheckout) {
        const { data, error } = await recordAttendanceCheckOut({
          log: existingLog,
          workerId,
          dayKey,
        });

        if (error) {
          verifyingRef.current = false;
          setBusy(false);
          setErrorMsg(error.message || 'Check-out failed');
          if (fromCamera) {
            scanPausedUntilRef.current = Date.now() + 1200;
          }
          return;
        }

        stopCamera();
        setBusy(false);
        setVerified(true);
        verifyingRef.current = false;
        if (onCheckedOut) onCheckedOut(data);

        if (autoCloseTimerRef.current) window.clearTimeout(autoCloseTimerRef.current);
        autoCloseTimerRef.current = window.setTimeout(() => {
          autoCloseTimerRef.current = null;
          if (onClose) onClose(true);
        }, 650);
        return;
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
        code: rawValue,
      });

      if (error) {
        verifyingRef.current = false;
        setBusy(false);
        setErrorMsg(error.message || 'Check-in failed');
        if (fromCamera) {
          scanPausedUntilRef.current = Date.now() + 1200;
        }
        return;
      }

      stopCamera();
      setBusy(false);
      setVerified(true);
      verifyingRef.current = false;
      if (onCheckedIn) onCheckedIn(true);

      if (autoCloseTimerRef.current) window.clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = window.setTimeout(() => {
        autoCloseTimerRef.current = null;
        if (onClose) onClose(true);
      }, 650);
    },
    [outlets, restaurantId, workerId, isCheckout, isLunchReturn, existingLog, onCheckedIn, onCheckedOut, onLunchReturned, onClose, stopCamera]
  );

  const scanFrame = useCallback(() => {
    if (!openRef.current || !streamRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2 || !video.videoWidth) {
      rafRef.current = requestAnimationFrame(scanFrame);
      return;
    }
    if (!verifyingRef.current && Date.now() >= scanPausedUntilRef.current) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const result = jsQR(imageData.data, imageData.width, imageData.height);
      if (result?.data) {
        verifyAndCheckIn(result.data, { fromCamera: true });
      }
    }
    rafRef.current = requestAnimationFrame(scanFrame);
  }, [verifyAndCheckIn]);

  const startScanner = useCallback(async () => {
    setCameraFailed(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraFailed(true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      if (!openRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      setCameraReady(true);
      const attach = () => {
        if (!openRef.current || !streamRef.current) return;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          rafRef.current = requestAnimationFrame(scanFrame);
        } else {
          window.setTimeout(attach, 40);
        }
      };
      attach();
    } catch {
      if (openRef.current) {
        setCameraFailed(true);
      }
    }
  }, [scanFrame]);

  useEffect(() => {
    if (open) {
      if (!wasOpenRef.current) {
        wasOpenRef.current = true;
        if (autoCloseTimerRef.current) {
          window.clearTimeout(autoCloseTimerRef.current);
          autoCloseTimerRef.current = null;
        }
        verifyingRef.current = false;
        scanPausedUntilRef.current = 0;
        setRendered(true);
        setClosing(false);
        setErrorMsg('');
        setVerified(false);
        setCodeInput('');
        setBusy(false);
        if (!alreadyDoneRef.current) {
          startScanner();
        }
      }
      return;
    }
    wasOpenRef.current = false;
    stopCamera();
    if (autoCloseTimerRef.current) {
      window.clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }
    if (!rendered) return;
    setClosing(true);
    const t = window.setTimeout(() => {
      setRendered(false);
      setClosing(false);
    }, 220);
    return () => window.clearTimeout(t);
  }, [open, rendered, startScanner, stopCamera]);

  useEffect(() => {
    return () => {
      stopCamera();
      if (autoCloseTimerRef.current) window.clearTimeout(autoCloseTimerRef.current);
    };
  }, [stopCamera]);

  if (!rendered) return null;

  const handleCodeChange = (e) => {
    const next = e.target.value.replace(/\D/g, '').slice(0, 6);
    setCodeInput(next);
    if (errorMsg) setErrorMsg('');
    if (next.length === 6) {
      verifyAndCheckIn(next, { fromCamera: false });
    }
  };

  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const sheetStyle = {
    maxWidth: 340,
    '--pop-dx': `${origin ? Math.round(origin.x - vw / 2) : 0}px`,
    '--pop-dy': `${origin ? Math.round(origin.y - vh / 2) : 40}px`,
  };

  const showDone = verified || alreadyDone;

  return (
    <div
      className={`w-modal-backdrop ${closing ? 'closing' : ''}`}
      onClick={() => onClose && onClose(false)}
      role="dialog"
      aria-modal="true"
      aria-label={isLunchReturn ? 'Scan QR to return from lunch' : isCheckout ? 'QR check-out' : 'QR check-in'}
    >
      <div
        className={`w-modal-sheet w-checkin-modal-sheet ${closing ? 'closing' : ''}`}
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="w-icon-btn w-checkin-close-btn"
          onClick={() => onClose && onClose(false)}
          aria-label="Close"
        >
          <X size={20} />
        </button>

        {showDone ? (
          <div className="w-checkin-done-state">
            <div className="w-checkin-done-circle">
              <Check size={28} strokeWidth={3} />
            </div>
            <div className="w-checkin-done-label">
              {isLunchReturn ? 'Back from lunch' : isCheckout ? 'Checked out' : 'Checked in'}
            </div>
          </div>
        ) : (
          <div className="w-checkin-minimal">
            <div className="w-qr-viewfinder">
              {cameraFailed ? (
                <div className="w-qr-camera-fallback">
                  <CameraOff size={32} strokeWidth={1.8} />
                </div>
              ) : (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`w-qr-video ${cameraReady ? 'is-ready' : ''}`}
                  />
                  <canvas ref={canvasRef} style={{ display: 'none' }} />
                  <div className="w-qr-frame" aria-hidden="true" />
                </>
              )}
            </div>

            <input
              type="text"
              className={`w-qr-code-input w-num ${errorMsg ? 'has-error' : ''}`}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={codeInput}
              onChange={handleCodeChange}
              placeholder="000000"
              aria-label="6-digit code"
              disabled={busy}
            />

            {errorMsg && (
              <div className="w-qr-error" role="alert">
                {errorMsg}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
