import { useState, useEffect, useRef } from 'react';
import { Check, Camera, Image, X } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { supabase } from '../lib/supabase.js';
import { dayKeyFor, computeProgress, isFullyComplete, uploadStepPhoto } from '../lib/api.js';

export default function WorkerSopRunner({ sop, completion: initialCompletion, onBack }) {
  const { profile } = useAuth();
  const [completion, setCompletion] = useState(initialCompletion || null);
  const [busy, setBusy] = useState(false);
  const [cameraStepId, setCameraStepId] = useState(null);

  const cameraRefs = useRef({});
  const galleryRefs = useRef({});
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const day = dayKeyFor(sop.type);

  // Clean up live camera stream when modal unmounts
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  // Ensure live video stream attaches to video element when camera opens
  useEffect(() => {
    if (cameraStepId && streamRef.current && videoRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [cameraStepId]);

  const startCamera = async (stepId) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      // Fall back to native camera/file picker if WebRTC API is unavailable
      cameraRefs.current[stepId]?.click();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      streamRef.current = stream;
      setCameraStepId(stepId);
    } catch (err) {
      console.warn('getUserMedia camera stream failed, falling back to native picker:', err);
      // Fall back to native file input if permission is denied or device camera is occupied
      cameraRefs.current[stepId]?.click();
    }
  };

  const closeCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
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

    canvas.toBlob((blob) => {
      if (blob) {
        const file = new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' });
        const stepId = cameraStepId;
        closeCamera();
        handlePhoto(stepId, file);
      }
    }, 'image/jpeg', 0.88);
  };

  // Ensure we have a completion row to update
  const ensureCompletion = async () => {
    if (completion) return completion;
    const { data, error } = await supabase
      .from('completions')
      .insert({
        sop_id: sop.id,
        worker_id: profile.id,
        day_key: day,
        step_completions: {}
      })
      .select()
      .single();
    if (error) {
      // Maybe a row already exists (created in parallel) — fetch it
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
      alert(error.message);
      return null;
    }
    setCompletion(data);
    return data;
  };

  const updateStep = async (stepId, patch) => {
    const c = await ensureCompletion();
    if (!c) return;
    const stepCs = c.step_completions || {};
    const newSteps = {
      ...stepCs,
      [stepId]: { ...(stepCs[stepId] || {}), ...patch, ts: Date.now() }
    };
    const { data, error } = await supabase
      .from('completions')
      .update({ step_completions: newSteps })
      .eq('id', c.id)
      .select()
      .single();
    if (error) { alert(error.message); return; }
    setCompletion(data);
  };

  const handlePhoto = async (stepId, file) => {
    setBusy(true);
    const { error, url, path } = await uploadStepPhoto({
      workerId: profile.id, sopId: sop.id, stepId, file
    });
    setBusy(false);
    if (error) { alert(error.message); return; }
    // Store both signed URL (for immediate display) and path (for re-signing later)
    await updateStep(stepId, { photo_url: url, photo_path: path });
  };

  const finish = async () => {
    if (!completion) return;
    const { data, error } = await supabase
      .from('completions')
      .update({ completed_at: new Date().toISOString() })
      .eq('id', completion.id)
      .select()
      .single();
    if (error) { alert(error.message); return; }
    setCompletion(data);
    onBack();
  };

  const allDone = isFullyComplete(sop, completion);
  const prog = computeProgress(sop, completion);
  const stepCs = completion?.step_completions || {};

  return (
    <div>
      <div className="worker-shell">
        <div className="worker-header">
          <button
            onClick={onBack}
            style={{
              background: 'transparent', border: 'none', color: 'rgba(245,241,234,0.7)',
              cursor: 'pointer', padding: 0, marginBottom: 8, fontSize: 13
            }}
          >← Back to tasks</button>
          <div className="display" style={{ fontSize: 22, marginBottom: 4 }}>{sop.title}</div>
          <div style={{ fontSize: 13, color: 'rgba(245,241,234,0.7)', marginBottom: 14 }}>{sop.description}</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 12 }}>
            <span>{prog.done} of {prog.total} done</span>
            <span>{prog.pct}%</span>
          </div>
          <div style={{ height: 4, background: 'rgba(245,241,234,0.2)', borderRadius: 2, overflow: 'hidden' }}>
            <div style={{ height: '100%', background: 'var(--accent)', width: `${prog.pct}%`, transition: 'width 0.3s' }} />
          </div>
        </div>

        {sop.steps.map((step, i) => {
          const cs = stepCs[step.id] || {};
          return (
            <div key={step.id} className="step-row">
              <div
                className={`checkbox ${cs.done ? 'checked' : ''}`}
                onClick={() => {
                  if (step.requirePhoto && !cs.photo_url && !cs.done) {
                    alert('Photo proof required for this step');
                    return;
                  }
                  updateStep(step.id, { done: !cs.done });
                }}
              >
                {cs.done && <Check size={16} />}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, lineHeight: 1.4 }}>
                  <span className="mono" style={{ marginRight: 6 }}>{i + 1}</span>
                  {step.text}
                </div>
                {step.requirePhoto && (
                  <div style={{ marginTop: 10 }}>
                    {cs.photo_url ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <img src={cs.photo_url} alt="Proof" className="photo-thumb" style={{ borderRadius: 6, objectFit: 'cover' }} />
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            className="btn btn-ghost"
                            style={{ flex: 1, fontSize: 12, padding: '6px 10px', justifyContent: 'center' }}
                            onClick={() => startCamera(step.id)}
                            disabled={busy}
                          >
                            <Camera size={13} style={{ marginRight: 4 }} /> Retake photo
                          </button>
                          <button
                            className="btn btn-ghost"
                            style={{ flex: 1, fontSize: 12, padding: '6px 10px', justifyContent: 'center' }}
                            onClick={() => galleryRefs.current[step.id]?.click()}
                            disabled={busy}
                          >
                            <Image size={13} style={{ marginRight: 4 }} /> Choose from gallery
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <button
                          className="btn btn-accent"
                          onClick={() => startCamera(step.id)}
                          disabled={busy}
                          style={{ width: '100%', justifyContent: 'center', padding: '10px 14px' }}
                        >
                          <Camera size={15} style={{ marginRight: 6 }} /> {busy ? 'Uploading...' : 'Take photo proof'}
                        </button>
                        <button
                          className="btn btn-ghost"
                          onClick={() => galleryRefs.current[step.id]?.click()}
                          disabled={busy}
                          style={{ width: '100%', justifyContent: 'center', fontSize: 12, color: 'var(--ink-mute)', border: '1px dashed var(--border)' }}
                        >
                          <Image size={13} style={{ marginRight: 6 }} /> Choose from gallery
                        </button>
                      </div>
                    )}

                    {/* Camera Input Fallback (opens native camera directly on mobile) */}
                    <input
                      ref={el => cameraRefs.current[step.id] = el}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      style={{ display: 'none' }}
                      onChange={e => {
                        if (e.target.files[0]) handlePhoto(step.id, e.target.files[0]);
                        e.target.value = '';
                      }}
                    />

                    {/* Gallery Input (opens photo library) */}
                    <input
                      ref={el => galleryRefs.current[step.id] = el}
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={e => {
                        if (e.target.files[0]) handlePhoto(step.id, e.target.files[0]);
                        e.target.value = '';
                      }}
                    />
                  </div>
                )}
                {cs.ts && cs.done && (
                  <div className="mono" style={{ marginTop: 6 }}>
                    ✓ {new Date(cs.ts).toLocaleTimeString()}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {!completion?.completed_at && (
          <button
            className="btn btn-accent"
            onClick={finish}
            disabled={!allDone}
            style={{
              width: '100%', justifyContent: 'center', marginTop: 16, padding: 16, fontSize: 15
            }}
          >
            {allDone ? 'Mark complete' : 'Finish all steps first'}
          </button>
        )}
        {completion?.completed_at && (
          <div className="card" style={{
            textAlign: 'center', marginTop: 16,
            background: 'var(--green-soft)', borderColor: 'var(--green)', color: 'var(--green)'
          }}>
            <Check size={20} /> <strong>Completed</strong> at {new Date(completion.completed_at).toLocaleTimeString()}
          </div>
        )}
      </div>

      {/* Live In-App Camera Viewfinder Modal */}
      {cameraStepId && (
        <div className="modal-backdrop" style={{ zIndex: 9999, background: 'rgba(0,0,0,0.9)' }}>
          <div className="modal" style={{ maxWidth: 480, padding: 16, background: '#111', color: '#fff', borderRadius: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ fontWeight: 600, fontSize: 16, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Camera size={18} /> Live Camera
              </div>
              <button
                onClick={closeCamera}
                style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', padding: 4 }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ position: 'relative', borderRadius: 8, overflow: 'hidden', background: '#000', minHeight: 280 }}>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 16 }}>
              <button
                className="btn btn-ghost"
                onClick={closeCamera}
                style={{ color: '#aaa' }}
              >
                Cancel
              </button>
              <button
                className="btn btn-accent"
                onClick={snapPhoto}
                style={{
                  borderRadius: 999, padding: '12px 24px', fontWeight: 600,
                  fontSize: 15, display: 'flex', alignItems: 'center', gap: 8
                }}
              >
                <Camera size={18} /> Snap Photo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}