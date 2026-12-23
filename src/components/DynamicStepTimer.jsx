import { useEffect, useState } from 'react';
import { Play, Pause, RotateCcw, Check, Clock } from 'lucide-react';

function formatSecs(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export default function DynamicStepTimer({
  durationSec = 60,
  elapsedSec = 0,
  timerDone = false,
  disabled = false,
  onProgress,
  onComplete,
}) {
  const target = Math.max(10, Math.floor(Number(durationSec) || 60));
  const [elapsed, setElapsed] = useState(Number(elapsedSec) || 0);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    setElapsed(Number(elapsedSec) || 0);
  }, [elapsedSec]);

  useEffect(() => {
    if (!running || disabled || timerDone) return;
    const id = window.setInterval(() => {
      setElapsed((prev) => {
        const next = prev + 1;
        if (next >= target) {
          window.clearInterval(id);
          setRunning(false);
          if (onComplete) onComplete(target);
          return target;
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, disabled, timerDone, target, onComplete]);

  const toggle = () => {
    if (disabled || timerDone) return;
    if (running) {
      setRunning(false);
      if (onProgress) onProgress(elapsed);
    } else {
      setRunning(true);
    }
  };

  const reset = () => {
    setRunning(false);
    setElapsed(0);
    if (onProgress) onProgress(0);
  };

  const remaining = Math.max(0, target - elapsed);
  const pct = Math.min(100, Math.round((elapsed / target) * 100));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 800, color: timerDone ? '#065f46' : 'var(--w-tab-accent)' }}>
          {timerDone ? <Check size={15} strokeWidth={3} /> : <Clock size={15} />}
          <span className="w-num" style={{ fontSize: 18, fontWeight: 900 }}>
            {timerDone ? `${formatSecs(target)} done` : formatSecs(remaining)}
          </span>
        </span>
        {!disabled && !timerDone && (
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="w-btn w-btn-primary w-btn-sm"
              style={{ minHeight: 34, padding: '0 12px' }}
              onClick={toggle}
            >
              {running ? <Pause size={14} /> : <Play size={14} />}
              <span>{running ? 'Pause' : elapsed > 0 ? 'Resume' : 'Start'}</span>
            </button>
            {elapsed > 0 && (
              <button
                type="button"
                className="w-btn w-btn-subtle w-btn-sm"
                style={{ minHeight: 34, padding: '0 10px' }}
                onClick={reset}
                aria-label="Reset timer"
              >
                <RotateCcw size={13} />
              </button>
            )}
          </div>
        )}
      </div>
      <div className="w-progress" style={{ height: 6 }}>
        <div
          className="w-progress-fill"
          style={{ width: `${timerDone ? 100 : pct}%`, background: timerDone ? '#16a34a' : undefined }}
        />
      </div>
    </div>
  );
}
