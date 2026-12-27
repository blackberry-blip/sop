import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Check,
  Camera,
  X,
  ArrowLeft,
  AlertTriangle,
  Banknote,
  Package,
  Thermometer,
  Calendar,
  Video,
  FileText,
  Paperclip,
  Star,
  ShieldCheck,
  Clock,
  ExternalLink,
  RotateCw,
  Info,
  SwitchCamera,
} from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { supabase } from '../lib/supabase.js';
import { dayKeyFor, computeProgress, isFullyComplete } from '../lib/api.js';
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
import {
  getStepValidationMessage,
  isDynamicStepReady,
  uploadEvidenceFile,
  getSopMeta,
  getStepRepeatState,
  formatIntervalMinutes,
  getStepPhotos,
} from '../lib/sopEngine.js';
import { getCompletionReview, clearReviewOnResubmit, stripReviewMeta } from '../lib/reviews.js';
import {
  notifyTaskCompletedPush,
  playStepDoneSound,
  playStepUndoSound,
  playTaskCompleteSound,
} from '../lib/pushNotifications.js';
import SignaturePad from './SignaturePad.jsx';
import DynamicStepTimer from './DynamicStepTimer.jsx';
import { getT, useTextTranslator } from '../lib/i18n.js';

export default function WorkerSopRunner({
  sop,
  completion: initialCompletion,
  onBack,
  onOptimisticChange,
  origin,
  closing = false,
  lang = 'en',
  t: tProp = null,
}) {
  const t = tProp || getT(lang);
  const { profile } = useAuth();
  const [completion, setCompletion] = useState(initialCompletion || null);
  const [busy, setBusy] = useState(false);
  const [uploadingStepId, setUploadingStepId] = useState(null);
  const [cameraStepId, setCameraStepId] = useState(null);
  const [cameraFacing, setCameraFacing] = useState('environment');
  const [cameraCountdown, setCameraCountdown] = useState(0);
  const [cameraPermError, setCameraPermError] = useState(null);
  const [stepError, setStepError] = useState(null);
  const [finishError, setFinishError] = useState('');
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [historyOpen, setHistoryOpen] = useState({});

  const completionRef = useRef(initialCompletion || null);
  const saveChainRef = useRef(Promise.resolve());
  const debounceTimerRef = useRef(null);
  const dirtyRemoteRef = useRef(false);
  const countdownTimerRef = useRef(null);
  const videoInputRefs = useRef({});
  const fileInputRefs = useRef({});
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, []);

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
  const dynamicTexts = useMemo(() => {
    const arr = [sop.title, sop.description, review?.reason];
    (sop.steps || []).forEach((s) => {
      if (s?.text) arr.push(s.text);
      if (s?.instructions) arr.push(s.instructions);
      if (s?.expectedOutcome) arr.push(s.expectedOutcome);
    });
    return arr.filter(Boolean);
  }, [sop.title, sop.description, sop.steps, review?.reason]);
  const tr = useTextTranslator(dynamicTexts, lang);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (dirtyRemoteRef.current) {
        dirtyRemoteRef.current = false;
        const snapshotSteps = completionRef.current?.step_completions;
        if (snapshotSteps) {
          saveChainRef.current = saveChainRef.current
            .then(async () => {
              const remote = await ensureCompletionRemote();
              await supabase
                .from('completions')
                .update({ step_completions: completionRef.current?.step_completions || snapshotSteps })
                .eq('id', remote.id);
            })
            .catch(() => {});
        }
      }
      if (countdownTimerRef.current) {
        window.clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (cameraStepId && streamRef.current && videoRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [cameraStepId, cameraFacing]);

  const clearCountdown = () => {
    if (countdownTimerRef.current) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCameraCountdown(0);
  };

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  const startCamera = async (stepId, facingOverride = null) => {
    const facing = facingOverride || cameraFacing || 'environment';
    setStepError((prev) => (prev?.stepId === stepId ? null : prev));
    setCameraPermError(null);
    clearCountdown();
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraPermError({ stepId, kind: 'unavailable' });
      return;
    }
    stopCameraStream();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facing } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraFacing(facing);
      setCameraStepId(stepId);
      setCameraPermError(null);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      console.warn('getUserMedia camera stream failed:', err);
      const isDenied =
        err?.name === 'NotAllowedError' ||
        err?.name === 'PermissionDeniedError' ||
        err?.name === 'SecurityError';
      setCameraStepId(null);
      setCameraPermError({
        stepId,
        kind: isDenied ? 'denied' : err?.name === 'NotFoundError' ? 'unavailable' : 'error',
      });
    }
  };

  const switchCameraFacing = () => {
    if (!cameraStepId) return;
    const nextFacing = cameraFacing === 'environment' ? 'user' : 'environment';
    startCamera(cameraStepId, nextFacing);
  };

  const closeCamera = () => {
    clearCountdown();
    stopCameraStream();
    setCameraStepId(null);
  };

  const captureFrameNow = (targetStepId) => {
    if (!videoRef.current || !targetStepId) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (cameraFacing === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (blob) {
          const file = new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' });
          closeCamera();
          handlePhoto(targetStepId, file);
        }
      },
      'image/jpeg',
      0.88
    );
  };

  const snapPhoto = () => {
    if (!cameraStepId) return;
    if (cameraCountdown > 0) {
      clearCountdown();
      return;
    }
    const activeStep = steps.find((s) => s.id === cameraStepId);
    const timerSec = [3, 5, 10].includes(Number(activeStep?.photoTimerSec)) ? Number(activeStep.photoTimerSec) : 0;
    if (timerSec <= 0) {
      captureFrameNow(cameraStepId);
      return;
    }
    const targetId = cameraStepId;
    let remaining = timerSec;
    setCameraCountdown(remaining);
    countdownTimerRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearCountdown();
        captureFrameNow(targetId);
      } else {
        setCameraCountdown(remaining);
      }
    }, 1000);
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

  const persistStepsRemote = (stepId, fallbackSteps) => {
    dirtyRemoteRef.current = false;
    saveChainRef.current = saveChainRef.current
      .then(async () => {
        const remote = await ensureCompletionRemote();
        const latestSteps = completionRef.current?.step_completions || fallbackSteps;
        const { data, error } = await supabase
          .from('completions')
          .update({ step_completions: latestSteps })
          .eq('id', remote.id)
          .select()
          .single();
        if (error) throw new Error(error.message || 'Could not save step.');
        // Keep local completed_at authoritative while editing so a stale/conflicting DB row
        // can never silently flip an active task into Completed and lock the inputs.
        const localCompletedAt = completionRef.current?.completed_at ?? null;
        const mergedRow = {
          ...data,
          id: data.id,
          completed_at: localCompletedAt,
          step_completions: completionRef.current?.step_completions || data.step_completions,
        };
        completionRef.current = mergedRow;
        setCompletion((curr) =>
          curr && curr.id === data.id ? curr : { ...(curr || mergedRow), id: data.id }
        );
        if (onOptimisticChange) onOptimisticChange(mergedRow);
      })
      .catch((err) => {
        setStepError({ stepId, message: err.message || 'Could not save step.' });
      });
  };

  const flushPendingSave = () => {
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (dirtyRemoteRef.current && completionRef.current?.step_completions) {
      persistStepsRemote(null, completionRef.current.step_completions);
    }
  };

  const handleBack = () => {
    flushPendingSave();
    onBack();
  };

  const updateStep = (stepId, patch, options = {}) => {
    const { debounce = false, playSound = true } = options;
    setStepError((prev) => (prev?.stepId === stepId ? null : prev));
    const prev = completionRef.current;
    const prevSteps = prev?.step_completions || {};
    const prevEntry = prevSteps[stepId] || {};
    const newStepEntry = { ...prevEntry, ...patch, ts: Date.now() };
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

    // Instant tactile chime when a step flips done/undone
    if (playSound) {
      if (patch.done === true && !prevEntry.done) {
        playStepDoneSound();
      } else if (patch.done === false && prevEntry.done) {
        playStepUndoSound();
      }
    }

    // Instant 0ms visual feedback on tap/type
    completionRef.current = optimisticRow;
    setCompletion(optimisticRow);
    if (onOptimisticChange) onOptimisticChange(optimisticRow);

    if (debounce) {
      dirtyRemoteRef.current = true;
      if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        persistStepsRemote(stepId, completionRef.current?.step_completions || optimisticSteps);
      }, 350);
      return;
    }

    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    persistStepsRemote(stepId, optimisticSteps);
  };

  const handleEvidenceUpload = async (step, file, kind = 'photo') => {
    const rep = getStepRepeatState(step, stepCs[step.id], nowTick);
    if (!file || (alreadyDone && !(rep.isRecurring && rep.isDueNow))) return;
    setBusy(true);
    setUploadingStepId(step.id);
    setStepError((prev) => (prev?.stepId === step.id ? null : prev));
    const { error, url, path, fileName, mimeType } = await uploadEvidenceFile({
      workerId: profile.id,
      sopId: sop.id,
      stepId: step.id,
      file,
      kind,
    });
    setBusy(false);
    setUploadingStepId(null);
    if (error) {
      setStepError({ stepId: step.id, message: error.message || 'Upload failed.' });
      return;
    }

    const cs = (completionRef.current?.step_completions || {})[step.id] || {};
    let patch = {};
    if (kind === 'photo') {
      const maxPhotos = Math.max(1, Math.min(5, Number(step.maxPhotos) || 1));
      const existing = getVisiblePhotos(cs);
      const nextPhotos = [...existing, { url, path, ts: Date.now() }].slice(-maxPhotos);
      patch = {
        photos: nextPhotos,
        photo_urls: nextPhotos.map((p) => p.url),
        photo_paths: nextPhotos.map((p) => p.path || ''),
        photo_url: nextPhotos[0]?.url || '',
        photo_path: nextPhotos[0]?.path || '',
      };
    } else if (kind === 'video') {
      patch = { video_url: url, video_path: path, file_name: fileName || file.name, mime_type: mimeType || file.type };
    } else {
      patch = { file_url: url, file_path: path, file_name: fileName || file.name, mime_type: mimeType || file.type };
    }

    const merged = { ...cs, ...patch };
    const ready = isDynamicStepReady(step, merged);
    updateStep(step.id, { ...patch, done: ready });
  };

  /** Filter out stale photos taken before a manager redo rejection so redo tasks always require fresh captures. */
  const getVisiblePhotos = (entry = {}) => {
    const raw = getStepPhotos(entry);
    if (!alreadyDone && review?.status === 'rejected' && review?.reviewedAt) {
      const rejectMs = new Date(review.reviewedAt).getTime();
      if (Number.isFinite(rejectMs)) {
        return raw.filter((p) => {
          const pts = Number(p.ts || 0);
          return pts > rejectMs;
        });
      }
      return [];
    }
    return raw;
  };

  const removePhoto = (step, photoIdx) => {
    const cs = (completionRef.current?.step_completions || {})[step.id] || {};
    const existing = getVisiblePhotos(cs);
    const nextPhotos = existing.filter((_, idx) => idx !== photoIdx);
    const patch = {
      photos: nextPhotos,
      photo_urls: nextPhotos.map((p) => p.url),
      photo_paths: nextPhotos.map((p) => p.path || ''),
      photo_url: nextPhotos[0]?.url || '',
      photo_path: nextPhotos[0]?.path || '',
    };
    const merged = { ...cs, ...patch };
    const ready = isDynamicStepReady(step, merged);
    updateStep(step.id, { ...patch, done: ready });
  };

  const handlePhoto = async (stepId, file) => {
    const step = steps.find((s) => s.id === stepId) || { id: stepId, stepType: 'photo', requirePhoto: true };
    await handleEvidenceUpload(step, file, 'photo');
  };

  const finish = async () => {
    flushPendingSave();
    const current = completionRef.current;
    if (!current || !allDone || busy) return;
    setBusy(true);
    setStepError(null);
    setFinishError('');

    const completedAt = new Date().toISOString();
    const isAutoVerify = getSopMeta(sop).verification_mode === 'auto';

    try {
      // Wait for any in-flight step saves before finalizing so they don't overwrite the final state
      try {
        await saveChainRef.current;
      } catch {
        // Proceed and save the full latest step snapshot below
      }

      const remote = await ensureCompletionRemote();
      const baseCleanSteps = stripReviewMeta(
        completionRef.current?.step_completions || remote.step_completions || {}
      );
      const persistSteps = isAutoVerify
        ? {
            ...baseCleanSteps,
            _review: {
              review_status: 'approved',
              review_reason: 'Auto-verified on submission',
              reviewed_at: completedAt,
              reviewed_by: null,
            },
          }
        : baseCleanSteps;

      const fullPayload = {
        step_completions: persistSteps,
        completed_at: completedAt,
        review_status: isAutoVerify ? 'approved' : null,
        review_reason: isAutoVerify ? 'Auto-verified on submission' : null,
      };
      const basePayload = {
        step_completions: persistSteps,
        completed_at: completedAt,
      };

      const missingReviewCols = (err) =>
        /review_status|review_reason|schema cache|column/i.test(String(err?.message || ''));

      let { data, error } = await supabase
        .from('completions')
        .update(fullPayload)
        .eq('id', remote.id)
        .select()
        .single();

      if (error && missingReviewCols(error)) {
        const retry = await supabase
          .from('completions')
          .update(basePayload)
          .eq('id', remote.id)
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      }

      // If the cached row ID is stale/missing, upsert by (sop_id, worker_id, day_key)
      if (error || !data?.id) {
        const upsertFull = await supabase
          .from('completions')
          .upsert(
            {
              sop_id: sop.id,
              worker_id: profile.id,
              day_key: day,
              ...fullPayload,
            },
            { onConflict: 'sop_id,worker_id,day_key' }
          )
          .select()
          .single();

        if (upsertFull.error && missingReviewCols(upsertFull.error)) {
          const upsertBase = await supabase
            .from('completions')
            .upsert(
              {
                sop_id: sop.id,
                worker_id: profile.id,
                day_key: day,
                ...basePayload,
              },
              { onConflict: 'sop_id,worker_id,day_key' }
            )
            .select()
            .single();
          data = upsertBase.data;
          error = upsertBase.error;
        } else {
          data = upsertFull.data;
          error = upsertFull.error;
        }
      }

      if (error || !data?.id) {
        throw new Error(error?.message || 'Could not submit task. Please try again.');
      }

      clearReviewOnResubmit(current);
      completionRef.current = data;
      setCompletion(data);
      if (onOptimisticChange) onOptimisticChange(data);
      playTaskCompleteSound();
      notifyTaskCompletedPush(data.id);
      setBusy(false);
      onBack();
    } catch (err) {
      console.error('Failed to finalize task completion:', err);
      setFinishError(
        err?.message || 'Could not submit task. Check your connection and try again.'
      );
      setBusy(false);
    }
  };

  const toggleStep = (step) => {
    const rep = getStepRepeatState(step, stepCs[step.id], nowTick);
    if (alreadyDone && !(rep.isRecurring && rep.isDueNow)) return;
    const cs = stepCs[step.id] || {};
    const stepType = getStepType(step);
    if (!cs.done && stepType !== 'check' && stepType !== 'approval' && !isDynamicStepReady(step, cs)) {
      setStepError({ stepId: step.id, message: getStepValidationMessage(step, cs) });
      return;
    }
    if (step.requirePhoto && !cs.photo_url && !cs.done) {
      setStepError({ stepId: step.id, message: 'Photo needed for this step.' });
      return;
    }
    updateStep(step.id, { done: !cs.done });
  };

  const updateCashCount = (step, denom, rawVal) => {
    const latestSteps = completionRef.current?.step_completions || {};
    const cs = latestSteps[step.id] || {};
    const rep = getStepRepeatState(step, cs, nowTick);
    if (alreadyDone && !(rep.isRecurring && rep.isDueNow)) return;
    const prevCounts = cs.cash_counts || {};
    const digitsOnly = String(rawVal ?? '').replace(/\D/g, '');
    const clean = digitsOnly === '' ? '' : digitsOnly.replace(/^0+(?=\d)/, '');
    const nextCounts = { ...prevCounts, [denom]: clean };
    const total = calcCashTotal(nextCounts);
    const hasPositive = CASH_DENOMINATIONS.some((d) => Number(nextCounts[d] ?? nextCounts[String(d)] ?? 0) > 0);
    const autoDone = hasPositive && (!step.requirePhoto || Boolean(cs.photo_url));
    updateStep(
      step.id,
      { cash_counts: nextCounts, cash_total: total, done: autoDone },
      { debounce: true, playSound: false }
    );
  };

  const updateStructured = (step, patch) => {
    const latestSteps = completionRef.current?.step_completions || {};
    const cs = latestSteps[step.id] || {};
    const rep = getStepRepeatState(step, cs, nowTick);
    if (alreadyDone && !(rep.isRecurring && rep.isDueNow)) return;
    const merged = { ...cs, ...patch };
    const ready = isStepDataReady(step, merged);
    const autoDone = ready && (!step.requirePhoto || Boolean(merged.photo_url));
    updateStep(step.id, { ...patch, done: autoDone });
  };

  const summarizeEntry = (step, entry = {}) => {
    const t = getStepType(step);
    if (t === 'temperature' && entry.temp_c !== undefined && entry.temp_c !== '') return `${entry.temp_c}°C`;
    if (t === 'number' && entry.number_value !== undefined && entry.number_value !== '') {
      return `${entry.number_value}${step.unit ? ` ${step.unit}` : ''}`;
    }
    if (t === 'yes_no' && entry.answer) return entry.answer === 'yes' ? 'Yes' : 'No';
    if (t === 'text' && entry.text_value) return String(entry.text_value).slice(0, 60);
    if (t === 'rating' && entry.rating_value) return `${entry.rating_value}/${Number(step.ratingScale) === 10 ? 10 : 5}`;
    if (t === 'multi_choice') {
      const arr = Array.isArray(entry.choices) && entry.choices.length ? entry.choices : entry.choice ? [entry.choice] : [];
      if (arr.length) return arr.join(', ');
    }
    if (t === 'inventory' && entry.opening_count !== undefined) {
      return `Open ${entry.opening_count} / Close ${entry.closing_count ?? '—'}`;
    }
    if (t === 'expiry' && entry.expiry_date) return entry.expiry_date;
    if (t === 'cash' && entry.cash_total !== undefined) return formatCashAmount(entry.cash_total);
    if (t === 'photo' || entry.photo_url) return 'Photo logged';
    if (t === 'video' || entry.video_url) return 'Video logged';
    if (t === 'file' || entry.file_url) return entry.file_name || 'File logged';
    if (t === 'signature' || entry.signed_name) return entry.signed_name || 'Signed';
    return 'Checked';
  };

  const logRecurringCheck = (step) => {
    const cs = stepCs[step.id] || {};
    const stepType = getStepType(step);
    if (stepType !== 'check' && !isDynamicStepReady(step, cs)) {
      setStepError({ stepId: step.id, message: getStepValidationMessage(step, cs) });
      return;
    }
    const ts = Date.now();
    const prevHistory = Array.isArray(cs.history) ? cs.history : [];
    const entry = {
      ts,
      summary: summarizeEntry(step, cs),
      photo_url: cs.photo_url || null,
    };
    updateStep(step.id, {
      done: true,
      ts,
      history: [...prevHistory, entry],
    });
    setNowTick(ts);
  };

  const toggleChoice = (step, opt) => {
    if (alreadyDone) {
      const rep = getStepRepeatState(step, stepCs[step.id], nowTick);
      if (!(rep.isRecurring && rep.isDueNow)) return;
    }
    const cs = stepCs[step.id] || {};
    const existing = Array.isArray(cs.choices) ? cs.choices : cs.choice ? [cs.choice] : [];
    let next;
    if (step.allowMultiple) {
      next = existing.includes(opt) ? existing.filter((x) => x !== opt) : [...existing, opt];
    } else {
      next = existing[0] === opt ? [] : [opt];
    }
    updateStructured(step, { choices: next, choice: next[0] || '' });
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
            <button type="button" className="w-icon-btn" onClick={handleBack} aria-label={t('back')}>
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
                {tr(sop.title)}
              </div>
              <div className="w-num" style={{ fontSize: 14, fontWeight: 700, color: 'var(--w-muted)' }}>
                {prog.done} / {prog.total} {t('ofDone')}
              </div>
            </div>
          </div>
          <div className="w-progress" style={{ marginTop: 10 }}>
            <div className="w-progress-fill" style={{ width: `${prog.pct}%` }} />
          </div>
        </div>
      </header>

      <main className="w-main w-runner-scroll">
        <div className="w-runner-scroll-inner">
        {sop.description && (
          <p style={{ margin: '0 0 14px', fontSize: 14, color: 'var(--w-muted)', fontWeight: 600 }}>
            {tr(sop.description)}
          </p>
        )}

        {review.status === 'rejected' && !alreadyDone && (
          <div
            role="alert"
            style={{
              marginBottom: 14,
              padding: '12px 14px',
              borderRadius: 16,
              background: '#ffffff',
              border: '1.5px solid #dc2626',
              color: '#b91c1c',
              display: 'flex',
              gap: 10,
              alignItems: 'flex-start',
            }}
          >
            <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ fontSize: 14.5, fontWeight: 900 }}>{t('redoRequestedByManager')}</div>
              <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 2 }}>
                {review.reason ? tr(review.reason) : 'Please double-check and resubmit this task.'}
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
              background: '#16a34a',
              border: '1.5px solid #16a34a',
              color: '#ffffff',
              display: 'flex',
              gap: 8,
              alignItems: 'center',
              fontSize: 14,
              fontWeight: 900,
            }}
          >
            <Check size={17} strokeWidth={3} />
            <span>{t('approvedByManager')}</span>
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
            const repeatState = getStepRepeatState(step, cs, nowTick);
            const stepReadOnly = alreadyDone && !(repeatState.isRecurring && repeatState.isDueNow);
            const showHist = Boolean(historyOpen[step.id]);

            return (
              <div key={step.id} className={`w-step-card ${cs.done && !(repeatState.isRecurring && repeatState.lastTs && repeatState.isDueNow) ? 'done' : ''}`}>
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
                      cursor: stepReadOnly ? 'default' : 'pointer',
                      color: cs.done ? 'var(--w-green-ink)' : 'var(--w-ink)',
                    }}
                  >
                    <span className="w-num" style={{ color: 'var(--w-muted)', marginRight: 6 }}>
                      {i + 1}.
                    </span>
                    {tr(step.text)}
                    {step.isRequired === false && (
                      <span
                        style={{
                          marginLeft: 6,
                          fontSize: 11.5,
                          fontWeight: 700,
                          color: 'var(--w-muted)',
                        }}
                      >
                        {t('optional')}
                      </span>
                    )}
                  </div>

                  {(step.instructions || step.expectedOutcome || step.referenceUrl) && (
                    <div
                      style={{
                        marginTop: 6,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                        fontSize: 12.5,
                        fontWeight: 600,
                        color: 'var(--w-muted)',
                        lineHeight: 1.4,
                      }}
                    >
                      {step.instructions && <div>{tr(step.instructions)}</div>}
                      {step.expectedOutcome && (
                        <div style={{ color: 'var(--w-ink)', opacity: 0.78 }}>
                          Expected: {tr(step.expectedOutcome)}
                        </div>
                      )}
                      {step.referenceUrl &&
                        (String(step.referenceType || '').startsWith('image/') ||
                        /\.(png|jpe?g|webp|gif)(\?|$)/i.test(step.referenceUrl) ? (
                          <a
                            href={step.referenceUrl}
                            target="_blank"
                            rel="noreferrer"
                            style={{ display: 'inline-block', marginTop: 2, width: 'fit-content' }}
                          >
                            <img
                              src={step.referenceUrl}
                              alt={step.referenceName || 'Reference'}
                              style={{
                                maxWidth: 160,
                                maxHeight: 100,
                                objectFit: 'cover',
                                borderRadius: 10,
                                border: '1px solid #e2e8f0',
                                display: 'block',
                              }}
                            />
                          </a>
                        ) : (
                          <a
                            href={step.referenceUrl}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              color: 'var(--w-tab-accent)',
                              fontWeight: 800,
                              textDecoration: 'none',
                              width: 'fit-content',
                            }}
                          >
                            <Paperclip size={13} />
                            <span>{step.referenceName || 'View reference'}</span>
                            <ExternalLink size={12} />
                          </a>
                        ))}
                    </div>
                  )}

                  {/* Cash Denomination Counter (no POS target required) */}
                  {stepType === 'cash' && (
                    <div style={{ marginTop: 10, padding: 12, borderRadius: 14, background: 'rgba(255,255,255,0.72)', border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 800, color: 'var(--w-muted)' }}>
                          <Banknote size={14} /> Count drawer bills & coins
                        </span>
                        <span className="w-num" style={{ fontSize: 16, fontWeight: 900, color: '#065f46' }}>
                          {formatCashAmount(cashTotal)}
                        </span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                        {CASH_DENOMINATIONS.map((denom) => (
                          <label key={denom} style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12, fontWeight: 800, color: 'var(--w-muted)' }}>
                            <span className="w-num">₹{denom}</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              autoComplete="off"
                              disabled={stepReadOnly}
                              className="w-input w-num"
                              style={{ minHeight: 38, fontSize: 14, padding: '0 8px', background: '#fff' }}
                              value={cs.cash_counts?.[denom] ?? ''}
                              onFocus={(e) => {
                                if (e.target.value === '0') e.target.select();
                              }}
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
                          <span className="w-num" style={{ fontSize: 13.5, fontWeight: 900, color: invDiff < 0 ? '#dc2626' : '#065f46' }}>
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
                            disabled={stepReadOnly}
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
                            disabled={stepReadOnly}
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
                          <span style={{ fontSize: 12.5, fontWeight: 900, color: tempEval.ok ? '#065f46' : '#dc2626' }}>
                            {tempEval.label}
                          </span>
                        )}
                      </div>
                      <input
                        type="number"
                        step="0.1"
                        inputMode="decimal"
                        disabled={stepReadOnly}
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
                              color: expEval.status === 'expired' ? '#dc2626' : expEval.status === 'soon' ? '#dc2626' : '#065f46',
                            }}
                          >
                            {expEval.label}
                          </span>
                        )}
                      </div>
                      <div className="m-grid-2">
                        <input
                          type="date"
                          disabled={stepReadOnly}
                          className="w-input w-num"
                          style={{ minHeight: 40, fontSize: 14, background: '#fff' }}
                          value={cs.expiry_date ?? ''}
                          onChange={(e) => updateStructured(step, { expiry_date: e.target.value })}
                        />
                        <input
                          disabled={stepReadOnly}
                          className="w-input"
                          style={{ minHeight: 40, fontSize: 14, background: '#fff' }}
                          value={cs.expiry_note ?? ''}
                          onChange={(e) => updateStructured(step, { expiry_note: e.target.value })}
                          placeholder="Batch / note (opt)"
                        />
                      </div>
                    </div>
                  )}

                  {/* Yes / No */}
                  {stepType === 'yes_no' && (
                    <div style={{ marginTop: 10, padding: 12, borderRadius: 14, background: 'rgba(255,255,255,0.72)', border: '1px solid #e2e8f0' }}>
                      <div className="m-grid-2">
                        {[
                          { val: 'yes', label: 'Yes', activeBg: '#16a34a', activeBorder: '#16a34a', activeColor: '#ffffff' },
                          { val: 'no', label: 'No', activeBg: '#dc2626', activeBorder: '#dc2626', activeColor: '#ffffff' },
                        ].map((opt) => {
                          const selected = cs.answer === opt.val;
                          return (
                            <button
                              key={opt.val}
                              type="button"
                              disabled={stepReadOnly}
                              className="w-btn w-btn-subtle w-btn-sm"
                              style={{
                                minHeight: 40,
                                background: selected ? opt.activeBg : '#fff',
                                borderColor: selected ? opt.activeBorder : '#e2e8f0',
                                color: selected ? opt.activeColor : 'var(--w-ink)',
                              }}
                              onClick={() => updateStructured(step, { answer: opt.val })}
                            >
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                      {(step.requireNoteOn === cs.answer || cs.note) && (
                        <input
                          disabled={stepReadOnly}
                          className="w-input"
                          style={{ minHeight: 38, fontSize: 13.5, marginTop: 8, background: '#fff' }}
                          value={cs.note ?? ''}
                          onChange={(e) => updateStructured(step, { note: e.target.value })}
                          placeholder={
                            step.requireNoteOn === cs.answer
                              ? `Add required note for "${cs.answer === 'yes' ? 'Yes' : 'No'}"`
                              : 'Note (optional)'
                          }
                        />
                      )}
                    </div>
                  )}

                  {/* Text Response */}
                  {stepType === 'text' && (
                    <div style={{ marginTop: 10, padding: 12, borderRadius: 14, background: 'rgba(255,255,255,0.72)', border: '1px solid #e2e8f0' }}>
                      {step.multiline !== false ? (
                        <textarea
                          rows={2}
                          disabled={stepReadOnly}
                          className="w-input"
                          style={{ padding: '10px 12px', fontSize: 14, background: '#fff', resize: 'vertical' }}
                          value={cs.text_value ?? ''}
                          onChange={(e) => updateStructured(step, { text_value: e.target.value })}
                          placeholder="Write your response..."
                        />
                      ) : (
                        <input
                          disabled={stepReadOnly}
                          className="w-input"
                          style={{ minHeight: 40, fontSize: 14, background: '#fff' }}
                          value={cs.text_value ?? ''}
                          onChange={(e) => updateStructured(step, { text_value: e.target.value })}
                          placeholder="Write your response..."
                        />
                      )}
                      {step.minLength > 0 && (
                        <div className="w-num" style={{ marginTop: 5, fontSize: 12, fontWeight: 700, color: 'var(--w-muted)' }}>
                          {(cs.text_value || '').trim().length}/{step.minLength} chars min
                        </div>
                      )}
                    </div>
                  )}

                  {/* Number Input */}
                  {stepType === 'number' && (() => {
                    const hasNum = cs.number_value !== '' && cs.number_value !== undefined && cs.number_value !== null;
                    const num = Number(cs.number_value);
                    const outLow = hasNum && step.minVal !== undefined && num < Number(step.minVal);
                    const outHigh = hasNum && step.maxVal !== undefined && num > Number(step.maxVal);
                    const outOfRange = outLow || outHigh;
                    return (
                      <div style={{ marginTop: 10, padding: 12, borderRadius: 14, background: 'rgba(255,255,255,0.72)', border: '1px solid #e2e8f0' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                          <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--w-muted)' }}>
                            Enter value{step.unit ? ` (${step.unit})` : ''}
                            {(step.minVal !== undefined || step.maxVal !== undefined) && (
                              <span className="w-num"> · Range {step.minVal ?? '—'}–{step.maxVal ?? '—'}</span>
                            )}
                          </span>
                          {hasNum && outOfRange && (
                            <span style={{ fontSize: 12, fontWeight: 900, color: '#b91c1c' }}>Out of range</span>
                          )}
                        </div>
                        <input
                          type="number"
                          step="any"
                          inputMode="decimal"
                          disabled={stepReadOnly}
                          className="w-input w-num"
                          style={{ minHeight: 40, fontSize: 15, background: '#fff' }}
                          value={cs.number_value ?? ''}
                          onChange={(e) => updateStructured(step, { number_value: e.target.value })}
                          placeholder="0"
                        />
                      </div>
                    );
                  })()}

                  {/* Multiple Choice */}
                  {stepType === 'multi_choice' && (() => {
                    const options = Array.isArray(step.options) ? step.options : [];
                    const selected = Array.isArray(cs.choices) ? cs.choices : cs.choice ? [cs.choice] : [];
                    return (
                      <div style={{ marginTop: 10, padding: 12, borderRadius: 14, background: 'rgba(255,255,255,0.72)', border: '1px solid #e2e8f0' }}>
                        {options.length === 0 ? (
                          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--w-muted)' }}>
                            No options configured for this step.
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                            {options.map((opt) => {
                              const active = selected.includes(opt);
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  disabled={stepReadOnly}
                                  className="w-btn w-btn-subtle w-btn-sm"
                                  style={{
                                    minHeight: 38,
                                    padding: '0 12px',
                                    background: active ? '#141414' : 'rgba(255, 255, 255, 0.86)',
                                    borderColor: active ? '#141414' : 'rgba(20, 20, 20, 0.14)',
                                    color: active ? '#ffffff' : 'var(--w-ink)',
                                  }}
                                  onClick={() => toggleChoice(step, opt)}
                                >
                                  {active && <Check size={14} strokeWidth={2.8} />}
                                  <span>{opt}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {step.allowMultiple && (
                          <div style={{ marginTop: 6, fontSize: 11.5, fontWeight: 700, color: 'var(--w-muted)' }}>
                            Select all that apply
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Video Upload */}
                  {stepType === 'video' && (
                    <div style={{ marginTop: 10, padding: 12, borderRadius: 14, background: 'rgba(255,255,255,0.72)', border: '1px solid #e2e8f0' }}>
                      {cs.video_url ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <video
                            src={cs.video_url}
                            controls
                            playsInline
                            style={{ width: '100%', maxHeight: 220, borderRadius: 12, background: '#000' }}
                          />
                          {!stepReadOnly && (
                            <button
                              type="button"
                              className="w-btn w-btn-subtle w-btn-sm"
                              onClick={() => videoInputRefs.current[step.id]?.click()}
                              disabled={busy}
                            >
                              <Video size={14} />
                              <span>{uploadingStepId === step.id ? 'Uploading...' : 'Replace video'}</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="w-btn w-btn-primary w-btn-sm w-btn-full"
                          onClick={() => videoInputRefs.current[step.id]?.click()}
                          disabled={busy}
                        >
                          <Video size={15} />
                          <span>{uploadingStepId === step.id ? 'Uploading...' : 'Record or upload video'}</span>
                        </button>
                      )}
                      <input
                        ref={(el) => {
                          videoInputRefs.current[step.id] = el;
                        }}
                        type="file"
                        accept="video/*"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          if (e.target.files?.[0]) handleEvidenceUpload(step, e.target.files[0], 'video');
                          e.target.value = '';
                        }}
                      />
                    </div>
                  )}

                  {/* File / Document Upload */}
                  {stepType === 'file' && (
                    <div style={{ marginTop: 10, padding: 12, borderRadius: 14, background: 'rgba(255,255,255,0.72)', border: '1px solid #e2e8f0' }}>
                      {cs.file_url ? (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                          <a
                            href={cs.file_url}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              fontSize: 13.5,
                              fontWeight: 800,
                              color: '#141414',
                              textDecoration: 'none',
                              minWidth: 0,
                            }}
                          >
                            <FileText size={16} style={{ flexShrink: 0 }} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 190 }}>
                              {cs.file_name || 'Attached document'}
                            </span>
                          </a>
                          {!stepReadOnly && (
                            <button
                              type="button"
                              className="w-btn w-btn-subtle w-btn-sm"
                              style={{ minHeight: 34, padding: '0 10px' }}
                              onClick={() => fileInputRefs.current[step.id]?.click()}
                              disabled={busy}
                            >
                              Replace
                            </button>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="w-btn w-btn-primary w-btn-sm w-btn-full"
                          onClick={() => fileInputRefs.current[step.id]?.click()}
                          disabled={busy}
                        >
                          <Paperclip size={15} />
                          <span>{uploadingStepId === step.id ? 'Uploading...' : 'Attach file or document'}</span>
                        </button>
                      )}
                      <input
                        ref={(el) => {
                          fileInputRefs.current[step.id] = el;
                        }}
                        type="file"
                        accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,image/*"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          if (e.target.files?.[0]) handleEvidenceUpload(step, e.target.files[0], 'file');
                          e.target.value = '';
                        }}
                      />
                    </div>
                  )}

                  {/* Signature / Acknowledgement */}
                  {stepType === 'signature' && (
                    <div style={{ marginTop: 10, padding: 12, borderRadius: 14, background: 'rgba(255,255,255,0.72)', border: '1px solid #e2e8f0' }}>
                      <SignaturePad
                        value={cs.signature_data || ''}
                        disabled={stepReadOnly}
                        onChange={(dataUrl) => updateStructured(step, { signature_data: dataUrl })}
                      />
                      <input
                        disabled={stepReadOnly}
                        className="w-input"
                        style={{ minHeight: 38, fontSize: 13.5, marginTop: 8, background: '#fff' }}
                        value={cs.signed_name ?? ''}
                        onChange={(e) => updateStructured(step, { signed_name: e.target.value })}
                        placeholder="Or type full name to acknowledge"
                      />
                    </div>
                  )}

                  {/* Timer Task */}
                  {stepType === 'timer' && (
                    <div style={{ marginTop: 10, padding: 12, borderRadius: 14, background: 'rgba(255,255,255,0.72)', border: '1px solid #e2e8f0' }}>
                      <DynamicStepTimer
                        durationSec={step.durationSec || 60}
                        elapsedSec={cs.elapsed_sec || 0}
                        timerDone={Boolean(cs.timer_done)}
                        disabled={stepReadOnly}
                        onProgress={(sec) => updateStructured(step, { elapsed_sec: sec, timer_done: false })}
                        onComplete={(sec) => updateStructured(step, { elapsed_sec: sec, timer_done: true })}
                      />
                    </div>
                  )}

                  {/* Manager Approval Step */}
                  {stepType === 'approval' && (
                    <div style={{ marginTop: 10, padding: 12, borderRadius: 14, background: 'rgba(255,255,255,0.72)', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          fontSize: 13,
                          fontWeight: 800,
                          color: cs.approval_status === 'approved' ? '#065f46' : cs.approval_requested ? '#141414' : 'var(--w-muted)',
                        }}
                      >
                        <ShieldCheck size={16} />
                        <span>
                          {cs.approval_status === 'approved'
                            ? 'Approved by manager'
                            : cs.approval_requested
                            ? 'Awaiting manager approval'
                            : 'Needs manager sign-off'}
                        </span>
                      </span>
                      {!stepReadOnly && cs.approval_status !== 'approved' && (
                        <button
                          type="button"
                          className={`w-btn w-btn-sm ${cs.approval_requested ? 'w-btn-subtle' : 'w-btn-primary'}`}
                          style={{ minHeight: 34, padding: '0 12px' }}
                          onClick={() =>
                            updateStep(step.id, {
                              approval_requested: true,
                              approval_status: 'pending',
                              done: !step.requirePhoto || Boolean(cs.photo_url),
                            })
                          }
                        >
                          {cs.approval_requested ? 'Requested' : 'Request approval'}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Date & Time Input */}
                  {stepType === 'datetime' && (
                    <div style={{ marginTop: 10, padding: 12, borderRadius: 14, background: 'rgba(255,255,255,0.72)', border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 800, color: 'var(--w-muted)', marginBottom: 6 }}>
                        <Clock size={14} /> Select date & time
                      </div>
                      <input
                        type="datetime-local"
                        disabled={stepReadOnly}
                        className="w-input w-num"
                        style={{ minHeight: 40, fontSize: 14, background: '#fff' }}
                        value={cs.datetime_value ?? ''}
                        onChange={(e) => updateStructured(step, { datetime_value: e.target.value })}
                      />
                    </div>
                  )}

                  {/* Rating / Quality Score */}
                  {stepType === 'rating' && (() => {
                    const scale = Number(step.ratingScale) === 10 ? 10 : 5;
                    const currentRating = Number(cs.rating_value || 0);
                    const needsNote =
                      currentRating > 0 &&
                      step.requireNoteBelow !== undefined &&
                      currentRating <= Number(step.requireNoteBelow);
                    return (
                      <div style={{ marginTop: 10, padding: 12, borderRadius: 14, background: 'rgba(255,255,255,0.72)', border: '1px solid #e2e8f0' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 800, color: 'var(--w-muted)' }}>
                            <Star size={14} /> Rating (1–{scale})
                          </span>
                          {currentRating > 0 && (
                            <span className="w-num" style={{ fontSize: 13.5, fontWeight: 900, color: '#141414' }}>
                              {currentRating}/{scale}
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {Array.from({ length: scale }, (_, idx) => idx + 1).map((n) => {
                            const active = currentRating === n;
                            return (
                              <button
                                key={n}
                                type="button"
                                disabled={stepReadOnly}
                                className="w-btn w-btn-subtle w-btn-sm w-num"
                                style={{
                                  minWidth: 36,
                                  minHeight: 36,
                                  padding: '0 8px',
                                  background: active ? '#141414' : 'rgba(255, 255, 255, 0.86)',
                                  borderColor: active ? '#141414' : 'rgba(20, 20, 20, 0.14)',
                                  color: active ? '#ffffff' : 'var(--w-ink)',
                                }}
                                onClick={() => updateStructured(step, { rating_value: n })}
                              >
                                {n}
                              </button>
                            );
                          })}
                        </div>
                        {(needsNote || cs.note) && (
                          <input
                            disabled={stepReadOnly}
                            className="w-input"
                            style={{ minHeight: 38, fontSize: 13.5, marginTop: 8, background: '#fff' }}
                            value={cs.note ?? ''}
                            onChange={(e) => updateStructured(step, { note: e.target.value })}
                            placeholder={
                              needsNote
                                ? `Add required comment for rating ${currentRating}`
                                : 'Comment (optional)'
                            }
                          />
                        )}
                      </div>
                    );
                  })()}

                  {(step.requirePhoto || stepType === 'photo') && (() => {
                    const maxPhotos = Math.max(1, Math.min(5, Number(step.maxPhotos) || 1));
                    const timerSec = [3, 5, 10].includes(Number(step.photoTimerSec)) ? Number(step.photoTimerSec) : 0;
                    const visiblePhotos = getVisiblePhotos(cs);
                    const canAddMore = !stepReadOnly && visiblePhotos.length < maxPhotos;
                    const isRedoPrompt = !alreadyDone && review?.status === 'rejected' && visiblePhotos.length === 0;
                    return (
                      <div style={{ marginTop: 10 }}>
                        {visiblePhotos.length > 0 && (
                          <div className="w-photo-grid">
                            {visiblePhotos.map((photo, pIdx) => (
                              <div key={`${photo.url}-${pIdx}`} className="w-photo-thumb-wrap">
                                <img
                                  src={photo.url}
                                  alt={`Proof ${pIdx + 1}`}
                                  className="w-photo-thumb"
                                />
                                {!stepReadOnly && (
                                  <button
                                    type="button"
                                    className="w-photo-remove-btn"
                                    onClick={() => removePhoto(step, pIdx)}
                                    aria-label={`Remove photo ${pIdx + 1}`}
                                  >
                                    <X size={13} />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {canAddMore && (
                          <button
                            type="button"
                            className={`w-btn ${visiblePhotos.length > 0 ? 'w-btn-subtle' : 'w-btn-primary'} w-btn-sm w-btn-full`}
                            style={visiblePhotos.length > 0 ? { marginTop: 8 } : undefined}
                            onClick={() => startCamera(step.id)}
                            disabled={busy}
                          >
                            <Camera size={15} />
                            <span>
                              {uploadingStepId === step.id
                                ? 'Uploading...'
                                : isRedoPrompt
                                ? `Take new photo${maxPhotos > 1 ? ` (0/${maxPhotos})` : ''}${timerSec > 0 ? ` · ${timerSec}s` : ''}`
                                : visiblePhotos.length > 0
                                ? `Add photo (${visiblePhotos.length}/${maxPhotos})${timerSec > 0 ? ` · ${timerSec}s` : ''}`
                                : `Take photo${maxPhotos > 1 ? ` (0/${maxPhotos})` : ''}${timerSec > 0 ? ` · ${timerSec}s` : ''}`}
                            </span>
                          </button>
                        )}

                        {!stepReadOnly && visiblePhotos.length >= maxPhotos && maxPhotos === 1 && (
                          <button
                            type="button"
                            className="w-btn w-btn-subtle w-btn-sm w-btn-full"
                            style={{ marginTop: 8 }}
                            onClick={() => startCamera(step.id)}
                            disabled={busy}
                          >
                            <Camera size={14} />
                            <span>{uploadingStepId === step.id ? 'Uploading...' : `Retake photo${timerSec > 0 ? ` · ${timerSec}s` : ''}`}</span>
                          </button>
                        )}

                      </div>
                    );
                  })()}

                  {/* Recurring Interval Step Status & History Log */}
                  {repeatState.isRecurring && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: '8px 11px',
                        borderRadius: 12,
                        background: repeatState.isDueNow && repeatState.lastTs ? '#ffffff' : 'rgba(255, 255, 255, 0.72)',
                        border: `1.5px solid ${repeatState.isDueNow && repeatState.lastTs ? '#dc2626' : 'rgba(20, 20, 20, 0.14)'}`,
                        fontSize: 12.5,
                        fontWeight: 700,
                        color: repeatState.isDueNow && repeatState.lastTs ? '#dc2626' : '#141414',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                        <span className="w-num" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <RotateCw size={13} />
                          {repeatState.lastTs
                            ? repeatState.isDueNow
                              ? `Next check due now (every ${formatIntervalMinutes(repeatState.intervalMin)})`
                              : `Next check at ${new Date(repeatState.nextDueAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                            : `Repeats every ${formatIntervalMinutes(repeatState.intervalMin)}`}
                        </span>
                        {(!stepReadOnly || repeatState.isDueNow) && (
                          <button
                            type="button"
                            className="w-btn w-btn-primary w-btn-sm"
                            style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }}
                            onClick={() => logRecurringCheck(step)}
                          >
                            {repeatState.lastTs ? 'Log next check' : 'Log check'}
                          </button>
                        )}
                      </div>
                      {repeatState.history.length > 0 && (
                        <div>
                          <button
                            type="button"
                            onClick={() => setHistoryOpen((prev) => ({ ...prev, [step.id]: !prev[step.id] }))}
                            style={{ border: 0, background: 'transparent', color: 'inherit', fontFamily: 'inherit', fontSize: 12, fontWeight: 800, cursor: 'pointer', padding: 0, textDecoration: 'underline' }}
                          >
                            {showHist ? 'Hide' : 'Show'} today&apos;s checks ({repeatState.history.length})
                          </button>
                          {showHist && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 5 }}>
                              {repeatState.history.map((h, hIdx) => (
                                <div key={`${h.ts}-${hIdx}`} className="w-num" style={{ fontSize: 12, color: 'var(--w-ink)', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                                  <span>{h.summary || 'Checked'}</span>
                                  <span style={{ color: 'var(--w-muted)' }}>
                                    {new Date(h.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {stepError?.stepId === step.id && stepError.message && (
                    <div role="status" className="w-step-inline-note">
                      <Info size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                      <span>{stepError.message}</span>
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
        </div>
      </main>

      <div className="w-runner-footer">
        <div className="w-runner-footer-inner">
          {finishError && (
            <div
              role="alert"
              style={{
                marginBottom: 8,
                padding: '9px 12px',
                borderRadius: 12,
                background: '#fef2f2',
                border: '1px solid #dc2626',
                color: '#b91c1c',
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              {finishError}
            </div>
          )}
          {alreadyDone ? (
            <button type="button" className="w-btn w-btn-subtle w-btn-full" onClick={handleBack}>
              {t('backToTasks')}
            </button>
          ) : (
            <button
              type="button"
              className="w-btn w-btn-green w-btn-full"
              onClick={finish}
              disabled={!allDone || busy}
            >
              <Check size={17} strokeWidth={2.8} />
              <span>{allDone ? (busy ? t('submitting') : t('markComplete')) : t('finishAllStepsFirst')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Live In-App Camera Viewfinder with Front/Back Switch & Timer Countdown */}
      {cameraStepId && (() => {
        const activeStep = steps.find((s) => s.id === cameraStepId);
        const timerSec = [3, 5, 10].includes(Number(activeStep?.photoTimerSec)) ? Number(activeStep.photoTimerSec) : 0;
        return (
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
                  <Camera size={18} />
                  <span>{cameraFacing === 'user' ? 'Front camera' : 'Back camera'}</span>
                  {timerSec > 0 && (
                    <span className="w-cam-timer-tag w-num">{timerSec}s timer</span>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    onClick={switchCameraFacing}
                    style={{
                      background: 'rgba(255,255,255,0.14)',
                      border: 'none',
                      color: '#fff',
                      cursor: 'pointer',
                      height: 36,
                      padding: '0 10px',
                      borderRadius: 10,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 12.5,
                      fontWeight: 700,
                    }}
                    aria-label="Switch camera"
                    title="Switch front/back camera"
                  >
                    <SwitchCamera size={16} />
                    <span>Flip</span>
                  </button>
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
              </div>

              <div style={{ position: 'relative', borderRadius: 14, overflow: 'hidden', background: '#000', minHeight: 280 }}>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    display: 'block',
                    transform: cameraFacing === 'user' ? 'scaleX(-1)' : undefined,
                  }}
                />
                {cameraCountdown > 0 && (
                  <div className="w-cam-countdown-overlay" aria-live="assertive">
                    <span className="w-cam-countdown-num w-num">{cameraCountdown}</span>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
                <button type="button" className="w-btn w-btn-subtle" onClick={closeCamera} style={{ flex: 1 }}>
                  Cancel
                </button>
                <button type="button" className="w-btn w-btn-green" onClick={snapPhoto} style={{ flex: 2 }}>
                  <Camera size={16} />
                  <span>
                    {cameraCountdown > 0
                      ? 'Stop timer'
                      : timerSec > 0
                      ? `Capture (${timerSec}s)`
                      : 'Snap photo'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {cameraPermError && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 10000, background: 'rgba(17, 19, 23, 0.82)' }}
          onClick={() => setCameraPermError(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Camera permission required"
        >
          <div
            className="perm-dialog-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="perm-hero-band is-danger">
              <div className="perm-hero-icon">
                <Camera size={26} />
              </div>
              <button
                type="button"
                className="review-hero-close"
                onClick={() => setCameraPermError(null)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>
            <div className="perm-dialog-body">
              <h3 className="perm-dialog-title">
                {cameraPermError.kind === 'unavailable'
                  ? 'Camera not available'
                  : 'Camera permission required'}
              </h3>
              <p className="perm-dialog-text">
                {cameraPermError.kind === 'unavailable'
                  ? 'No working camera was found on this device. Gallery uploads are disabled for photo proof steps.'
                  : 'Please allow camera access to take a live proof photo. Gallery uploads are disabled for task verification.'}
              </p>
              {cameraPermError.kind === 'denied' && (
                <div className="perm-hint-box">
                  Tap the lock/settings icon in your browser address bar, set Camera to <strong>Allow</strong>, then tap Try again.
                </div>
              )}
              <div className="perm-dialog-actions">
                <button
                  type="button"
                  className="review-pill-btn is-neutral"
                  onClick={() => setCameraPermError(null)}
                >
                  Close
                </button>
                <button
                  type="button"
                  className="review-pill-btn is-orange"
                  onClick={() => startCamera(cameraPermError.stepId)}
                >
                  <Camera size={16} />
                  <span>{cameraPermError.kind === 'denied' ? 'Allow camera' : 'Try again'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}