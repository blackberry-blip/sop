import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  CalendarCheck2,
  Camera,
  Check,
  ChefHat,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Layers,
  LayoutGrid,
  LogOut,
  MessageSquare,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Thermometer,
  User,
  Users,
  X,
  XCircle,
} from 'lucide-react';

const STEPS_META = [
  { label: 'Worker opens task', duration: 1900 },
  { label: 'Check gas & vents', duration: 1400 },
  { label: 'Log chiller temp', duration: 1400 },
  { label: 'Capture photo proof', duration: 1600 },
  { label: 'Submit & notify manager', duration: 2400 },
  { label: 'Manager opens review', duration: 1800 },
  { label: 'Manager approves & notifies worker', duration: 2900 },
];

const INITIAL_CHECKS = { gas: false, temp: false, photo: false };

const KITCHEN_COLOR = '#f1522a';
const SERVICE_COLOR = '#4a66d6';
const CLEANING_COLOR = '#0d9488';

export default function LiveDemoPhones({ brandName = 'Churmuri Task' }) {
  const [mobileFocus, setMobileFocus] = useState('worker'); // worker | manager
  const [isPlaying, setIsPlaying] = useState(true);
  const [scene, setScene] = useState(0);

  // Worker real-app state
  const [workerTab, setWorkerTab] = useState('tasks'); // tasks | query | attendance | profile
  const [workerFilter, setWorkerFilter] = useState('active'); // active | completed | guides
  const [runnerOpen, setRunnerOpen] = useState(false);
  const [checks, setChecks] = useState(INITIAL_CHECKS);
  const [workerPush, setWorkerPush] = useState(null);

  // Manager real-app state
  const [managerTab, setManagerTab] = useState('today'); // today | tasks | team | sops
  const [managerFilter, setManagerFilter] = useState('pending'); // pending | completed | approved
  const [reviewOpen, setReviewOpen] = useState(false);
  const [managerPush, setManagerPush] = useState(null);

  // Shared workflow status
  const [taskStatus, setTaskStatus] = useState('active'); // active | submitted | approved | redo
  const [tapTarget, setTapTarget] = useState(null);

  const doneCount = (checks.gas ? 1 : 0) + (checks.temp ? 1 : 0) + (checks.photo ? 1 : 0);
  const pct = Math.round((doneCount / 3) * 100);

  const resetToStart = (keepPlaying = isPlaying) => {
    setScene(0);
    setWorkerTab('tasks');
    setWorkerFilter('active');
    setRunnerOpen(false);
    setChecks(INITIAL_CHECKS);
    setWorkerPush(null);
    setManagerTab('today');
    setManagerFilter('pending');
    setReviewOpen(false);
    setManagerPush(null);
    setTaskStatus('active');
    setTapTarget(null);
    setIsPlaying(keepPlaying);
  };

  // Drive live animated sequence
  useEffect(() => {
    if (!isPlaying) return undefined;

    let pulseTimer = null;
    const triggerTap = (target) => {
      setTapTarget(target);
      pulseTimer = window.setTimeout(() => setTapTarget(null), 650);
    };

    if (scene === 0) {
      setWorkerTab('tasks');
      setWorkerFilter('active');
      setRunnerOpen(false);
      setChecks(INITIAL_CHECKS);
      setWorkerPush(null);
      setManagerTab('today');
      setManagerFilter('pending');
      setReviewOpen(false);
      setManagerPush(null);
      setTaskStatus('active');
      const t = window.setTimeout(() => triggerTap('w-start'), 900);
      const next = window.setTimeout(() => setScene(1), STEPS_META[0].duration);
      return () => {
        window.clearTimeout(t);
        window.clearTimeout(next);
        if (pulseTimer) window.clearTimeout(pulseTimer);
      };
    }

    if (scene === 1) {
      setRunnerOpen(true);
      setMobileFocus('worker');
      const t = window.setTimeout(() => triggerTap('w-step-gas'), 600);
      const next = window.setTimeout(() => {
        setChecks((c) => ({ ...c, gas: true }));
        setScene(2);
      }, STEPS_META[1].duration);
      return () => {
        window.clearTimeout(t);
        window.clearTimeout(next);
        if (pulseTimer) window.clearTimeout(pulseTimer);
      };
    }

    if (scene === 2) {
      const t = window.setTimeout(() => triggerTap('w-step-temp'), 600);
      const next = window.setTimeout(() => {
        setChecks((c) => ({ ...c, temp: true }));
        setScene(3);
      }, STEPS_META[2].duration);
      return () => {
        window.clearTimeout(t);
        window.clearTimeout(next);
        if (pulseTimer) window.clearTimeout(pulseTimer);
      };
    }

    if (scene === 3) {
      const t = window.setTimeout(() => triggerTap('w-step-photo'), 650);
      const next = window.setTimeout(() => {
        setChecks((c) => ({ ...c, photo: true }));
        setScene(4);
      }, STEPS_META[3].duration);
      return () => {
        window.clearTimeout(t);
        window.clearTimeout(next);
        if (pulseTimer) window.clearTimeout(pulseTimer);
      };
    }

    if (scene === 4) {
      const t = window.setTimeout(() => triggerTap('w-submit'), 650);
      const submitTimer = window.setTimeout(() => {
        setTaskStatus('submitted');
        setRunnerOpen(false);
        setWorkerFilter('completed');
        setManagerPush({
          id: Date.now(),
          variant: 'is-completed',
          title: 'Task completed',
          body: 'Raju finished Opening Kitchen (3/3)',
        });
        setManagerTab('today');
        setManagerFilter('completed');
        setMobileFocus('manager');
      }, 1150);
      const next = window.setTimeout(() => setScene(5), STEPS_META[4].duration);
      return () => {
        window.clearTimeout(t);
        window.clearTimeout(submitTimer);
        window.clearTimeout(next);
        if (pulseTimer) window.clearTimeout(pulseTimer);
      };
    }

    if (scene === 5) {
      const t = window.setTimeout(() => triggerTap('m-open-review'), 550);
      const openTimer = window.setTimeout(() => {
        setReviewOpen(true);
      }, 1050);
      const next = window.setTimeout(() => setScene(6), STEPS_META[5].duration);
      return () => {
        window.clearTimeout(t);
        window.clearTimeout(openTimer);
        window.clearTimeout(next);
        if (pulseTimer) window.clearTimeout(pulseTimer);
      };
    }

    if (scene === 6) {
      const t = window.setTimeout(() => triggerTap('m-approve'), 550);
      const approveTimer = window.setTimeout(() => {
        setTaskStatus('approved');
        setReviewOpen(false);
        setManagerPush(null);
        setManagerFilter('approved');
        setWorkerPush({
          id: Date.now(),
          variant: 'is-completed',
          title: 'Approved by manager',
          body: 'Opening Kitchen was verified & approved.',
        });
        setMobileFocus('worker');
      }, 1050);
      const next = window.setTimeout(() => setScene(0), STEPS_META[6].duration);
      return () => {
        window.clearTimeout(t);
        window.clearTimeout(approveTimer);
        window.clearTimeout(next);
        if (pulseTimer) window.clearTimeout(pulseTimer);
      };
    }

    return undefined;
  }, [isPlaying, scene]);

  const pauseAuto = () => {
    setIsPlaying(false);
    setTapTarget(null);
  };

  const handleToggleStep = (key) => {
    pauseAuto();
    setChecks((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (taskStatus === 'approved' || taskStatus === 'redo') {
        setTaskStatus('active');
      }
      return next;
    });
  };

  const handleManualSubmit = () => {
    pauseAuto();
    setChecks({ gas: true, temp: true, photo: true });
    setTaskStatus('submitted');
    setRunnerOpen(false);
    setWorkerFilter('completed');
    setWorkerPush(null);
    setManagerTab('today');
    setManagerFilter('completed');
    setManagerPush({
      id: Date.now(),
      variant: 'is-completed',
      title: 'Task completed',
      body: 'Raju finished Opening Kitchen (3/3)',
    });
  };

  const handleManualApprove = () => {
    pauseAuto();
    setTaskStatus('approved');
    setReviewOpen(false);
    setManagerFilter('approved');
    setManagerPush(null);
    setWorkerFilter('completed');
    setWorkerPush({
      id: Date.now(),
      variant: 'is-completed',
      title: 'Approved by manager',
      body: 'Opening Kitchen was verified & approved.',
    });
  };

  const handleManualRedo = () => {
    pauseAuto();
    setTaskStatus('redo');
    setReviewOpen(false);
    setManagerFilter('pending');
    setManagerPush(null);
    setWorkerFilter('active');
    setWorkerPush({
      id: Date.now(),
      variant: 'is-overdue',
      title: 'Redo requested',
      body: 'Opening Kitchen — retake grill photo clearly.',
    });
  };

  const workerOpenCount = taskStatus === 'active' || taskStatus === 'redo' ? 1 : 0;
  const workerDoneCount = taskStatus === 'submitted' || taskStatus === 'approved' ? 1 : 0;
  const mgrPendingCount = taskStatus === 'active' || taskStatus === 'redo' ? 1 : 0;
  const mgrReviewCount = taskStatus === 'submitted' ? 1 : 0;
  const mgrApprovedCount = taskStatus === 'approved' ? 1 : 0;

  return (
    <div className="ld-wrap">
      {/* Mobile switcher */}
      <div className="ph-mobile-switch" role="tablist" aria-label="Choose app preview">
        <button
          type="button"
          role="tab"
          aria-selected={mobileFocus === 'worker'}
          className={`ph-switch-btn ${mobileFocus === 'worker' ? 'is-active' : ''}`}
          onClick={() => {
            pauseAuto();
            setMobileFocus('worker');
          }}
        >
          Worker App
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileFocus === 'manager'}
          className={`ph-switch-btn ${mobileFocus === 'manager' ? 'is-active' : ''}`}
          onClick={() => {
            pauseAuto();
            setMobileFocus('manager');
          }}
        >
          Manager App
        </button>
      </div>

      {/* Dual Real-UI Phones */}
      <div className="ld-stage">
        {/* ================= WORKER PHONE (MATCHES ACTUAL WorkerView) ================= */}
        <div className={`ld-col ${mobileFocus === 'manager' ? 'is-mobile-hidden' : ''}`}>
          <div className="ld-caption">Worker app · Raju</div>
          <div className="ld-phone">
            <div className="ld-notch" aria-hidden="true" />
            <div className="ld-statusbar mkt-num">
              <span>9:04</span>
              <span>5G</span>
            </div>

            <div className={`ld-screen w-app w-theme-${workerTab}`}>
              {/* Push notification banner */}
              {workerPush && (
                <div
                  key={workerPush.id}
                  className={`sop-push-banner ld-push ${workerPush.variant}`}
                  onClick={() => setWorkerPush(null)}
                >
                  <div className="sop-push-banner-icon">
                    {(brandName || 'C').charAt(0).toUpperCase()}
                  </div>
                  <div className="sop-push-banner-body">
                    <div className="sop-push-banner-title">{workerPush.title}</div>
                    <div className="sop-push-banner-text">{workerPush.body}</div>
                  </div>
                </div>
              )}

              {/* Full-screen Task Runner overlay (matches WorkerSopRunner) */}
              {runnerOpen ? (
                <div className="ld-runner-overlay">
                  <div className="ld-runner-head">
                    <div className="ld-runner-head-row">
                      <button
                        type="button"
                        className="ld-runner-back"
                        onClick={() => {
                          pauseAuto();
                          setRunnerOpen(false);
                        }}
                        aria-label="Back to tasks"
                      >
                        <ArrowLeft size={16} />
                      </button>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="ld-runner-title">Opening Kitchen</div>
                        <div className="ld-runner-meta w-num">{doneCount} / 3 done</div>
                      </div>
                    </div>
                    <div className="w-progress" style={{ marginTop: 8 }}>
                      <div className="w-progress-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>

                  <div className="ld-runner-body">
                    <button
                      type="button"
                      className={`ld-step-card ${checks.gas ? 'is-done' : ''} ${tapTarget === 'w-step-gas' ? 'is-tapping' : ''}`}
                      onClick={() => handleToggleStep('gas')}
                    >
                      <span className="ld-check">{checks.gas && <Check size={12} strokeWidth={3} />}</span>
                      <span className="ld-step-text">1. Check gas lines &amp; hood vents</span>
                      {tapTarget === 'w-step-gas' && <span className="ld-tap-ring" aria-hidden="true" />}
                    </button>

                    <button
                      type="button"
                      className={`ld-step-card ${checks.temp ? 'is-done' : ''} ${tapTarget === 'w-step-temp' ? 'is-tapping' : ''}`}
                      onClick={() => handleToggleStep('temp')}
                    >
                      <span className="ld-check">{checks.temp && <Check size={12} strokeWidth={3} />}</span>
                      <span className="ld-step-text">2. Walk-in chiller temp</span>
                      <span className="ld-step-pill w-num">
                        <Thermometer size={11} />
                        <span>3.5°C</span>
                      </span>
                      {tapTarget === 'w-step-temp' && <span className="ld-tap-ring" aria-hidden="true" />}
                    </button>

                    <button
                      type="button"
                      className={`ld-step-card ${checks.photo ? 'is-done' : ''} ${tapTarget === 'w-step-photo' ? 'is-tapping' : ''}`}
                      onClick={() => handleToggleStep('photo')}
                    >
                      <span className="ld-check">{checks.photo && <Check size={12} strokeWidth={3} />}</span>
                      <span className="ld-step-text">3. Photo of clean grill</span>
                      <span className={`ld-step-pill ${checks.photo ? 'is-green' : ''}`}>
                        <Camera size={11} />
                        <span>{checks.photo ? 'Saved' : 'Snap'}</span>
                      </span>
                      {tapTarget === 'w-step-photo' && <span className="ld-tap-ring" aria-hidden="true" />}
                    </button>
                  </div>

                  <div className="ld-runner-foot">
                    <button
                      type="button"
                      className={`w-btn w-btn-full ld-submit-pill ${doneCount === 3 ? 'w-btn-green' : 'w-btn-primary'} ${tapTarget === 'w-submit' ? 'is-tapping' : ''}`}
                      onClick={handleManualSubmit}
                    >
                      <Check size={15} strokeWidth={3} />
                      <span>{doneCount === 3 ? 'Mark complete' : 'Finish all steps first'}</span>
                      {tapTarget === 'w-submit' && <span className="ld-tap-ring" aria-hidden="true" />}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Main Scroll Area */}
                  <div className="ld-main">
                    {workerTab === 'tasks' ? (
                      <div className="ld-view-stack">
                        {/* Exact Greeting Box */}
                        <section className="w-greeting-box ld-greeting">
                          <h3 className="w-greeting-title ld-greeting-title">Good morning, Raju</h3>
                          <p className="w-greeting-sub ld-greeting-sub">
                            In since 09:04 am · {workerOpenCount > 0 ? '1 task ready' : 'All caught up!'}
                          </p>
                          <button
                            type="button"
                            className="w-greeting-checkin-btn is-checkout ld-checkout-btn"
                            onClick={pauseAuto}
                          >
                            <LogOut size={12} />
                            <span>Check out</span>
                          </button>
                        </section>

                        {/* Actual 3-way filter bar: Active / Completed / Guides */}
                        <div className="w-filter-bar ld-filter-bar">
                          <div className="w-filter-row ld-filter-row">
                            <button
                              type="button"
                              className={`w-filter-btn w-num ld-filter-btn-sm ${workerFilter === 'active' ? 'active' : ''}`}
                              onClick={() => {
                                pauseAuto();
                                setWorkerFilter('active');
                              }}
                            >
                              Active ({workerOpenCount})
                            </button>
                            <button
                              type="button"
                              className={`w-filter-btn w-num ld-filter-btn-sm ${workerFilter === 'completed' ? 'active' : ''}`}
                              onClick={() => {
                                pauseAuto();
                                setWorkerFilter('completed');
                              }}
                            >
                              Done ({workerDoneCount})
                            </button>
                            <button
                              type="button"
                              className={`w-filter-btn w-num ld-filter-btn-sm ${workerFilter === 'guides' ? 'active' : ''}`}
                              onClick={() => {
                                pauseAuto();
                                setWorkerFilter('guides');
                              }}
                            >
                              <BookOpen size={10} style={{ marginRight: 2 }} />
                              Guides
                            </button>
                          </div>
                        </div>

                        {/* Solid Department-Colored Task Cards (matches real WorkerView) */}
                        {workerFilter === 'guides' ? (
                          <div className="ld-view-stack" style={{ gap: 8 }}>
                            <div className="ld-guide-card">
                              <span className="ld-guide-icon">
                                <ChefHat size={15} />
                              </span>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div className="ld-guide-title">Butter Chicken Masala</div>
                                <div className="ld-guide-meta w-num">Curry · 8 items · 25 min</div>
                              </div>
                            </div>
                            <div className="ld-guide-card">
                              <span className="ld-guide-icon">
                                <ChefHat size={15} />
                              </span>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div className="ld-guide-title">Classic Masala Chai</div>
                                <div className="ld-guide-meta w-num">Tea Bar · 5 items · 8 min</div>
                              </div>
                            </div>
                          </div>
                        ) : workerFilter === 'active' ? (
                          workerOpenCount > 0 ? (
                            <div
                              className={`w-task-card dept-solid-card ld-solid-card ${taskStatus === 'redo' ? 'is-overdue-ring' : ''}`}
                              style={{ background: KITCHEN_COLOR }}
                            >
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div className="ld-solid-title">
                                  {taskStatus === 'redo' && (
                                    <span className="w-redo-badge ld-redo-badge">Redo</span>
                                  )}
                                  Opening Kitchen
                                </div>
                                <div className="m-meta-line ld-solid-meta w-num">
                                  Kitchen · {doneCount}/3 steps · Photo
                                </div>
                                {taskStatus === 'redo' ? (
                                  <div className="w-redo-reason-box ld-solid-reason">
                                    Retake grill photo clearly.
                                  </div>
                                ) : (
                                  <div className="ld-solid-due w-num">
                                    <Clock size={10} />
                                    <span>Due 11:00 AM</span>
                                  </div>
                                )}
                                {doneCount > 0 && (
                                  <div className="w-progress" style={{ marginTop: 6 }}>
                                    <div className="w-progress-fill" style={{ width: `${pct}%` }} />
                                  </div>
                                )}
                              </div>
                              <button
                                type="button"
                                className={`w-btn w-btn-subtle w-btn-sm ld-action-btn ${tapTarget === 'w-start' ? 'is-tapping' : ''}`}
                                onClick={() => {
                                  pauseAuto();
                                  setRunnerOpen(true);
                                }}
                              >
                                {taskStatus === 'redo' ? 'Redo' : doneCount > 0 ? 'Continue' : 'Start'}
                                {tapTarget === 'w-start' && <span className="ld-tap-ring" aria-hidden="true" />}
                              </button>
                            </div>
                          ) : (
                            <div className="w-card ld-empty-card">
                              <div className="ld-empty-title">All caught up</div>
                              <div className="ld-empty-sub">No pending tasks right now.</div>
                            </div>
                          )
                        ) : workerDoneCount > 0 ? (
                          <div
                            className="w-task-card dept-solid-card ld-solid-card"
                            style={{ background: taskStatus === 'approved' ? '#16a34a' : KITCHEN_COLOR }}
                          >
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div className="ld-solid-title">Opening Kitchen</div>
                              <div className="m-meta-line ld-solid-meta w-num">
                                {taskStatus === 'approved'
                                  ? 'Approved by manager'
                                  : '3/3 submitted · awaiting review'}
                              </div>
                            </div>
                            <span className="w-btn w-btn-sm w-btn-subtle ld-action-btn">
                              {taskStatus === 'approved' ? (
                                <ShieldCheck size={12} strokeWidth={2.5} />
                              ) : (
                                <Check size={12} strokeWidth={3} />
                              )}
                              <span>{taskStatus === 'approved' ? 'Approved' : 'Sent'}</span>
                            </span>
                          </div>
                        ) : (
                          <div className="w-card ld-empty-card">
                            <div className="ld-empty-title">Nothing completed yet</div>
                            <div className="ld-empty-sub">Finish a task to submit for review.</div>
                          </div>
                        )}
                      </div>
                    ) : workerTab === 'query' ? (
                      <div className="ld-view-stack">
                        <div className="w-greeting-box ld-greeting">
                          <h3 className="w-greeting-title ld-greeting-title">Queries</h3>
                          <p className="w-greeting-sub ld-greeting-sub">Flag issues directly to your manager</p>
                        </div>
                        <div className="w-card ld-empty-card">
                          <div className="ld-empty-title">No open queries</div>
                          <div className="ld-empty-sub">Report low stock or broken gear in one tap.</div>
                        </div>
                      </div>
                    ) : workerTab === 'attendance' ? (
                      <div className="ld-view-stack">
                        <div className="w-greeting-box ld-greeting">
                          <h3 className="w-greeting-title ld-greeting-title">Attendance</h3>
                          <p className="w-greeting-sub ld-greeting-sub">Checked in at 09:04 AM</p>
                        </div>
                        <div className="ld-two-stats">
                          <div className="w-card ld-stat-box">
                            <span>Present</span>
                            <strong className="w-num" style={{ color: '#065f46' }}>22 days</strong>
                          </div>
                          <div className="w-card ld-stat-box">
                            <span>Leaves</span>
                            <strong className="w-num">1 day</strong>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="ld-view-stack">
                        <div className="w-greeting-box ld-greeting">
                          <h3 className="w-greeting-title ld-greeting-title">Raju Nair</h3>
                          <p className="w-greeting-sub ld-greeting-sub">Line cook · Kitchen</p>
                        </div>
                        <div className="ld-two-stats">
                          <div className="w-card ld-stat-box">
                            <span>Work rating</span>
                            <strong style={{ color: 'var(--w-green-ink)' }}>Excellent</strong>
                          </div>
                          <div className="w-card ld-stat-box">
                            <span>Tasks done</span>
                            <strong className="w-num">148</strong>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Exact 4-tab Floating Frosted Bottom Nav */}
                  <nav className="w-bottom-nav ld-bottom-nav" aria-label="Worker app tabs">
                    <button
                      type="button"
                      className={`w-nav-item ld-nav-item ${workerTab === 'tasks' ? 'active' : ''}`}
                      onClick={() => {
                        pauseAuto();
                        setWorkerTab('tasks');
                      }}
                    >
                      <ClipboardList size={16} />
                      <span>Tasks</span>
                      <span className="w-nav-indicator" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={`w-nav-item ld-nav-item ${workerTab === 'query' ? 'active' : ''}`}
                      onClick={() => {
                        pauseAuto();
                        setWorkerTab('query');
                      }}
                    >
                      <MessageSquare size={16} />
                      <span>Query</span>
                      <span className="w-nav-indicator" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={`w-nav-item ld-nav-item ${workerTab === 'attendance' ? 'active' : ''}`}
                      onClick={() => {
                        pauseAuto();
                        setWorkerTab('attendance');
                      }}
                    >
                      <CalendarCheck2 size={16} />
                      <span>Log</span>
                      <span className="w-nav-indicator" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={`w-nav-item ld-nav-item ${workerTab === 'profile' ? 'active' : ''}`}
                      onClick={() => {
                        pauseAuto();
                        setWorkerTab('profile');
                      }}
                    >
                      <User size={16} />
                      <span>Profile</span>
                      <span className="w-nav-indicator" aria-hidden="true" />
                    </button>
                  </nav>
                </>
              )}
            </div>
            <div className="ld-home-bar" aria-hidden="true" />
          </div>
        </div>

        {/* Live Sync Bridge Indicator */}
        <div className="ld-sync-bridge" aria-hidden="true">
          <div className={`ld-sync-dot ${scene === 4 || scene === 6 ? 'is-pulse' : ''}`} />
          <span>{scene === 4 ? 'Submitted' : scene === 6 ? 'Approved' : 'Live sync'}</span>
          <div className={`ld-sync-dot ${scene === 4 || scene === 6 ? 'is-pulse' : ''}`} />
        </div>

        {/* ================= MANAGER PHONE (MATCHES ACTUAL ManagerView) ================= */}
        <div className={`ld-col ${mobileFocus === 'worker' ? 'is-mobile-hidden' : ''}`}>
          <div className="ld-caption">Manager app · Priya</div>
          <div className="ld-phone">
            <div className="ld-notch" aria-hidden="true" />
            <div className="ld-statusbar mkt-num">
              <span>9:05</span>
              <span>5G</span>
            </div>

            <div className="ld-screen w-app w-theme-tasks">
              {/* Push notification banner */}
              {managerPush && (
                <div
                  key={managerPush.id}
                  className={`sop-push-banner ld-push ${managerPush.variant}`}
                  onClick={() => {
                    setManagerPush(null);
                    setManagerTab('today');
                    setManagerFilter('completed');
                    setReviewOpen(true);
                  }}
                >
                  <div className="sop-push-banner-icon">
                    {(brandName || 'C').charAt(0).toUpperCase()}
                  </div>
                  <div className="sop-push-banner-body">
                    <div className="sop-push-banner-title">{managerPush.title}</div>
                    <div className="sop-push-banner-text">{managerPush.body}</div>
                  </div>
                </div>
              )}

              {/* Exact solid-hero Review Modal Sheet (matches CompletionViewer in TodayProgress.jsx) */}
              {reviewOpen && (
                <div className="ld-review-overlay" onClick={() => { pauseAuto(); setReviewOpen(false); }}>
                  <div className="ld-review-sheet" onClick={(e) => e.stopPropagation()}>
                    <div
                      className="ld-review-hero"
                      style={{
                        background:
                          taskStatus === 'approved'
                            ? '#16a34a'
                            : taskStatus === 'redo'
                            ? '#dc2626'
                            : KITCHEN_COLOR,
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="ld-review-kicker">
                          {taskStatus === 'approved'
                            ? 'Approved'
                            : taskStatus === 'redo'
                            ? 'Redo requested'
                            : 'Awaiting review · 9:05 AM'}
                        </div>
                        <div className="ld-review-title">Opening Kitchen</div>
                        <div className="ld-review-sub">Kitchen · Raju Nair</div>
                      </div>
                      <button
                        type="button"
                        className="ld-review-close"
                        onClick={() => {
                          pauseAuto();
                          setReviewOpen(false);
                        }}
                        aria-label="Close review"
                      >
                        <X size={15} />
                      </button>
                    </div>

                    <div className="ld-review-body">
                      <div className="ld-proof-row">
                        <span className="ld-proof-ok"><Check size={11} strokeWidth={3} /></span>
                        <span>Gas &amp; hood vents checked</span>
                      </div>
                      <div className="ld-proof-row">
                        <span className="ld-proof-ok"><Check size={11} strokeWidth={3} /></span>
                        <span>Walk-in chiller temp</span>
                        <strong className="w-num">3.5°C</strong>
                      </div>
                      <div className="ld-proof-row">
                        <span className="ld-proof-ok"><Check size={11} strokeWidth={3} /></span>
                        <span>Grill photo proof</span>
                        <span className="ld-step-pill is-green">
                          <Camera size={10} />
                          <span>Verified</span>
                        </span>
                      </div>

                      <div className="ld-review-actions">
                        <button
                          type="button"
                          className="review-pill-btn is-reject ld-pill-btn"
                          onClick={handleManualRedo}
                        >
                          <XCircle size={13} />
                          <span>Redo</span>
                        </button>
                        <button
                          type="button"
                          className={`review-pill-btn is-approve ld-pill-btn ${tapTarget === 'm-approve' ? 'is-tapping' : ''}`}
                          onClick={handleManualApprove}
                        >
                          <ShieldCheck size={13} />
                          <span>Approve</span>
                          {tapTarget === 'm-approve' && <span className="ld-tap-ring" aria-hidden="true" />}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Main Area */}
              <div className="ld-main">
                {managerTab === 'today' ? (
                  <div className="ld-view-stack">
                    {/* Greeting */}
                    <section className="w-greeting-box ld-greeting">
                      <h3 className="w-greeting-title ld-greeting-title">Good morning, Priya</h3>
                      <p className="w-greeting-sub ld-greeting-sub">Today&apos;s shift overview</p>
                    </section>

                    {/* Bold Solid Summary Tiles (matches real app Home metric cards) */}
                    <div className="ld-solid-stats-row">
                      <div className="ld-solid-stat" style={{ background: KITCHEN_COLOR }}>
                        <span>Review</span>
                        <strong className="w-num">{mgrReviewCount}</strong>
                      </div>
                      <div className="ld-solid-stat" style={{ background: '#111317' }}>
                        <span>Approved</span>
                        <strong className="w-num">{mgrApprovedCount}</strong>
                      </div>
                    </div>

                    {/* Filter bar */}
                    <div className="w-filter-bar ld-filter-bar">
                      <div className="w-filter-row ld-filter-row">
                        <button
                          type="button"
                          className={`w-filter-btn w-num ld-filter-btn-sm ${managerFilter === 'pending' ? 'active' : ''}`}
                          onClick={() => {
                            pauseAuto();
                            setManagerFilter('pending');
                          }}
                        >
                          Pending ({mgrPendingCount})
                        </button>
                        <button
                          type="button"
                          className={`w-filter-btn w-num ld-filter-btn-sm ${managerFilter === 'completed' ? 'active' : ''}`}
                          onClick={() => {
                            pauseAuto();
                            setManagerFilter('completed');
                          }}
                        >
                          Review ({mgrReviewCount})
                        </button>
                        <button
                          type="button"
                          className={`w-filter-btn w-num ld-filter-btn-sm ${managerFilter === 'approved' ? 'active' : ''}`}
                          onClick={() => {
                            pauseAuto();
                            setManagerFilter('approved');
                          }}
                        >
                          Done ({mgrApprovedCount})
                        </button>
                      </div>
                      <span className="w-checkin-icon-btn w-report-icon-btn ld-report-btn" aria-hidden="true">
                        <BarChart3 size={13} />
                      </span>
                    </div>

                    {/* Solid Department-Colored Task Card */}
                    {managerFilter === 'pending' ? (
                      mgrPendingCount > 0 ? (
                        <div
                          className={`w-task-card dept-solid-card ld-solid-card ${taskStatus === 'redo' ? 'is-overdue-ring' : ''}`}
                          style={{ background: KITCHEN_COLOR }}
                        >
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div className="ld-solid-title">
                              {taskStatus === 'redo' && (
                                <span className="w-redo-badge ld-redo-badge">Redo</span>
                              )}
                              Opening Kitchen
                            </div>
                            <div className="m-meta-line ld-solid-meta w-num">
                              Kitchen · Raju Nair · {doneCount}/3 steps
                            </div>
                            <div className="w-progress" style={{ marginTop: 6 }}>
                              <div className="w-progress-fill" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="w-card ld-empty-card">
                          <div className="ld-empty-title">Everything submitted</div>
                          <div className="ld-empty-sub">All assigned checklists completed.</div>
                        </div>
                      )
                    ) : managerFilter === 'completed' ? (
                      mgrReviewCount > 0 ? (
                        <div
                          className={`w-task-card dept-solid-card ld-solid-card is-clickable ${tapTarget === 'm-open-review' ? 'is-tapping' : ''}`}
                          style={{ background: KITCHEN_COLOR }}
                          onClick={() => {
                            pauseAuto();
                            setReviewOpen(true);
                          }}
                        >
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div className="ld-solid-title">Opening Kitchen</div>
                            <div className="m-meta-line ld-solid-meta w-num">
                              Kitchen · Raju · Ready to review
                            </div>
                          </div>
                          <button
                            type="button"
                            className="w-btn w-btn-subtle w-btn-sm ld-action-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              pauseAuto();
                              setReviewOpen(true);
                            }}
                          >
                            Review
                          </button>
                          {tapTarget === 'm-open-review' && <span className="ld-tap-ring" aria-hidden="true" />}
                        </div>
                      ) : (
                        <div className="w-card ld-empty-card">
                          <div className="ld-empty-title">Nothing awaiting review</div>
                          <div className="ld-empty-sub">Submitted tasks appear here live.</div>
                        </div>
                      )
                    ) : mgrApprovedCount > 0 ? (
                      <div
                        className="w-task-card dept-solid-card ld-solid-card"
                        style={{ background: '#16a34a' }}
                      >
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className="ld-solid-title">Opening Kitchen</div>
                          <div className="m-meta-line ld-solid-meta w-num">
                            Kitchen · Raju Nair · Approved
                          </div>
                        </div>
                        <span className="w-btn w-btn-sm w-btn-subtle ld-action-btn">
                          <ShieldCheck size={12} strokeWidth={2.6} />
                          <span>Done</span>
                        </span>
                      </div>
                    ) : (
                      <div className="w-card ld-empty-card">
                        <div className="ld-empty-title">No approved tasks yet</div>
                        <div className="ld-empty-sub">Approve tasks from Review.</div>
                      </div>
                    )}
                  </div>
                ) : managerTab === 'sops' ? (
                  <div className="ld-view-stack">
                    <div className="ld-mini-toolbar">
                      <strong>SOPs</strong>
                      <div className="ld-mini-pills">
                        <span className="ld-mini-chip"><BookOpen size={10} /> Guides</span>
                        <span className="ld-mini-chip"><Layers size={10} /> Templates</span>
                      </div>
                    </div>
                    <div className="w-task-card dept-solid-card ld-solid-card" style={{ background: KITCHEN_COLOR }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="ld-solid-title">Opening Kitchen</div>
                        <div className="m-meta-line ld-solid-meta w-num">Daily · 3 steps · Photo</div>
                      </div>
                    </div>
                    <div className="w-task-card dept-solid-card ld-solid-card" style={{ background: SERVICE_COLOR }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="ld-solid-title">Cash Float Count</div>
                        <div className="m-meta-line ld-solid-meta w-num">Daily · 4 steps · Cash</div>
                      </div>
                    </div>
                    <div className="w-task-card dept-solid-card ld-solid-card" style={{ background: CLEANING_COLOR }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="ld-solid-title">FSSAI Hygiene Check</div>
                        <div className="m-meta-line ld-solid-meta w-num">Daily · 4 steps · Photo</div>
                      </div>
                    </div>
                  </div>
                ) : managerTab === 'tasks' ? (
                  <div className="ld-view-stack">
                    <div className="w-greeting-box ld-greeting">
                      <h3 className="w-greeting-title ld-greeting-title">Tasks</h3>
                      <p className="w-greeting-sub ld-greeting-sub">Monitor every shift across branches</p>
                    </div>
                    <div className="w-task-card dept-solid-card ld-solid-card" style={{ background: SERVICE_COLOR }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="ld-solid-title">Opening Cash Count</div>
                        <div className="m-meta-line ld-solid-meta w-num">Service · Ananya · 4/4 done</div>
                      </div>
                    </div>
                    <div className="w-task-card dept-solid-card ld-solid-card" style={{ background: CLEANING_COLOR }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="ld-solid-title">Restroom Sanitization</div>
                        <div className="m-meta-line ld-solid-meta w-num">Cleaning · Every 2h</div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="ld-view-stack">
                    <div className="w-greeting-box ld-greeting">
                      <h3 className="w-greeting-title ld-greeting-title">Team</h3>
                      <p className="w-greeting-sub ld-greeting-sub">5 staff checked in</p>
                    </div>
                    <div className="ld-two-stats">
                      <div className="w-card ld-stat-box">
                        <span>On duty</span>
                        <strong className="w-num" style={{ color: '#065f46' }}>5</strong>
                      </div>
                      <div className="w-card ld-stat-box">
                        <span>On lunch</span>
                        <strong className="w-num">1</strong>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Exact 4-tab Manager Bottom Nav (Home / Tasks / Team / SOPs) */}
              <nav className="w-bottom-nav is-manager ld-bottom-nav" aria-label="Manager app tabs">
                <button
                  type="button"
                  className={`w-nav-item ld-nav-item ${managerTab === 'today' ? 'active' : ''}`}
                  onClick={() => {
                    pauseAuto();
                    setReviewOpen(false);
                    setManagerTab('today');
                  }}
                >
                  <LayoutGrid size={16} />
                  <span>Home</span>
                  {mgrReviewCount > 0 && <span className="m-nav-badge w-num ld-badge">{mgrReviewCount}</span>}
                  <span className="w-nav-indicator" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={`w-nav-item ld-nav-item ${managerTab === 'tasks' ? 'active' : ''}`}
                  onClick={() => {
                    pauseAuto();
                    setReviewOpen(false);
                    setManagerTab('tasks');
                  }}
                >
                  <ClipboardCheck size={16} />
                  <span>Tasks</span>
                  <span className="w-nav-indicator" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={`w-nav-item ld-nav-item ${managerTab === 'team' ? 'active' : ''}`}
                  onClick={() => {
                    pauseAuto();
                    setReviewOpen(false);
                    setManagerTab('team');
                  }}
                >
                  <Users size={16} />
                  <span>Team</span>
                  <span className="w-nav-indicator" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={`w-nav-item ld-nav-item ${managerTab === 'sops' ? 'active' : ''}`}
                  onClick={() => {
                    pauseAuto();
                    setReviewOpen(false);
                    setManagerTab('sops');
                  }}
                >
                  <ClipboardList size={16} />
                  <span>SOPs</span>
                  <span className="w-nav-indicator" aria-hidden="true" />
                </button>
              </nav>
            </div>
            <div className="ld-home-bar" aria-hidden="true" />
          </div>
        </div>
      </div>

      {/* Subtle Workflow Controls & Timeline */}
      <div className="ld-controls">
        <span className="ld-status-label">
          {isPlaying ? STEPS_META[scene]?.label : 'Interactive mode — tap either phone'}
        </span>

        <div className="ld-dots" aria-hidden="true">
          {STEPS_META.map((s, idx) => (
            <span
              key={s.label}
              className={`ld-dot ${idx === scene ? 'is-active' : idx < scene ? 'is-done' : ''}`}
            />
          ))}
        </div>

        <div className="ld-btn-group">
          <button
            type="button"
            className="mkt-demo-reset"
            onClick={() => setIsPlaying((p) => !p)}
          >
            {isPlaying ? <Pause size={12} /> : <Play size={12} />}
            <span>{isPlaying ? 'Pause' : 'Auto play'}</span>
          </button>
          <button
            type="button"
            className="mkt-demo-reset"
            onClick={() => resetToStart(true)}
          >
            <RotateCcw size={12} />
            <span>Replay</span>
          </button>
        </div>
      </div>
    </div>
  );
}
