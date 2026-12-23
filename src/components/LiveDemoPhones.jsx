import { useEffect, useState } from 'react';
import {
  BarChart3,
  Building2,
  CalendarCheck2,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ClipboardList,
  Clock,
  Inbox,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Thermometer,
  User,
  Users,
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

export default function LiveDemoPhones({ brandName = 'Churmuri Task' }) {
  const [mobileFocus, setMobileFocus] = useState('worker'); // worker | manager
  const [isPlaying, setIsPlaying] = useState(true);
  const [scene, setScene] = useState(0);

  // Worker real-app state
  const [workerTab, setWorkerTab] = useState('tasks');
  const [workerFilter, setWorkerFilter] = useState('active');
  const [runnerOpen, setRunnerOpen] = useState(false);
  const [checks, setChecks] = useState(INITIAL_CHECKS);
  const [workerPush, setWorkerPush] = useState(null);

  // Manager real-app state
  const [managerTab, setManagerTab] = useState('today');
  const [managerFilter, setManagerFilter] = useState('pending');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [managerPush, setManagerPush] = useState(null);

  // Shared workflow status
  const [taskStatus, setTaskStatus] = useState('active'); // active | submitted | approved | redo
  const [tapTarget, setTapTarget] = useState(null); // string key for animated ripple cursor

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

  // Manual interactions pause autoplay so users can explore freely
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
        {/* ================= WORKER PHONE (EXACT .w-app UI) ================= */}
        <div className={`ld-col ${mobileFocus === 'manager' ? 'is-mobile-hidden' : ''}`}>
          <div className="ld-caption">Worker app · Raju</div>
          <div className="ld-phone">
            <div className="ld-notch" aria-hidden="true" />
            <div className="ld-statusbar mkt-num">
              <span>9:04</span>
              <span>5G</span>
            </div>

            <div className={`ld-screen w-app w-theme-${workerTab}`}>
              {/* Real push notification banner inside phone */}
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

              {/* Exact real Worker Topbar */}
              <header className="w-topbar ld-topbar">
                <span className="w-brand ld-brand">{brandName}</span>
                <span className="w-attendance-strip ld-att-strip">
                  <CalendarCheck2 size={15} color="var(--w-green)" />
                  <span className="w-num" style={{ color: 'var(--w-green-ink)' }}>22</span>
                </span>
              </header>

              {/* Main area */}
              <div className="ld-main">
                {runnerOpen ? (
                  <div className="ld-runner">
                    <button
                      type="button"
                      className="ld-back-btn"
                      onClick={() => {
                        pauseAuto();
                        setRunnerOpen(false);
                      }}
                    >
                      <ChevronLeft size={16} />
                      <span>Back to tasks</span>
                    </button>

                    <div className="ld-runner-card w-card">
                      <div className="ld-runner-title">Opening Kitchen</div>
                      <div className="ld-runner-meta w-num">
                        Daily · {doneCount}/3 steps · Due 11:00 AM
                      </div>
                      <div className="w-progress" style={{ marginTop: 8 }}>
                        <div className="w-progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>

                    <div className="ld-step-list">
                      <button
                        type="button"
                        className={`ld-step-card ${checks.gas ? 'is-done' : ''} ${tapTarget === 'w-step-gas' ? 'is-tapping' : ''}`}
                        onClick={() => handleToggleStep('gas')}
                      >
                        <span className="ld-check">{checks.gas && <Check size={12} strokeWidth={3} />}</span>
                        <span className="ld-step-text">Check gas lines &amp; hood vents</span>
                        {tapTarget === 'w-step-gas' && <span className="ld-tap-ring" aria-hidden="true" />}
                      </button>

                      <button
                        type="button"
                        className={`ld-step-card ${checks.temp ? 'is-done' : ''} ${tapTarget === 'w-step-temp' ? 'is-tapping' : ''}`}
                        onClick={() => handleToggleStep('temp')}
                      >
                        <span className="ld-check">{checks.temp && <Check size={12} strokeWidth={3} />}</span>
                        <span className="ld-step-text">Walk-in chiller temp</span>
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
                        <span className="ld-step-text">Photo of clean grill</span>
                        <span className={`ld-step-pill ${checks.photo ? 'is-green' : ''}`}>
                          <Camera size={11} />
                          <span>{checks.photo ? 'Saved' : 'Snap'}</span>
                        </span>
                        {tapTarget === 'w-step-photo' && <span className="ld-tap-ring" aria-hidden="true" />}
                      </button>
                    </div>

                    <button
                      type="button"
                      className={`w-btn w-btn-full ld-submit-btn ${doneCount === 3 ? 'w-btn-green' : 'w-btn-primary'} ${tapTarget === 'w-submit' ? 'is-tapping' : ''}`}
                      onClick={handleManualSubmit}
                    >
                      <Check size={15} strokeWidth={3} />
                      <span>Submit task</span>
                      {tapTarget === 'w-submit' && <span className="ld-tap-ring" aria-hidden="true" />}
                    </button>
                  </div>
                ) : workerTab === 'tasks' ? (
                  <div className="ld-view-stack">
                    {/* Exact real greeting box */}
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

                    {/* Exact real filter pills */}
                    <div className="w-filter-bar ld-filter-bar">
                      <div className="w-filter-row ld-filter-row">
                        <button
                          type="button"
                          className={`w-filter-btn w-num ld-filter-btn ${workerFilter === 'active' ? 'active' : ''}`}
                          onClick={() => {
                            pauseAuto();
                            setWorkerFilter('active');
                          }}
                        >
                          Active ({workerOpenCount})
                        </button>
                        <button
                          type="button"
                          className={`w-filter-btn w-num ld-filter-btn ${workerFilter === 'completed' ? 'active' : ''}`}
                          onClick={() => {
                            pauseAuto();
                            setWorkerFilter('completed');
                          }}
                        >
                          Completed ({workerDoneCount})
                        </button>
                      </div>
                    </div>

                    {/* Exact real task cards */}
                    {workerFilter === 'active' ? (
                      workerOpenCount > 0 ? (
                        <div className={`w-task-card ld-task-card ${taskStatus === 'redo' ? 'is-overdue' : ''}`}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div className="ld-task-title">
                              {taskStatus === 'redo' && <span className="w-redo-badge ld-redo-badge">Redo</span>}
                              Opening Kitchen
                            </div>
                            <div className="ld-task-meta w-num">
                              Daily · {doneCount}/3 steps · Photo
                            </div>
                            {taskStatus === 'redo' ? (
                              <div className="w-redo-reason-box ld-reason">
                                <span>Retake grill photo clearly.</span>
                              </div>
                            ) : (
                              <div className="ld-due w-num">
                                <Clock size={11} />
                                <span>Due by 11:00 AM</span>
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
                            className={`w-btn w-btn-sm ld-action-btn ${taskStatus === 'redo' ? 'w-btn-danger' : doneCount > 0 ? 'w-btn-green' : 'w-btn-primary'} ${tapTarget === 'w-start' ? 'is-tapping' : ''}`}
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
                      <div className="w-task-card is-done ld-task-card">
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className="ld-task-title" style={{ color: 'var(--w-muted)' }}>
                            Opening Kitchen
                          </div>
                          <div
                            className="ld-task-meta w-num"
                            style={{
                              color: taskStatus === 'approved' ? 'var(--w-green-ink)' : 'var(--w-tab-accent)',
                            }}
                          >
                            {taskStatus === 'approved'
                              ? 'Approved by manager'
                              : '3/3 submitted · awaiting review'}
                          </div>
                        </div>
                        <span
                          className="w-btn w-btn-sm w-btn-subtle ld-action-btn"
                          style={taskStatus === 'approved' ? { color: 'var(--w-green-ink)' } : undefined}
                        >
                          {taskStatus === 'approved' ? (
                            <ShieldCheck size={13} strokeWidth={2.5} />
                          ) : (
                            <Check size={13} strokeWidth={3} />
                          )}
                          <span>{taskStatus === 'approved' ? 'Approved' : 'Submitted'}</span>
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
                      <h3 className="w-greeting-title ld-greeting-title">Updates &amp; Query</h3>
                      <p className="w-greeting-sub ld-greeting-sub">Flag issues directly to your manager</p>
                    </div>
                    <div className="w-card ld-empty-card">
                      <div className="ld-empty-title">No open queries</div>
                      <div className="ld-empty-sub">Report low stock or broken gear in one tap.</div>
                    </div>
                  </div>
                ) : (
                  <div className="ld-view-stack">
                    <div className="w-greeting-box ld-greeting">
                      <h3 className="w-greeting-title ld-greeting-title">Raju Nair</h3>
                      <p className="w-greeting-sub ld-greeting-sub">Line cook · Main Branch</p>
                    </div>
                    <div className="ld-two-stats">
                      <div className="w-card ld-stat-box">
                        <span>Work rating</span>
                        <strong style={{ color: 'var(--w-green-ink)' }}>Excellent</strong>
                      </div>
                      <div className="w-card ld-stat-box">
                        <span>Attendance</span>
                        <strong className="w-num">22 days</strong>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Exact real Floating Frosted Bottom Nav */}
              <nav className="w-bottom-nav ld-bottom-nav" aria-label="Worker app tabs">
                <button
                  type="button"
                  className={`w-nav-item ld-nav-item ${workerTab === 'tasks' ? 'active' : ''}`}
                  onClick={() => {
                    pauseAuto();
                    setRunnerOpen(false);
                    setWorkerTab('tasks');
                  }}
                >
                  <ClipboardList size={17} />
                  <span>Tasks</span>
                  <span className="w-nav-indicator" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={`w-nav-item ld-nav-item ${workerTab === 'query' ? 'active' : ''}`}
                  onClick={() => {
                    pauseAuto();
                    setRunnerOpen(false);
                    setWorkerTab('query');
                  }}
                >
                  <MessageSquare size={17} />
                  <span>Query</span>
                  <span className="w-nav-indicator" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={`w-nav-item ld-nav-item ${workerTab === 'profile' ? 'active' : ''}`}
                  onClick={() => {
                    pauseAuto();
                    setRunnerOpen(false);
                    setWorkerTab('profile');
                  }}
                >
                  <User size={17} />
                  <span>Profile</span>
                  <span className="w-nav-indicator" aria-hidden="true" />
                </button>
              </nav>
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

        {/* ================= MANAGER PHONE (EXACT .w-app + .m-topbar UI) ================= */}
        <div className={`ld-col ${mobileFocus === 'worker' ? 'is-mobile-hidden' : ''}`}>
          <div className="ld-caption">Manager app · Priya</div>
          <div className="ld-phone">
            <div className="ld-notch" aria-hidden="true" />
            <div className="ld-statusbar mkt-num">
              <span>9:05</span>
              <span>5G</span>
            </div>

            <div className="ld-screen w-app w-theme-tasks">
              {/* Real push notification banner inside Manager phone */}
              {managerPush && (
                <div
                  key={managerPush.id}
                  className={`sop-push-banner ld-push ${managerPush.variant}`}
                  onClick={() => {
                    setManagerPush(null);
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

              {/* Exact real Manager Topbar */}
              <header className="w-topbar m-topbar ld-topbar">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <span className="w-brand ld-brand">{brandName}</span>
                  <span className="m-chip-btn ld-outlet-chip">
                    <Building2 size={10} />
                    <span>Main Branch</span>
                    <ChevronDown size={10} />
                  </span>
                </div>
              </header>

              {/* Main Area */}
              <div className="ld-main">
                {reviewOpen ? (
                  <div className="ld-runner">
                    <button
                      type="button"
                      className="ld-back-btn"
                      onClick={() => {
                        pauseAuto();
                        setReviewOpen(false);
                      }}
                    >
                      <ChevronLeft size={16} />
                      <span>Back to review</span>
                    </button>

                    <div className="ld-runner-card w-card">
                      <div className="ld-runner-title">Opening Kitchen</div>
                      <div className="ld-runner-meta w-num">Raju Nair · 3/3 steps · 9:05 AM</div>
                    </div>

                    <div className="ld-proof-list">
                      <div className="ld-proof-row">
                        <Check size={13} color="#141414" strokeWidth={3} />
                        <span>Gas &amp; hood vents checked</span>
                      </div>
                      <div className="ld-proof-row">
                        <Check size={13} color="#141414" strokeWidth={3} />
                        <span>Walk-in chiller temp</span>
                        <strong className="w-num">3.5°C</strong>
                      </div>
                      <div className="ld-proof-row">
                        <Check size={13} color="#141414" strokeWidth={3} />
                        <span>Grill photo proof</span>
                        <span className="ld-step-pill is-green">
                          <Camera size={11} />
                          <span>Verified</span>
                        </span>
                      </div>
                    </div>

                    <div className="ld-review-actions">
                      <button
                        type="button"
                        className="w-btn w-btn-danger ld-half-btn"
                        onClick={handleManualRedo}
                      >
                        <XCircle size={14} />
                        <span>Redo</span>
                      </button>
                      <button
                        type="button"
                        className={`w-btn w-btn-green ld-half-btn ${tapTarget === 'm-approve' ? 'is-tapping' : ''}`}
                        onClick={handleManualApprove}
                      >
                        <ShieldCheck size={14} />
                        <span>Approve</span>
                        {tapTarget === 'm-approve' && <span className="ld-tap-ring" aria-hidden="true" />}
                      </button>
                    </div>
                  </div>
                ) : managerTab === 'today' ? (
                  <div className="ld-view-stack">
                    {/* Exact real Greeting Box */}
                    <section className="w-greeting-box ld-greeting">
                      <h3 className="w-greeting-title ld-greeting-title">Good morning, Priya</h3>
                      <p className="w-greeting-sub ld-greeting-sub">Today · Main Branch</p>
                    </section>

                    {/* Exact real Pending / Review / Approved filter bar */}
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
                        <BarChart3 size={14} />
                      </span>
                    </div>

                    {/* Active list row */}
                    {managerFilter === 'pending' ? (
                      mgrPendingCount > 0 ? (
                        <div className={`w-task-card ld-task-card ${taskStatus === 'redo' ? 'is-overdue' : ''}`}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div className="ld-task-title">
                              {taskStatus === 'redo' && <span className="w-redo-badge ld-redo-badge">Redo</span>}
                              Opening Kitchen
                            </div>
                            <div className="m-meta-line ld-task-meta w-num">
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
                          className={`w-task-card is-done ld-task-card is-clickable ${tapTarget === 'm-open-review' ? 'is-tapping' : ''}`}
                          onClick={() => {
                            pauseAuto();
                            setReviewOpen(true);
                          }}
                        >
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div className="ld-task-title">Opening Kitchen</div>
                            <div className="m-meta-line ld-task-meta w-num" style={{ color: 'var(--w-tab-accent)' }}>
                              Kitchen · Raju · Ready to review
                            </div>
                          </div>
                          <button
                            type="button"
                            className="w-btn w-btn-primary w-btn-sm ld-action-btn"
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
                      <div className="w-task-card is-done ld-task-card">
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className="ld-task-title" style={{ color: 'var(--w-muted)' }}>
                            Opening Kitchen
                          </div>
                          <div className="m-meta-line ld-task-meta w-num" style={{ color: 'var(--w-green-ink)' }}>
                            Kitchen · Raju Nair · Approved
                          </div>
                        </div>
                        <span
                          className="w-btn w-btn-sm w-btn-subtle ld-action-btn"
                          style={{ color: 'var(--w-green-ink)' }}
                        >
                          <ShieldCheck size={13} strokeWidth={2.6} />
                          <span>Approved</span>
                        </span>
                      </div>
                    ) : (
                      <div className="w-card ld-empty-card">
                        <div className="ld-empty-title">No approved tasks yet</div>
                        <div className="ld-empty-sub">Approve tasks from Review.</div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="ld-view-stack">
                    <div className="w-greeting-box ld-greeting">
                      <h3 className="w-greeting-title ld-greeting-title">
                        {managerTab === 'sops' ? 'SOP Templates' : managerTab === 'inbox' ? 'Updates' : 'Team'}
                      </h3>
                      <p className="w-greeting-sub ld-greeting-sub">Live synced with every outlet</p>
                    </div>
                    <div className="w-card ld-empty-card">
                      <div className="ld-empty-title">Main Branch</div>
                      <div className="ld-empty-sub">Switch back to Today to review live tasks.</div>
                    </div>
                  </div>
                )}
              </div>

              {/* Exact real Manager Bottom Nav */}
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
                  <LayoutDashboard size={16} />
                  <span>Today</span>
                  {mgrReviewCount > 0 && <span className="m-nav-badge w-num ld-badge">{mgrReviewCount}</span>}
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
                <button
                  type="button"
                  className={`w-nav-item ld-nav-item ${managerTab === 'inbox' ? 'active' : ''}`}
                  onClick={() => {
                    pauseAuto();
                    setReviewOpen(false);
                    setManagerTab('inbox');
                  }}
                >
                  <Inbox size={16} />
                  <span>Updates</span>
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
