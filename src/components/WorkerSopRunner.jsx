import { useState, useEffect, useRef } from 'react';
import { Check, Camera, Image, X, ArrowLeft, AlertTriangle, Banknote, Package, Thermometer, Calendar } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { supabase } from '../lib/supabase.js';
import { dayKeyFor, computeProgress, isFullyComplete, uploadStepPhoto } from '../lib/api.js';
import {
  getStepType,
  CASH_DENOMINATIONS,
  calcCashTotal,
  formatCashAmount,
  calcInventoryDiff,
  evaluateTemperature,
  evaluateExpiry,
  isStepDataReady,
} from '../lib/stepLogs.js';
import { getCompletionReview, clearReviewOnResubmit, stripReviewMeta } from '../lib/reviews.js';

export default function WorkerSopRunner({
  sop,
  completion: initialCompletion,
  onBack,
  onOptimisticChange,
  origin,
  closing = false,
}) {
  const { profile } = useAuth();
  const [completion, setCompletion] = useState(initialCompletion || null);
  const [busy, setBusy] = useState(false);
  const [cameraStepId, setCameraStepId] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const completionRef = useRef(initialCompletion || null);
  const saveChainRef = useRef(Promise.resolve());
  const cameraRefs = useRef({});
  const galleryRefs = useRef({});
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  useEffect(() => {
    completionRef.current = completion;
  }, [completion]);

  const day = dayKeyFor(sop.type);
  const steps = sop.steps || [];
  const stepCs = completion?.step_completions || {};
  const prog = computeProgress(sop, completion);
  const allDone = isFullyComplete(sop, completion);
  const alreadyDone = Boolean(completion?.completed_at);
  const review = getCompletionReview(completion);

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
    setErrorMsg('');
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

  const ensureCompletionRemote = async () => {
    const current = completionRef.current;
    if (current?.id && !String(current.id).startsWith('tmp-')) return current;
    const { data, error } = await supabase
      .from('completions')
      .insert({
        sop_id: sop.id,
        worker_id: profile.id,
        day_key: day,
        step_completions: current?.step_completions || {},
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
        return existing;
      }
      throw new Error(error.message || 'Could not save progress.');
    }
    return data;
  };

  const updateStep = (stepId, patch) => {
    setErrorMsg('');
    const prev = completionRef.current;
    const prevSteps = prev?.step_completions || {};
    const newStepEntry = { ...(prevSteps[stepId] || {}), ...patch, ts: Date.now() };
    const optimisticSteps = { ...prevSteps, [stepId]: newStepEntry };
    const optimisticRow = {
      ...(prev || {
        id: `tmp-${sop.id}`,
        sop_id: sop.id,
        worker_id: profile.id,
        day_key: day,
        completed_at: null,
      }),
      step_completions: optimisticSteps,
      updated_at: new Date().toISOString(),
    };

    // Instant 0ms visual feedback on tap
    completionRef.current = optimisticRow;
    setCompletion(optimisticRow);
    if (onOptimisticChange) onOptimisticChange(optimisticRow);

    // Queue remote persistence so rapid multi-taps never overwrite each other
    saveChainRef.current = saveChainRef.current
      .then(async () => {
        const remote = await ensureCompletionRemote();
        const latestSteps = completionRef.current?.step_completions || optimisticSteps;
        const { data, error } = await supabase
          .from('completions')
          .update({ step_completions: latestSteps })
          .eq('id', remote.id)
          .select()
          .single();
        if (error) throw new Error(error.message || 'Could not save step.');
        const merged = {
          ...data,
          step_completions: completionRef.current?.step_completions || data.step_completions,
        };
        completionRef.current = { ...data, id: data.id, step_completions: merged.step_completions };
        setCompletion((curr) =>
          curr && curr.id === data.id ? curr : { ...(curr || data), id: data.id }
        );
        if (onOptimisticChange) onOptimisticChange(completionRef.current);
      })
      .catch((err) => {
        setErrorMsg(err.message || 'Could not save step.');
      });
  };

  const handlePhoto = async (stepId, file) => {
    setBusy(true);
    setErrorMsg('');
    const { error, url, path } = await uploadStepPhoto({
      workerId: profile.id,
      sopId: sop.id,
      stepId,
      file,
    });
    setBusy(false);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    // Automatically check off the step right after attaching required photo proof for fewer taps
    updateStep(stepId, { photo_url: url, photo_path: path, done: true });
  };

  const finish = async () => {
    const current = completionRef.current;
    if (!current || !allDone) return;
    setBusy(true);
    setErrorMsg('');

    const completedAt = new Date().toISOString();
    clearReviewOnResubmit(current);
    const cleanSteps = stripReviewMeta(current.step_completions);
    const optimisticDone = {
      ...current,
      step_completions: cleanSteps,
      completed_at: completedAt,
      updated_at: completedAt,
      review_status: null,
      review_reason: null,
    };
    completionRef.current = optimisticDone;
    setCompletion(optimisticDone);
    if (onOptimisticChange) onOptimisticChange(optimisticDone);

    // Close smoothly right away while persisting in the background
    const pendingSave = saveChainRef.current.then(async () => {
      const remote = await ensureCompletionRemote();
      const latestCleanSteps = stripReviewMeta(
        completionRef.current?.step_completions || remote.step_completions || {}
      );
      let { data, error } = await supabase
        .from('completions')
        .update({
          step_completions: latestCleanSteps,
          completed_at: completedAt,
          review_status: null,
          review_reason: null,
        })
        .eq('id', remote.id)
        .select()
        .single();
      if (error && /review_status|review_reason|schema cache|column/i.test(String(error.message || ''))) {
        const retry = await supabase
          .from('completions')
          .update({
            step_completions: latestCleanSteps,
            completed_at: completedAt,
          })
          .eq('id', remote.id)
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      }
      if (error) throw new Error(error.message || 'Could not complete task.');
      if (onOptimisticChange) onOptimisticChange(data);
    });

    pendingSave.catch((err) => {
      console.error('Failed to finalize task completion:', err);
    });
    setBusy(false);
    onBack();
  };

  const toggleStep = (step) => {
    if (alreadyDone) return;
    const cs = stepCs[step.id] || {};
    const stepType = getStepType(step);
    if (!cs.done && stepType !== 'check' && !isStepDataReady(step, cs)) {
      const label =
        stepType === 'cash'
          ? 'Enter bill or coin counts first.'
          : stepType === 'inventory'
          ? 'Enter both opening and closing counts first.'
          : stepType === 'temperature'
          ? 'Enter the temperature reading first.'
          : 'Pick the expiry date first.';
      setErrorMsg(label);
      return;
    }
    if (step.requirePhoto && !cs.photo_url && !cs.done) {
      setErrorMsg('Photo needed for this step.');
      return;
    }
    updateStep(step.id, { done: !cs.done });
  };

  const updateCashCount = (step, denom, rawVal) => {
    if (alreadyDone) return;
    const cs = stepCs[step.id] || {};
    const prevCounts = cs.cash_counts || {};
    const clean = rawVal === '' ? '' : Math.max(0, Math.floor(Number(rawVal) || 0));
    const nextCounts = { ...prevCounts, [denom]: clean };
    const total = calcCashTotal(nextCounts);
    const hasAny = CASH_DENOMINATIONS.some((d) => Number(nextCounts[d] || nextCounts[String(d)] || 0) > 0);
    const autoDone = hasAny && (!step.requirePhoto || Boolean(cs.photo_url));
    updateStep(step.id, { cash_counts: nextCounts, cash_total: total, done: autoDone });
  };

  const updateStructured = (step, patch) => {
    if (alreadyDone) return;
    const cs = stepCs[step.id] || {};
    const merged = { ...cs, ...patch };
    const ready = isStepDataReady(step, merged);
    const autoDone = ready && (!step.requirePhoto || Boolean(merged.photo_url));
    updateStep(step.id, { ...patch, done: autoDone });
  };

  const popStyle = origin
    ? {
        '--pop-origin-x': `${Math.round(origin.x)}px`,
        '--pop-origin-y': `${Math.round(origin.y)}px`,
      }
    : undefined;

  return (
    <div
      className={`w-app w-theme-tasks w-pop-overlay ${closing ? 'closing' : ''}`}
      style={popStyle}
    >
      <header className="w-runner-header">
        <div className="w-runner-header-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" className="w-icon-btn" onClick={onBack} aria-label="Back">
              <ArrowLeft size={22} />
            </button>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: 18,
                  fontWeight: 900,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {sop.title}
              </div>
              <div className="w-num" style={{ fontSize: 14, fontWeight: 700, color: 'var(--w-muted)' }}>
                {prog.done} of {prog.total} done
              </div>
            </div>
          </div>
          <div className="w-progress" style={{ marginTop: 10 }}>
            <div className="w-progress-fill" style={{ width: `${prog.pct}%` }} />
          </div>
        </div>
      </header>

      <main className="w-main" style={{ paddingTop: 14, paddingBottom: 100 }}>
        {sop.description && (
          <p style={{ margin: '0 0 14px', fontSize: 14, color: 'var(--w-muted)', fontWeight: 600 }}>
            {sop.description}
          </p>
        )}

        {review.status === 'rejected' && !alreadyDone && (
          <div
            role="alert"
            style={{
              marginBottom: 14,
              padding: '12px 14px',
              borderRadius: 16,
              background: '#fef2f2',
              border: '1.5px solid #fecaca',
              color: '#991b1b',
              display: 'flex',
              gap: 10,
              alignItems: 'flex-start',
            }}
          >
            <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ fontSize: 14.5, fontWeight: 900 }}>Redo requested by manager</div>
              <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 2 }}>
                {review.reason || 'Please double-check and resubmit this task.'}
              </div>
            </div>
          </div>
        )}

        {review.status === 'approved' && (
          <div
            style={{
              marginBottom: 14,
              padding: '11px 14px',
              borderRadius: 16,
              background: '#ecfdf5',
              border: '1.5px solid #a7f3d0',
              color: '#065f46',
              display: 'flex',
              gap: 8,
              alignItems: 'center',
              fontSize: 14,
              fontWeight: 900,
            }}
          >
            <Check size={17} strokeWidth={3} />
            <span>Approved by manager</span>
          </div>
        )}

        {errorMsg && (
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
            {errorMsg}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {steps.map((step, i) => {
            const cs = stepCs[step.id] || {};
            const stepType = getStepType(step);
            const cashTotal = stepType === 'cash' ? calcCashTotal(cs.cash_counts) : 0;
            const invDiff = stepType === 'inventory' ? calcInventoryDiff(cs.opening_count, cs.closing_count) : null;
            const tempEval = stepType === 'temperature' ? evaluateTemperature(cs.temp_c, step.minTemp, step.maxTemp) : null;
            const expEval = stepType === 'expiry' ? evaluateExpiry(cs.expiry_date) : null;

            return (
              <div key={step.id} className={`w-step-card ${cs.done ? 'done' : ''}`}>
                <button
                  type="button"
                  className={`w-check-btn ${cs.done ? 'done' : ''}`}
                  onClick={() => toggleStep(step)}
                  aria-label={`Mark step ${i + 1} ${cs.done ? 'incomplete' : 'complete'}`}
                >
                  {cs.done && <Check size={18} strokeWidth={3} />}
                </button>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    onClick={() => toggleStep(step)}
                    style={{
                      fontSize: 16.5,
                      fontWeight: 700,
                      lineHeight: 1.4,
                      cursor: alreadyDone ? 'default' : 'pointer',
                      color: cs.done ? 'var(--w-green-ink)' : 'var(--w-ink)',
                    }}
                  >
                    <span className="w-num" style={{ color: 'var(--w-muted)', marginRight: 6 }}>
                      {i + 1}.
                    </span>
                    {step.text}
                  </div>

                  {/* Cash Denomination Counter (no POS target required) */}
                  {stepType === 'cash' && (
                    <div style={{ marginTop: 10, padding: 12, borderRadius: 14, background: 'rgba(255,255,255,0.72)', border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 800, color: 'var(--w-muted)' }}>
                          <Banknote size={14} /> Count drawer bills & coins
                        </span>
                        <span className="w-num" style={{ fontSize: 16, fontWeight: 900, color: '#0b5d40' }}>
                          {formatCashAmount(cashTotal)}
                        </span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                        {CASH_DENOMINATIONS.map((denom) => (
                          <label key={denom} style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12, fontWeight: 800, color: 'var(--w-muted)' }}>
                            <span className="w-num">₹{denom}</span>
                            <input
                              type="number"
                              min="0"
                              inputMode="numeric"
                              disabled={alreadyDone}
                              className="w-input w-num"
                              style={{ minHeight: 38, fontSize: 14, padding: '0 8px', background: '#fff' }}
                              value={cs.cash_counts?.[denom] ?? ''}
                              onChange={(e) => updateCashCount(step, denom, e.target.value)}
                              placeholder="0"
                            />
                          </label>
                        ))}
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--w-muted)', marginTop: 8 }}>
                        Total drawer cash sent to manager for POS matching.
                      </div>
                    </div>
                  )}

                  {/* Inventory Opening / Closing Count */}
                  {stepType === 'inventory' && (
                    <div style={{ marginTop: 10, padding: 12, borderRadius: 14, background: 'rgba(255,255,255,0.72)', border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 800, color: 'var(--w-muted)' }}>
                          <Package size={14} /> Stock count {step.unit ? `(${step.unit})` : ''}
                        </span>
                        {invDiff !== null && (
                          <span className="w-num" style={{ fontSize: 13.5, fontWeight: 900, color: invDiff < 0 ? '#b91c1c' : '#0b5d40' }}>
                            Used: {invDiff}{step.unit ? ` ${step.unit}` : ''}
                          </span>
                        )}
                      </div>
                      <div className="m-grid-2">
                        <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12, fontWeight: 800, color: 'var(--w-muted)' }}>
                          <span>Opening count</span>
                          <input
                            type="number"
                            step="any"
                            inputMode="decimal"
                            disabled={alreadyDone}
                            className="w-input w-num"
                            style={{ minHeight: 40, fontSize: 14, background: '#fff' }}
                            value={cs.opening_count ?? ''}
                            onChange={(e) => updateStructured(step, { opening_count: e.target.value })}
                            placeholder="0"
                          />
                        </label>
                        <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12, fontWeight: 800, color: 'var(--w-muted)' }}>
                          <span>Closing count</span>
                          <input
                            type="number"
                            step="any"
                            inputMode="decimal"
                            disabled={alreadyDone}
                            className="w-input w-num"
                            style={{ minHeight: 40, fontSize: 14, background: '#fff' }}
                            value={cs.closing_count ?? ''}
                            onChange={(e) => updateStructured(step, { closing_count: e.target.value })}
                            placeholder="0"
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  {/* Temperature Log */}
                  {stepType === 'temperature' && (
                    <div style={{ marginTop: 10, padding: 12, borderRadius: 14, background: 'rgba(255,255,255,0.72)', border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 800, color: 'var(--w-muted)' }}>
                          <Thermometer size={14} /> Temperature (°C)
                          {(step.minTemp !== undefined || step.maxTemp !== undefined) && (
                            <span className="w-num">
                              ({step.minTemp ?? '—'} to {step.maxTemp ?? '—'}°C)
                            </span>
                          )}
                        </span>
                        {tempEval?.label && (
                          <span style={{ fontSize: 12.5, fontWeight: 900, color: tempEval.ok ? '#0b5d40' : '#b91c1c' }}>
                            {tempEval.label}
                          </span>
                        )}
                      </div>
                      <input
                        type="number"
                        step="0.1"
                        inputMode="decimal"
                        disabled={alreadyDone}
                        className="w-input w-num"
                        style={{ minHeight: 40, fontSize: 15, background: '#fff' }}
                        value={cs.temp_c ?? ''}
                        onChange={(e) => updateStructured(step, { temp_c: e.target.value })}
                        placeholder="e.g. 4.0"
                      />
                    </div>
                  )}

                  {/* Expiry Date Log */}
                  {stepType === 'expiry' && (
                    <div style={{ marginTop: 10, padding: 12, borderRadius: 14, background: 'rgba(255,255,255,0.72)', border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 800, color: 'var(--w-muted)' }}>
                          <Calendar size={14} /> Expiry date
                        </span>
                        {expEval?.label && (
                          <span
                            style={{
                              fontSize: 12.5,
                              fontWeight: 900,
                              color: expEval.status === 'expired' ? '#b91c1c' : expEval.status === 'soon' ? '#b8540b' : '#0b5d40',
                            }}
                          >
                            {expEval.label}
                          </span>
                        )}
                      </div>
                      <div className="m-grid-2">
                        <input
                          type="date"
                          disabled={alreadyDone}
                          className="w-input w-num"
                          style={{ minHeight: 40, fontSize: 14, background: '#fff' }}
                          value={cs.expiry_date ?? ''}
                          onChange={(e) => updateStructured(step, { expiry_date: e.target.value })}
                        />
                        <input
                          disabled={alreadyDone}
                          className="w-input"
                          style={{ minHeight: 40, fontSize: 14, background: '#fff' }}
                          value={cs.expiry_note ?? ''}
                          onChange={(e) => updateStructured(step, { expiry_note: e.target.value })}
                          placeholder="Batch / note (opt)"
                        />
                      </div>
                    </div>
                  )}

                  {step.requirePhoto && (
                    <div style={{ marginTop: 10 }}>
                      {cs.photo_url ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <img
                            src={cs.photo_url}
                            alt="Proof"
                            style={{
                              width: '100%',
                              maxHeight: 200,
                              objectFit: 'cover',
                              borderRadius: 12,
                              border: '1px solid var(--w-line)',
                            }}
                          />
                          {!alreadyDone && (
                            <div style={{ display: 'flex', gap: 8 }}>
                              <button
                                type="button"
                                className="w-btn w-btn-subtle w-btn-sm"
                                style={{ flex: 1 }}
                                onClick={() => startCamera(step.id)}
                                disabled={busy}
                              >
                                <Camera size={14} />
                                <span>Retake</span>
                              </button>
                              <button
                                type="button"
                                className="w-btn w-btn-subtle w-btn-sm"
                                style={{ flex: 1 }}
                                onClick={() => galleryRefs.current[step.id]?.click()}
                                disabled={busy}
                              >
                                <Image size={14} />
                                <span>Gallery</span>
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            type="button"
                            className="w-btn w-btn-primary w-btn-sm"
                            style={{ flex: 1 }}
                            onClick={() => startCamera(step.id)}
                            disabled={busy}
                          >
                            <Camera size={15} />
                            <span>{busy ? 'Uploading...' : 'Take photo'}</span>
                          </button>
                          <button
                            type="button"
                            className="w-btn w-btn-subtle w-btn-sm"
                            onClick={() => galleryRefs.current[step.id]?.click()}
                            disabled={busy}
                            aria-label="Choose from gallery"
                          >
                            <Image size={15} />
                            <span>Gallery</span>
                          </button>
                        </div>
                      )}

                      <input
                        ref={(el) => {
                          cameraRefs.current[step.id] = el;
                        }}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          if (e.target.files?.[0]) handlePhoto(step.id, e.target.files[0]);
                          e.target.value = '';
                        }}
                      />
                      <input
                        ref={(el) => {
                          galleryRefs.current[step.id] = el;
                        }}
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          if (e.target.files?.[0]) handlePhoto(step.id, e.target.files[0]);
                          e.target.value = '';
                        }}
                      />
                    </div>
                  )}

                  {cs.done && cs.ts && (
                    <div className="w-num" style={{ fontSize: 12, fontWeight: 700, color: 'var(--w-muted)', marginTop: 6 }}>
                      {new Date(cs.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </main>

      <div className="w-runner-footer">
        <div className="w-runner-footer-inner">
          {alreadyDone ? (
            <button type="button" className="w-btn w-btn-subtle w-btn-full" onClick={onBack}>
              Back to tasks
            </button>
          ) : (
            <button
              type="button"
              className="w-btn w-btn-green w-btn-full"
              onClick={finish}
              disabled={!allDone || busy}
            >
              <Check size={17} strokeWidth={2.8} />
              <span>{allDone ? (busy ? 'Saving...' : 'Mark complete') : 'Finish all steps first'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Live In-App Camera Viewfinder */}
      {cameraStepId && (
        <div className="modal-backdrop" style={{ zIndex: 9999, background: 'rgba(0,0,0,0.9)' }}>
          <div
            style={{
              width: '100%',
              maxWidth: 460,
              padding: 16,
              background: '#111827',
              color: '#fff',
              borderRadius: 20,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ fontWeight: 800, fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Camera size={18} /> Camera
              </div>
              <button
                type="button"
                onClick={closeCamera}
                style={{
                  background: 'rgba(255,255,255,0.12)',
                  border: 'none',
                  color: '#fff',
                  cursor: 'pointer',
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                aria-label="Close camera"
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ borderRadius: 14, overflow: 'hidden', background: '#000', minHeight: 280 }}>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
              <button type="button" className="w-btn w-btn-subtle" onClick={closeCamera} style={{ flex: 1 }}>
                Cancel
              </button>
              <button type="button" className="w-btn w-btn-green" onClick={snapPhoto} style={{ flex: 2 }}>
                <Camera size={16} />
                <span>Snap photo</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}