import { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

const INTRO_TASKS = [
  { id: 't1', label: 'Opening checklist', time: '09:30' },
  { id: 't2', label: 'Photo proof verified', time: '11:00' },
  { id: 't3', label: 'Closing cash counted', time: '22:30' },
];

// Play a crisp wooden "tung" percussive tone when a task line pops in
function playTung(ctx, freq, startOffset = 0) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq * 1.18, now);
  osc.frequency.exponentialRampToValueAtTime(freq, now + 0.045);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.24, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.26);
}

// Play a bright, crisp tick sound when a task is marked done
function playTick(ctx, freq, startOffset = 0) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(freq * 1.25, now + 0.04);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.16, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.16);
}

// Play a warm resolving chord when all tasks combine into the tick logo
function playLogoChord(ctx, startOffset = 0) {
  const now = ctx.currentTime + startOffset;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = idx === 0 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, now + idx * 0.028);

    const peak = idx === 3 ? 0.12 : 0.085;
    gain.gain.setValueAtTime(0.0001, now + idx * 0.028);
    gain.gain.linearRampToValueAtTime(peak, now + idx * 0.028 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.028 + 0.72);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + idx * 0.028);
    osc.stop(now + idx * 0.028 + 0.75);
  });
}

// Plays once per scope per full page load (won't replay on internal tab/route switches)
const playedScopes = new Set();

export default function OpeningSplash({
  brandName = 'Churmuri Task',
  scope = 'landing',
  onDone,
}) {
  const [shouldRender, setShouldRender] = useState(() => !playedScopes.has(scope));
  const [visibleCount, setVisibleCount] = useState(0);
  const [checkedCount, setCheckedCount] = useState(0);
  const [phase, setPhase] = useState('list'); // 'list' | 'merge' | 'exit'
  const [muted, setMuted] = useState(false);
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState(false);

  const audioCtxRef = useRef(null);
  const mutedRef = useRef(false);
  const timersRef = useRef([]);
  const finishedRef = useRef(false);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  const getAudioCtx = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current
          .resume()
          .then(() => {
            if (audioCtxRef.current?.state === 'running') {
              setNeedsAudioUnlock(false);
            }
          })
          .catch(() => {});
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  const triggerSound = useCallback(
    (fn) => {
      if (mutedRef.current) return;
      const ctx = getAudioCtx();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        setNeedsAudioUnlock(true);
        return;
      }
      try {
        fn(ctx);
      } catch {
        // ignore audio errors
      }
    },
    [getAudioCtx]
  );

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    clearTimers();
    playedScopes.add(scope);
    setPhase('exit');
    const doneId = window.setTimeout(() => {
      setShouldRender(false);
      onDone?.();
    }, 520);
    timersRef.current.push(doneId);
  }, [onDone, scope]);

  const runSequence = useCallback(() => {
    clearTimers();
    finishedRef.current = false;
    setVisibleCount(0);
    setCheckedCount(0);
    setPhase('list');

    const schedule = (ms, cb) => {
      const id = window.setTimeout(cb, ms);
      timersRef.current.push(id);
    };

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (reduced) {
      setVisibleCount(3);
      setCheckedCount(3);
      setPhase('merge');
      schedule(900, finish);
      return;
    }

    // Beat 1: Task lines pop in — TUNG, TUNG, TUNG
    schedule(180, () => {
      setVisibleCount(1);
      triggerSound((ctx) => playTung(ctx, 261.63));
    });
    schedule(520, () => {
      setVisibleCount(2);
      triggerSound((ctx) => playTung(ctx, 329.63));
    });
    schedule(860, () => {
      setVisibleCount(3);
      triggerSound((ctx) => playTung(ctx, 392.0));
    });

    // Beat 2: Mark each task done — TICK, TICK, TICK
    schedule(1320, () => {
      setCheckedCount(1);
      triggerSound((ctx) => playTick(ctx, 523.25));
    });
    schedule(1580, () => {
      setCheckedCount(2);
      triggerSound((ctx) => playTick(ctx, 659.25));
    });
    schedule(1840, () => {
      setCheckedCount(3);
      triggerSound((ctx) => playTick(ctx, 783.99));
    });

    // Beat 3: Combine everything smoothly into the Churmuri tick logo
    schedule(2220, () => {
      setPhase('merge');
      triggerSound((ctx) => playLogoChord(ctx));
    });

    // Beat 4: Reveal website
    schedule(3300, finish);
  }, [finish, triggerSound]);

  useEffect(() => {
    if (!shouldRender) return undefined;
    // Try initializing AudioContext early (browsers may suspend until gesture)
    const ctx = getAudioCtx();
    if (ctx && ctx.state === 'suspended') {
      setNeedsAudioUnlock(true);
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    runSequence();

    const onKeyDown = (e) => {
      if (e.key === 'Escape') finish();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      clearTimers();
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [finish, getAudioCtx, runSequence, shouldRender]);

  const handleToggleSound = (e) => {
    e.stopPropagation();
    if (muted) {
      setMuted(false);
      mutedRef.current = false;
      const ctx = getAudioCtx();
      if (ctx) {
        ctx.resume().then(() => {
          setNeedsAudioUnlock(false);
          runSequence();
        }).catch(() => {});
      }
    } else if (needsAudioUnlock) {
      const ctx = getAudioCtx();
      if (ctx) {
        ctx.resume().then(() => {
          setNeedsAudioUnlock(false);
          runSequence();
        }).catch(() => {});
      }
    } else {
      setMuted(true);
    }
  };

  if (!shouldRender) return null;

  return (
    <div
      className={`os-overlay is-${phase}`}
      role="dialog"
      aria-label={`${brandName} opening animation`}
      onClick={() => {
        if (needsAudioUnlock && !muted) {
          const ctx = getAudioCtx();
          ctx?.resume?.().then(() => setNeedsAudioUnlock(false)).catch(() => {});
        }
      }}
    >
      <div className="os-top-actions">
        <button
          type="button"
          className="os-action-btn"
          onClick={handleToggleSound}
          aria-label={muted ? 'Unmute opening sound' : needsAudioUnlock ? 'Enable sound and replay' : 'Mute opening sound'}
        >
          {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          <span>{muted ? 'Muted' : needsAudioUnlock ? 'Tap for sound' : 'Sound on'}</span>
        </button>
        <button
          type="button"
          className="os-action-btn is-skip"
          onClick={(e) => {
            e.stopPropagation();
            finish();
          }}
        >
          Skip
        </button>
      </div>

      <div className="os-stage">
        {/* Phase 1 & 2: Task lines popping in and getting marked done */}
        <div className={`os-list ${phase === 'merge' || phase === 'exit' ? 'is-merging' : ''}`}>
          {INTRO_TASKS.map((task, idx) => {
            const isShown = idx < visibleCount;
            const isDone = idx < checkedCount;
            return (
              <div
                key={task.id}
                className={`os-task ${isShown ? 'is-shown' : ''} ${isDone ? 'is-done' : ''}`}
                style={{ '--os-idx': idx }}
              >
                <span className="os-checkbox" aria-hidden="true">
                  <svg viewBox="0 0 24 24" className="os-check-svg">
                    <path d="M5 12.5L9.8 17.2L19 7" />
                  </svg>
                </span>
                <span className="os-task-label">{task.label}</span>
                <span className="os-task-time">{task.time}</span>
              </div>
            );
          })}
        </div>

        {/* Phase 3: Combined Churmuri Task tick logo */}
        <div className={`os-logo-wrap ${phase === 'merge' || phase === 'exit' ? 'is-active' : ''}`}>
          <div className="os-logo-badge">
            <svg viewBox="0 0 512 512" className="os-logo-svg" aria-hidden="true">
              <path
                className="os-logo-tick"
                d="M148 266L222 340L368 178"
              />
            </svg>
          </div>
          <div className="os-logo-wordmark">{brandName}</div>
        </div>
      </div>
    </div>
  );
}
