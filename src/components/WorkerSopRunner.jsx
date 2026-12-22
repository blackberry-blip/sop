import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Check,
  Camera,
  Image,
  X,
  ListChecks,
  Zap,
  Flame,
  ArrowRight,
  RotateCcw,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { supabase } from '../lib/supabase.js';
import { dayKeyFor, computeProgress, isFullyComplete, uploadStepPhoto } from '../lib/api.js';
import { XP_PER_STEP, XP_PER_SOP } from '../lib/workerStats.js';
import trophyImg from '../assets/images/sop_complete_trophy_1797962247813.jpg';

const CONFETTI_COLORS = ['#58cc02', '#1cb0f6', '#ffc800', '#ff9600', '#ff4b4b'];

export default function WorkerSopRunner({ sop, completion: initialCompletion, streak = 0, onBack }) {
  const { profile } = useAuth();
  const [completion, setCompletion] = useState(initialCompletion || null);
  const [busy, setBusy] = useState(false);
  const [cameraStepId, setCameraStepId] = useState(null);
  const [showAllSteps, setShowAllSteps] = useState(false);
  const [inlineError, setInlineError] = useState('');
  const [justFinished, setJustFinished] = useState(false);

  const steps = sop.steps || [];

  // Start on the first incomplete step (or step 0 if reviewing a completed checklist)
  const initialIndex = useMemo(() => {
    const stepCs = initialCompletion?.step_completions || {};
    const firstOpen = steps.findIndex((s) => !stepCs[s.id]?.done);
    return firstOpen === -1 ? 0 : firstOpen;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sop.id]);

  const [stepIdx, setStepIdx] = useState(initialIndex);

  const cameraRefs = useRef({});
  const galleryRefs = useRef({});
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const day = dayKeyFor(sop.type);
  const stepCs = completion?.step_completions || {};
  const currentStep = steps[stepIdx] || steps[0];
  const currentCs = currentStep ? stepCs[currentStep.id] || {} : {};
  const alreadyCompleted = Boolean(completion?.completed_at);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (cameraStepId && streamRef.current && videoRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [cameraStepId]);

  const startCamera = async (stepId) => {
    setInlineError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraRefs.current[stepId]?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraStepId(stepId);
    } catch (err) {
      console.warn('getUserMedia camera stream failed, falling back to native picker:', err);
      cameraRefs.current[stepId]?.click();
    }
  };

  const closeCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraStepId(null);
  };

  const snapPhoto = () => {
    if (!videoRef.current || !cameraStepId) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (blob) {
          const file = new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' });
          const targetId = cameraStepId;
          closeCamera();
          handlePhoto(targetId, file);
        }
      },
      'image/jpeg',
      0.88
    );
  };

  const ensureCompletion = async () => {
    if (completion) return completion;
    const { data, error } = await supabase
      .from('completions')
      .insert({
        sop_id: sop.id,
        worker_id: profile.id,
        day_key: day,
        step_completions: {},
      })
      .select()
      .single();
    if (error) {
      const { data: existing } = await supabase
        .from('completions')
        .select('*')
        .eq('sop_id', sop.id)
        .eq('worker_id', profile.id)
        .eq('day_key', day)
        .maybeSingle();
      if (existing) {
        setCompletion(existing);
        return existing;
      }
      setInlineError(error.message);
      return null;
    }
    setCompletion(data);
    return data;
  };

  const updateStep = async (targetStepId, patch) => {
    setInlineError('');
    const c = await ensureCompletion();
    if (!c) return null;
    const prevSteps = c.step_completions || {};
    const newSteps = {
      ...prevSteps,
      [targetStepId]: { ...(prevSteps[targetStepId] || {}), ...patch, ts: Date.now() },
    };
    const { data, error } = await supabase
      .from('completions')
      .update({ step_completions: newSteps })
      .eq('id', c.id)
      .select()
      .single();
    if (error) {
      setInlineError(error.message);
      return null;
    }
    setCompletion(data);
    return data;
  };

  const handlePhoto = async (targetStepId, file) => {
    setBusy(true);
    setInlineError('');
    const { error, url, path } = await uploadStepPhoto({
      workerId: profile.id,
      sopId: sop.id,
      stepId: targetStepId,
      file,
    });
    setBusy(false);
    if (error) {
      setInlineError(error.message);
      return;
    }
    await updateStep(targetStepId, { photo_url: url, photo_path: path });
  };

  const finish = async () => {
    if (!completion) return;
    setBusy(true);
    const { data, error } = await supabase
      .from('completions')
      .update({ completed_at: new Date().toISOString() })
      .eq('id', completion.id)
      .select()
      .single();
    setBusy(false);
    if (error) {
      setInlineError(error.message);
      return;
    }
    setCompletion(data);
    setJustFinished(true);
  };

  const goNextStep = () => {
    if (stepIdx < steps.length - 1) {
      setStepIdx(stepIdx + 1);
      return;
    }
    const nextOpen = steps.findIndex((s) => !stepCs[s.id]?.done);
    if (nextOpen !== -1) {
      setStepIdx(nextOpen);
    }
  };

  const completeCurrentStep = async () => {
    if (!currentStep) return;
    if (currentStep.requirePhoto && !currentCs.photo_url) {
      setInlineError('Take or upload a photo proof first.');
      return;
    }
    await updateStep(currentStep.id, { done: true });
  };

  const allDone = isFullyComplete(sop, completion);
  const prog = computeProgress(sop, completion);
  const needsPhoto = Boolean(currentStep?.requirePhoto && !currentCs.photo_url && !currentCs.done);
  const earnedXp = steps.length * XP_PER_STEP + XP_PER_SOP;
  const displayStreak = streak > 0 ? streak : 1;

  // Celebration screen after finishing checklist
  if (justFinished) {
    return (
      <div className="duo-app">
        <div className="duo-celebrate">
          {Array.from({ length: 18 }).map((_, i) => (
            <span
              key={i}
              className="duo-confetti-piece"
              style={{
                left: `${(i * 5.6 + 3) % 96}%`,
                background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
                animationDelay: `${(i % 6) * 0.14}s`,
                transform: `rotate(${i * 22}deg)`,
              }}
              aria-hidden="true"
            />
          ))}

          <img
            src={trophyImg}
            alt="Checklist complete trophy"
            className="duo-mascot"
            style={{ width: 170, height: 170, marginBottom: 12 }}
          />
          <h1
            style={{
              fontSize: 'clamp(28px, 6vw, 36px)',
              fontWeight: 900,
              color: 'var(--duo-gold-dark)',
              margin: '0 0 6px',
              letterSpacing: '-0.02em',
            }}
          >
            Checklist complete!
          </h1>
          <p style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--duo-muted)', maxWidth: 340 }}>
            Great job wrapping up <strong style={{ color: 'var(--duo-ink)' }}>{sop.title}</strong>.
          </p>

          <div className="duo-celebrate-stats">
            <div className="duo-reward-card" style={{ background: 'var(--duo-gold)' }}>
              <div className="duo-reward-card-label">TOTAL XP</div>
              <div className="duo-reward-card-value duo-num" style={{ color: 'var(--duo-gold-dark)' }}>
                <Zap size={18} fill="#ffc800" color="#e5a400" />
                +{earnedXp}
              </div>
            </div>
            <div className="duo-reward-card" style={{ background: 'var(--duo-green)' }}>
              <div className="duo-reward-card-label">STEPS</div>
              <div className="duo-reward-card-value duo-num" style={{ color: 'var(--duo-green-dark)' }}>
                <Check size={18} strokeWidth={3} />
                {steps.length}/{steps.length}
              </div>
            </div>
            <div className="duo-reward-card" style={{ background: 'var(--duo-amber)' }}>
              <div className="duo-reward-card-label">STREAK</div>
              <div className="duo-reward-card-value duo-num" style={{ color: 'var(--duo-amber-dark)' }}>
                <Flame size={18} fill="#ff9600" color="#e08600" />
                {displayStreak}d
              </div>
            </div>
          </div>

          <div className="duo-footer-bar">
            <div className="duo-footer-inner">
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--duo-muted)' }}>
                Saved to your shift history
              </div>
              <button type="button" className="duo-btn duo-btn-green duo-btn-full" onClick={onBack}>
                Back to tasks
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="duo-app">
      <div className="duo-runner">
        {/* Sticky Lesson Top Header */}
        <header className="duo-runner-header">
          <button type="button" className="duo-icon-btn" onClick={onBack} aria-label="Back to tasks">
            <X size={26} strokeWidth={2.5} />
          </button>

          <div style={{ flex: 1 }}>
            <div className="duo-progress">
              <div className="duo-progress-fill" style={{ width: `${prog.pct}%` }} />
            </div>
          </div>

          <button
            type="button"
            className="duo-icon-btn"
            onClick={() => setShowAllSteps(true)}
            aria-label="View all steps"
            title="View all steps"
          >
            <ListChecks size={24} strokeWidth={2.4} />
          </button>
        </header>

        {/* Focused Step Stage */}
        <main className="duo-runner-body">
          {/* Compact Step Number Dots */}
          {steps.length > 1 && (
            <div className="duo-step-dots" aria-label="Checklist steps">
              {steps.map((s, idx) => {
                const done = Boolean(stepCs[s.id]?.done);
                const isCurrent = idx === stepIdx;
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={`duo-step-dot duo-num ${done ? 'done' : ''} ${isCurrent ? 'current' : ''}`}
                    onClick={() => {
                      setInlineError('');
                      setStepIdx(idx);
                    }}
                    aria-label={`Step ${idx + 1}${done ? ' completed' : ''}`}
                  >
                    {done ? <Check size={16} strokeWidth={3} /> : idx + 1}
                  </button>
                );
              })}
            </div>
          )}

          {currentStep && (
            <div key={currentStep.id} className="duo-step-stage">
              <div
                className="duo-num"
                style={{
                  fontSize: 13.5,
                  fontWeight: 800,
                  color: currentStep.requirePhoto ? 'var(--duo-blue-ink)' : 'var(--duo-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span>{sop.title}</span>
                <span aria-hidden="true">·</span>
                <span>
                  Step {stepIdx + 1} of {steps.length}
                </span>
                {currentStep.requirePhoto && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Photo required</span>
                  </>
                )}
              </div>

              <h1 className="duo-step-prompt">{currentStep.text}</h1>

              {/* Photo Proof Capture Card */}
              {currentStep.requirePhoto ? (
                <div className={`duo-photo-zone ${currentCs.photo_url ? 'duo-photo-zone-done' : ''}`}>
                  {currentCs.photo_url ? (
                    <>
                      <img src={currentCs.photo_url} alt="Proof" className="duo-photo-preview" />
                      <div
                        style={{
                          fontSize: 14,
                          fontWeight: 800,
                          color: 'var(--duo-green-ink)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <Check size={18} strokeWidth={3} />
                        Photo proof attached
                      </div>
                      <div style={{ display: 'flex', gap: 10, width: '100%' }}>
                        <button
                          type="button"
                          className="duo-btn duo-btn-white"
                          style={{ flex: 1 }}
                          onClick={() => startCamera(currentStep.id)}
                          disabled={busy}
                        >
                          <Camera size={17} />
                          <span>Retake</span>
                        </button>
                        <button
                          type="button"
                          className="duo-btn duo-btn-white"
                          style={{ flex: 1 }}
                          onClick={() => galleryRefs.current[currentStep.id]?.click()}
                          disabled={busy}
                        >
                          <Image size={17} />
                          <span>Gallery</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div
                        style={{
                          width: 68,
                          height: 68,
                          borderRadius: 20,
                          background: 'var(--duo-blue-soft)',
                          color: 'var(--duo-blue-ink)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Camera size={32} strokeWidth={2.3} />
                      </div>
                      <div>
                        <div style={{ fontSize: 17, fontWeight: 900, color: 'var(--duo-ink)' }}>
                          Snap a quick photo proof
                        </div>
                        <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--duo-muted)', marginTop: 2 }}>
                          Required before completing this step
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%', maxWidth: 320 }}>
                        <button
                          type="button"
                          className="duo-btn duo-btn-blue duo-btn-full"
                          onClick={() => startCamera(currentStep.id)}
                          disabled={busy}
                        >
                          <Camera size={18} />
                          <span>{busy ? 'Uploading...' : 'Take photo'}</span>
                        </button>
                        <button
                          type="button"
                          className="duo-btn duo-btn-white duo-btn-full"
                          onClick={() => galleryRefs.current[currentStep.id]?.click()}
                          disabled={busy}
                        >
                          <Image size={18} />
                          <span>Choose from gallery</span>
                        </button>
                      </div>
                    </>
                  )}

                  {/* Hidden Native Camera / Gallery Inputs */}
                  <input
                    ref={(el) => {
                      cameraRefs.current[currentStep.id] = el;
                    }}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      if (e.target.files?.[0]) handlePhoto(currentStep.id, e.target.files[0]);
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={(el) => {
                      galleryRefs.current[currentStep.id] = el;
                    }}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      if (e.target.files?.[0]) handlePhoto(currentStep.id, e.target.files[0]);
                      e.target.value = '';
                    }}
                  />
                </div>
              ) : (
                <div
                  className="duo-card"
                  style={{
                    background: currentCs.done ? '#f4fde9' : 'var(--duo-surface)',
                    borderColor: currentCs.done ? 'var(--duo-green)' : 'var(--duo-line)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    padding: 18,
                    cursor: alreadyCompleted ? 'default' : 'pointer',
                  }}
                  onClick={() => {
                    if (!alreadyCompleted) {
                      updateStep(currentStep.id, { done: !currentCs.done });
                    }
                  }}
                >
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      background: currentCs.done ? 'var(--duo-green)' : '#ffffff',
                      border: currentCs.done ? '2px solid var(--duo-green-dark)' : '2px solid var(--duo-line-strong)',
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {currentCs.done && <Check size={20} strokeWidth={3} />}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 15, fontWeight: 800, color: currentCs.done ? 'var(--duo-green-ink)' : 'var(--duo-ink)' }}>
                      {currentCs.done ? 'Step marked complete' : 'Tap when finished'}
                    </div>
                    <div className="duo-num" style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--duo-muted)' }}>
                      {currentCs.done && currentCs.ts
                        ? `Checked off at ${new Date(currentCs.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                        : `Worth +${XP_PER_STEP} XP`}
                    </div>
                  </div>
                  {currentCs.done && !alreadyCompleted && (
                    <button
                      type="button"
                      className="duo-icon-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateStep(currentStep.id, { done: false });
                      }}
                      title="Undo step"
                      aria-label="Undo step"
                    >
                      <RotateCcw size={18} />
                    </button>
                  )}
                </div>
              )}

              {inlineError && (
                <div
                  role="alert"
                  style={{
                    marginTop: 14,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    color: 'var(--duo-red-ink)',
                    fontSize: 14,
                    fontWeight: 800,
                  }}
                >
                  <AlertCircle size={18} />
                  <span>{inlineError}</span>
                </div>
              )}
            </div>
          )}
        </main>

        {/* Signature Duolingo Bottom Action / Feedback Drawer */}
        <footer
          className={`duo-footer-bar ${currentCs.done ? 'success' : needsPhoto ? 'warn' : ''}`}
        >
          <div className="duo-footer-inner">
            {currentCs.done ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 999,
                      background: '#ffffff',
                      color: 'var(--duo-green-dark)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Check size={24} strokeWidth={3.2} />
                  </div>
                  <div>
                    <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--duo-green-ink)' }}>
                      {allDone ? 'Ready to finish!' : 'Nice work!'}
                    </div>
                    <div className="duo-num" style={{ fontSize: 13, fontWeight: 800, color: 'var(--duo-green-dark)' }}>
                      {alreadyCompleted
                        ? `Completed ${new Date(completion.completed_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                        : `+${XP_PER_STEP} XP earned for this step`}
                    </div>
                  </div>
                </div>
                {allDone && !alreadyCompleted ? (
                  <button
                    type="button"
                    className="duo-btn duo-btn-green duo-btn-full"
                    onClick={finish}
                    disabled={busy}
                  >
                    {busy ? 'Saving...' : 'Finish checklist'}
                  </button>
                ) : stepIdx < steps.length - 1 || !allDone ? (
                  <button
                    type="button"
                    className="duo-btn duo-btn-green duo-btn-full"
                    onClick={goNextStep}
                  >
                    <span>Continue</span>
                    <ArrowRight size={18} strokeWidth={2.8} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="duo-btn duo-btn-green duo-btn-full"
                    onClick={onBack}
                  >
                    Back to tasks
                  </button>
                )}
              </>
            ) : needsPhoto ? (
              <>
                <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--duo-amber-ink)' }}>
                  Photo proof required to complete this step
                </div>
                <button
                  type="button"
                  className="duo-btn duo-btn-blue duo-btn-full"
                  onClick={() => startCamera(currentStep.id)}
                  disabled={busy}
                >
                  <Camera size={18} />
                  <span>{busy ? 'Uploading...' : 'Take photo'}</span>
                </button>
              </>
            ) : (
              <>
                <div className="duo-num" style={{ fontSize: 14, fontWeight: 800, color: 'var(--duo-muted)' }}>
                  {prog.done} of {prog.total} done
                </div>
                <button
                  type="button"
                  className="duo-btn duo-btn-green duo-btn-full"
                  onClick={completeCurrentStep}
                  disabled={busy}
                >
                  <Check size={18} strokeWidth={3} />
                  <span>Complete step</span>
                </button>
              </>
            )}
          </div>
        </footer>
      </div>

      {/* All Steps Quick-Jump Bottom Sheet */}
      {showAllSteps && (
        <div className="duo-sheet-backdrop" onClick={() => setShowAllSteps(false)}>
          <div className="duo-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="duo-sheet-handle" />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 900, margin: 0 }}>{sop.title}</h2>
                <div className="duo-num" style={{ fontSize: 13, fontWeight: 700, color: 'var(--duo-muted)' }}>
                  {prog.done} of {prog.total} steps completed
                </div>
              </div>
              <button
                type="button"
                className="duo-icon-btn"
                onClick={() => setShowAllSteps(false)}
                aria-label="Close"
              >
                <X size={22} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {steps.map((s, idx) => {
                const sc = stepCs[s.id] || {};
                const active = idx === stepIdx;
                return (
                  <button
                    key={s.id}
                    type="button"
                    className="duo-card"
                    onClick={() => {
                      setStepIdx(idx);
                      setShowAllSteps(false);
                    }}
                    style={{
                      width: '100%',
                      padding: 14,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      textAlign: 'left',
                      fontFamily: 'inherit',
                      cursor: 'pointer',
                      borderColor: active ? 'var(--duo-blue)' : sc.done ? 'var(--duo-green)' : 'var(--duo-line)',
                      background: active ? 'var(--duo-blue-soft)' : sc.done ? '#f4fde9' : '#fff',
                    }}
                  >
                    <span
                      className="duo-num"
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 999,
                        background: sc.done ? 'var(--duo-green)' : '#fff',
                        border: sc.done ? 'none' : '2px solid var(--duo-line-strong)',
                        color: sc.done ? '#fff' : 'var(--duo-ink)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 13,
                        fontWeight: 900,
                        flexShrink: 0,
                      }}
                    >
                      {sc.done ? <Check size={15} strokeWidth={3} /> : idx + 1}
                    </span>
                    <span style={{ flex: 1, fontSize: 14.5, fontWeight: 800, color: 'var(--duo-ink)' }}>
                      {s.text}
                    </span>
                    {s.requirePhoto && <Camera size={16} color="var(--duo-blue-dark)" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Live In-App Camera Viewfinder Modal */}
      {cameraStepId && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 9999, background: 'rgba(0,0,0,0.92)' }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 460,
              padding: 18,
              background: '#111827',
              color: '#fff',
              borderRadius: 24,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ fontWeight: 800, fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Camera size={20} /> Live camera
              </div>
              <button
                type="button"
                onClick={closeCamera}
                style={{
                  background: 'rgba(255,255,255,0.12)',
                  border: 'none',
                  color: '#fff',
                  cursor: 'pointer',
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                aria-label="Close camera"
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ position: 'relative', borderRadius: 16, overflow: 'hidden', background: '#000', minHeight: 280 }}>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
              <button
                type="button"
                className="duo-btn duo-btn-white"
                onClick={closeCamera}
                style={{ flex: 1 }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="duo-btn duo-btn-green"
                onClick={snapPhoto}
                style={{ flex: 2 }}
              >
                <Camera size={18} />
                <span>Snap photo</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}