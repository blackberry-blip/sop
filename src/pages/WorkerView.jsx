import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  Check,
  CalendarCheck2,
  CalendarOff,
  ChevronRight,
  ClipboardList,
  MessageSquare,
  User,
  LogOut,
  Megaphone,
  Clock,
  AlertTriangle,
  Calendar,
} from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { supabase } from '../lib/supabase.js';
import { dayKeyFor, computeProgress } from '../lib/api.js';
import { computeWorkerMetrics, getTimeGreeting } from '../lib/workerStats.js';
import { listWorkerQueries, QUERIES_CHANGED_EVENT } from '../lib/queries.js';
import {
  listWorkerUnreadNotices,
  acknowledgeNotice,
  NOTICES_CHANGED_EVENT,
} from '../lib/notices.js';
import {
  listHolidays,
  formatHolidayDate,
  HOLIDAYS_CHANGED_EVENT,
} from '../lib/holidays.js';
import {
  formatDueTime,
  getSopDueTime,
  isTaskOverdue,
  reportOverdueIfNeeded,
} from '../lib/dueTime.js';
import { applyThemeColor, TAB_THEME_COLORS } from '../lib/themeColor.js';
import WorkerSopRunner from '../components/WorkerSopRunner.jsx';
import WorkerQueryTab from '../components/WorkerQueryTab.jsx';
import AttendanceReportModal from '../components/AttendanceReportModal.jsx';

const TAB_ORDER = ['tasks', 'query', 'profile'];

export default function WorkerView() {
  const { profile, signOut } = useAuth();
  const [tab, setTab] = useState('tasks');
  const [slideDir, setSlideDir] = useState(''); // '' | 'slide-left' | 'slide-right'
  const [restaurant, setRestaurant] = useState(null);
  const [sops, setSops] = useState([]);
  const [completions, setCompletions] = useState([]);
  const [queries, setQueries] = useState([]);
  const [unreadNotices, setUnreadNotices] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [taskFilter, setTaskFilter] = useState('active');
  const [ackingNoticeId, setAckingNoticeId] = useState(null);
  const [activeSop, setActiveSop] = useState(null);
  const [sopOrigin, setSopOrigin] = useState(null);
  const [sopClosing, setSopClosing] = useState(false);
  const [showAttendance, setShowAttendance] = useState(false);
  const [attendanceOrigin, setAttendanceOrigin] = useState(null);
  const [loadingData, setLoadingData] = useState(true);

  // Brief opening animation with the staff member's real name (plays once on mount)
  const [showWelcome, setShowWelcome] = useState(true);
  const [welcomeLeaving, setWelcomeLeaving] = useState(false);

  // Swipe gesture & overlay close tracking refs
  const touchStartRef = useRef(null);
  const closeSopTimerRef = useRef(null);

  const dismissWelcome = useCallback(() => {
    setWelcomeLeaving(true);
    window.setTimeout(() => setShowWelcome(false), 550);
  }, []);

  useEffect(() => {
    const t1 = window.setTimeout(() => setWelcomeLeaving(true), 2000);
    const t2 = window.setTimeout(() => setShowWelcome(false), 2550);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  // Keep Android/iOS browser header, footer, and PWA chrome synced to the active tab color
  useEffect(() => {
    if (showWelcome && !welcomeLeaving) {
      applyThemeColor(TAB_THEME_COLORS.welcome);
      return;
    }
    if (activeSop) {
      applyThemeColor(TAB_THEME_COLORS.tasks);
      return;
    }
    applyThemeColor(TAB_THEME_COLORS[tab] || TAB_THEME_COLORS.tasks);
  }, [showWelcome, welcomeLeaving, activeSop, tab]);

  const switchTab = useCallback(
    (nextTab) => {
      if (nextTab === tab) return;
      const prevIdx = TAB_ORDER.indexOf(tab);
      const nextIdx = TAB_ORDER.indexOf(nextTab);
      if (prevIdx !== -1 && nextIdx !== -1) {
        setSlideDir(nextIdx > prevIdx ? 'slide-left' : 'slide-right');
      } else {
        setSlideDir('');
      }
      setTab(nextTab);
    },
    [tab]
  );

  const handleTouchStart = (e) => {
    const targetTag = e.target?.tagName?.toLowerCase();
    if (
      targetTag === 'textarea' ||
      targetTag === 'input' ||
      targetTag === 'select' ||
      e.target?.closest?.('.w-week-grid')
    ) {
      touchStartRef.current = null;
      return;
    }
    const touch = e.touches?.[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e) => {
    if (!touchStartRef.current) return;
    const touch = e.changedTouches?.[0];
    if (!touch) {
      touchStartRef.current = null;
      return;
    }
    const dx = touch.clientX - touchStartRef.current.x;
    const dy = touch.clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    // Require clear horizontal intent so vertical scrolling stays natural
    if (Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(dy) * 1.35) return;

    const currentIdx = TAB_ORDER.indexOf(tab);
    if (dx < 0 && currentIdx < TAB_ORDER.length - 1) {
      switchTab(TAB_ORDER[currentIdx + 1]);
    } else if (dx > 0 && currentIdx > 0) {
      switchTab(TAB_ORDER[currentIdx - 1]);
    }
  };

  useEffect(() => {
    supabase
      .from('restaurants')
      .select('*')
      .eq('id', profile.restaurant_id)
      .single()
      .then(({ data }) => setRestaurant(data));
  }, [profile.restaurant_id]);

  const loadSops = useCallback(async () => {
    const { data } = await supabase
      .from('sops')
      .select('*, sop_assignments!inner(worker_id)')
      .eq('restaurant_id', profile.restaurant_id)
      .eq('archived', false)
      .eq('sop_assignments.worker_id', profile.id);
    setSops(data || []);
  }, [profile.restaurant_id, profile.id]);

  const loadCompletions = useCallback(async () => {
    const { data } = await supabase
      .from('completions')
      .select('*')
      .eq('worker_id', profile.id)
      .order('updated_at', { ascending: false });
    setCompletions(data || []);
    setLoadingData(false);
  }, [profile.id]);

  const loadQueries = useCallback(async () => {
    const { data } = await listWorkerQueries(profile.id);
    setQueries(data || []);
  }, [profile.id]);

  const loadNotices = useCallback(async () => {
    const { data } = await listWorkerUnreadNotices(profile.restaurant_id, profile.id);
    setUnreadNotices(data || []);
  }, [profile.restaurant_id, profile.id]);

  const loadHolidays = useCallback(async () => {
    const { data } = await listHolidays(profile.restaurant_id);
    setHolidays(data || []);
  }, [profile.restaurant_id]);

  useEffect(() => {
    loadSops();
    loadCompletions();
    loadQueries();
    loadNotices();
    loadHolidays();
  }, [loadSops, loadCompletions, loadQueries, loadNotices, loadHolidays]);

  // Automatic overdue task check & report to manager inbox (deduplicated per task+worker+day)
  useEffect(() => {
    if (!sops.length) return;
    const checkOverdue = async () => {
      let reportedAny = false;
      for (const sop of sops) {
        const dKey = dayKeyFor(sop.type);
        const completion = completions.find((c) => c.sop_id === sop.id && c.day_key === dKey);
        if (isTaskOverdue(sop, completion)) {
          const didReport = await reportOverdueIfNeeded({
            sop,
            workerId: profile.id,
            restaurantId: profile.restaurant_id,
            dayKey: dKey,
            existingQueries: queries,
          });
          if (didReport) reportedAny = true;
        }
      }
      if (reportedAny) loadQueries();
    };
    checkOverdue();
    const timer = window.setInterval(checkOverdue, 30000);
    return () => window.clearInterval(timer);
  }, [sops, completions, queries, profile.id, profile.restaurant_id, loadQueries]);

  // Realtime sync so manager replies and new notices appear automatically
  useEffect(() => {
    const channel = supabase
      .channel(`worker-queries-${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'queries' }, () => {
        loadQueries();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notices' }, () => {
        loadNotices();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notice_acknowledgements' }, () => {
        loadNotices();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'holidays' }, () => {
        loadHolidays();
      })
      .subscribe();
    const onLocalQueries = () => loadQueries();
    const onLocalNotices = () => loadNotices();
    const onLocalHolidays = () => loadHolidays();
    window.addEventListener(QUERIES_CHANGED_EVENT, onLocalQueries);
    window.addEventListener(NOTICES_CHANGED_EVENT, onLocalNotices);
    window.addEventListener(HOLIDAYS_CHANGED_EVENT, onLocalHolidays);
    window.addEventListener('storage', onLocalQueries);
    window.addEventListener('storage', onLocalNotices);
    window.addEventListener('storage', onLocalHolidays);
    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener(QUERIES_CHANGED_EVENT, onLocalQueries);
      window.removeEventListener(NOTICES_CHANGED_EVENT, onLocalNotices);
      window.removeEventListener(HOLIDAYS_CHANGED_EVENT, onLocalHolidays);
      window.removeEventListener('storage', onLocalQueries);
      window.removeEventListener('storage', onLocalNotices);
      window.removeEventListener('storage', onLocalHolidays);
    };
  }, [profile.id, loadQueries, loadNotices, loadHolidays]);

  useEffect(() => {
    return () => {
      if (closeSopTimerRef.current) window.clearTimeout(closeSopTimerRef.current);
    };
  }, []);

  const getOriginFromEvent = useCallback((e) => {
    const rect = e?.currentTarget?.getBoundingClientRect?.();
    if (!rect) return null;
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }, []);

  const openTask = useCallback(
    (sop, e) => {
      if (closeSopTimerRef.current) {
        window.clearTimeout(closeSopTimerRef.current);
        closeSopTimerRef.current = null;
      }
      setSopOrigin(getOriginFromEvent(e));
      setSopClosing(false);
      setActiveSop(sop);
    },
    [getOriginFromEvent]
  );

  const closeTask = useCallback(() => {
    if (closeSopTimerRef.current) window.clearTimeout(closeSopTimerRef.current);
    setSopClosing(true);
    closeSopTimerRef.current = window.setTimeout(() => {
      setActiveSop(null);
      setSopClosing(false);
      closeSopTimerRef.current = null;
      loadCompletions();
    }, 230);
  }, [loadCompletions]);

  const openAttendance = useCallback(
    (e) => {
      setAttendanceOrigin(getOriginFromEvent(e));
      setShowAttendance(true);
    },
    [getOriginFromEvent]
  );

  const handleOptimisticCompletion = useCallback((updatedRow) => {
    if (!updatedRow) return;
    setCompletions((prev) => {
      const idx = prev.findIndex(
        (c) => c.sop_id === updatedRow.sop_id && c.day_key === updatedRow.day_key
      );
      if (idx === -1) return [updatedRow, ...prev];
      const next = [...prev];
      next[idx] = { ...next[idx], ...updatedRow };
      return next;
    });
  }, []);

  const handleAcknowledgeNotice = async (noticeId) => {
    setAckingNoticeId(noticeId);
    const { error } = await acknowledgeNotice({ noticeId, workerId: profile.id });
    setAckingNoticeId(null);
    if (!error) {
      setUnreadNotices((prev) => prev.filter((n) => n.id !== noticeId));
    }
  };

  const metrics = useMemo(
    () => computeWorkerMetrics(sops, completions, profile),
    [sops, completions, profile]
  );

  const taskItems = useMemo(() => {
    return sops.map((sop) => {
      const dKey = dayKeyFor(sop.type);
      const completion = completions.find((c) => c.sop_id === sop.id && c.day_key === dKey);
      const isDone =
        sop.type === 'onetime'
          ? Boolean(completions.find((c) => c.sop_id === sop.id && c.completed_at))
          : Boolean(completion?.completed_at);
      const prog = isDone
        ? { done: sop.steps?.length || 0, total: sop.steps?.length || 0, pct: 100 }
        : computeProgress(sop, completion);
      const isInProgress = !isDone && prog.done > 0;
      const photoCount = (sop.steps || []).filter((s) => s.requirePhoto).length;
      const dueTime = getSopDueTime(sop);
      const isOverdue = !isDone && isTaskOverdue(sop, completion);
      return { sop, completion, prog, isDone, isInProgress, photoCount, dueTime, isOverdue };
    });
  }, [sops, completions]);

  const openTasks = taskItems.filter((i) => !i.isDone);
  const doneTasks = taskItems.filter((i) => i.isDone);

  const greeting = getTimeGreeting();
  const firstName = (profile.full_name || 'there').split(' ')[0];

  const greetingNote =
    openTasks.length === 0
      ? 'All caught up for today.'
      : openTasks.length === 1
      ? 'Just 1 easy checklist left today.'
      : `${openTasks.length} checklists ready whenever you are.`;

  const navItems = [
    { id: 'tasks', label: 'Tasks', icon: ClipboardList },
    { id: 'query', label: 'Query', icon: MessageSquare },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  const ratingColor =
    metrics.ratingTone === 'good'
      ? 'var(--w-green-ink)'
      : metrics.ratingTone === 'warn'
      ? 'var(--w-amber)'
      : metrics.ratingTone === 'bad'
      ? 'var(--w-red)'
      : 'var(--w-muted)';

  return (
    <div className={`w-app w-theme-${tab}`}>
      {/* Brief Personalized Opening Animation */}
      {showWelcome && (
        <div
          className={`w-welcome ${welcomeLeaving ? 'leaving' : ''}`}
          onClick={dismissWelcome}
          role="status"
          aria-live="polite"
        >
          <div className="w-welcome-greeting">{greeting},</div>
          <div className="w-welcome-name">{profile.full_name}</div>
        </div>
      )}

      <div className="w-shell">
        {/* Desktop Sidebar */}
        <aside className="w-sidebar" aria-label="Navigation">
          <div className="w-brand" style={{ padding: '4px 15px 18px' }}>
            {restaurant?.name || 'SOP-Fast'}
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`w-side-btn ${tab === item.id ? 'active' : ''}`}
                onClick={() => switchTab(item.id)}
              >
                <Icon size={21} />
                <span>{item.label}</span>
              </button>
            );
          })}
          <div style={{ flex: 1 }} />
        </aside>

        <div style={{ flex: 1, minWidth: 0 }}>
          {/* Minimal Top Bar: attendance on Tasks/Query, Sign out icon only on Profile */}
          <header className="w-topbar">
            <span className="w-brand">{restaurant?.name || 'SOP-Fast'}</span>
            {tab === 'profile' ? (
              <button
                type="button"
                className="w-attendance-strip w-signout-icon-btn"
                onClick={signOut}
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut size={19} color="var(--w-red)" />
              </button>
            ) : (
              <button
                type="button"
                className="w-attendance-strip"
                onClick={openAttendance}
                aria-label={`View attendance report (${metrics.presentDays} days present${
                  metrics.leaveDays > 0 ? `, ${metrics.leaveDays} leave days` : ''
                })`}
                title="Open attendance report"
              >
                <span className="w-att-item w-num" style={{ color: 'var(--w-green-ink)' }}>
                  <CalendarCheck2 size={20} color="var(--w-green)" />
                  <span>{metrics.presentDays}</span>
                </span>
                {metrics.leaveDays > 0 && (
                  <span className="w-att-item w-num" style={{ color: 'var(--w-amber)' }}>
                    <CalendarOff size={20} color="var(--w-amber)" />
                    <span>{metrics.leaveDays}</span>
                  </span>
                )}
              </button>
            )}
          </header>

          {/* Swipeable Animated Tab Content */}
          <main
            className="w-main"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <div key={tab} className={`w-tab-panel ${slideDir}`}>
              {tab === 'tasks' && (
                <div>
                  {/* Manager Notice replaces greeting box until acknowledged */}
                  {unreadNotices.length > 0 ? (
                    <section className="w-notice-box" role="alert" aria-live="polite">
                      <div className="w-notice-top">
                        <span className="w-notice-badge">
                          <Megaphone size={15} />
                          <span>Notice from manager</span>
                        </span>
                        {unreadNotices.length > 1 && (
                          <span className="w-notice-count w-num">1 of {unreadNotices.length}</span>
                        )}
                      </div>
                      {unreadNotices[0].title && (
                        <h1 className="w-notice-title">{unreadNotices[0].title}</h1>
                      )}
                      <p className="w-notice-msg">{unreadNotices[0].message}</p>
                      <button
                        type="button"
                        className="w-notice-ack-btn"
                        disabled={ackingNoticeId === unreadNotices[0].id}
                        onClick={() => handleAcknowledgeNotice(unreadNotices[0].id)}
                      >
                        <Check size={17} strokeWidth={3} />
                        <span>
                          {ackingNoticeId === unreadNotices[0].id ? 'Saving...' : 'Acknowledge'}
                        </span>
                      </button>
                    </section>
                  ) : (
                    /* Personalized Time-of-Day Greeting Box */
                    <section className="w-greeting-box">
                      <h1 className="w-greeting-title">
                        {greeting}, {firstName}
                      </h1>
                      <p className="w-greeting-sub">{greetingNote}</p>
                    </section>
                  )}

                  {loadingData ? (
                    <div className="spinner" />
                  ) : taskItems.length === 0 ? (
                    <div className="w-card" style={{ textAlign: 'center', padding: '44px 20px' }}>
                      <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>No tasks right now</div>
                      <div style={{ fontSize: 15, color: 'var(--w-muted)', fontWeight: 600 }}>
                        Check back later when your shift updates.
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="w-filter-row" role="tablist" aria-label="Task filter">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={taskFilter === 'active'}
                          className={`w-filter-btn w-num ${taskFilter === 'active' ? 'active' : ''}`}
                          onClick={() => setTaskFilter('active')}
                        >
                          Active ({openTasks.length})
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={taskFilter === 'completed'}
                          className={`w-filter-btn w-num ${taskFilter === 'completed' ? 'active' : ''}`}
                          onClick={() => setTaskFilter('completed')}
                        >
                          Completed ({doneTasks.length})
                        </button>
                      </div>

                      {taskFilter === 'active' ? (
                        openTasks.length > 0 ? (
                          <div className="w-task-list">
                            {openTasks.map(({ sop, prog, isInProgress, photoCount, dueTime, isOverdue }) => (
                              <div
                                key={sop.id}
                                className={`w-task-card ${isOverdue ? 'is-overdue' : ''}`}
                                role="button"
                                tabIndex={0}
                                onClick={(e) => openTask(sop, e)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    openTask(sop, e);
                                  }
                                }}
                              >
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ fontSize: 17.5, fontWeight: 800, color: 'var(--w-ink)' }}>
                                    {sop.title}
                                  </div>
                                  <div
                                    className="w-num"
                                    style={{
                                      fontSize: 14,
                                      fontWeight: 700,
                                      color: 'var(--w-muted)',
                                      marginTop: 3,
                                    }}
                                  >
                                    {sop.type === 'onetime' ? 'One-time' : 'Daily'} · {prog.done}/{prog.total} steps
                                    {photoCount > 0 ? ' · Photo' : ''}
                                  </div>
                                  {dueTime && (
                                    <div
                                      className="w-num"
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 5,
                                        marginTop: 5,
                                        fontSize: 13.5,
                                        fontWeight: 800,
                                        color: isOverdue ? 'var(--w-red)' : 'var(--w-tab-accent)',
                                      }}
                                    >
                                      {isOverdue ? <AlertTriangle size={14} /> : <Clock size={14} />}
                                      <span>
                                        {isOverdue
                                          ? `Overdue · Due ${formatDueTime(dueTime)}`
                                          : `Due by ${formatDueTime(dueTime)}`}
                                      </span>
                                    </div>
                                  )}
                                  {prog.done > 0 && (
                                    <div className="w-progress" style={{ marginTop: 10 }}>
                                      <div className="w-progress-fill" style={{ width: `${prog.pct}%` }} />
                                    </div>
                                  )}
                                </div>

                                <button
                                  type="button"
                                  className={`w-btn w-btn-sm ${isInProgress ? 'w-btn-green' : 'w-btn-primary'}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openTask(sop, e);
                                  }}
                                >
                                  {isInProgress ? 'Continue' : 'Start'}
                                </button>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="w-card" style={{ textAlign: 'center', padding: '36px 20px' }}>
                            <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>All caught up</div>
                            <div style={{ fontSize: 15, color: 'var(--w-muted)', fontWeight: 600 }}>
                              No pending tasks right now.
                            </div>
                            {doneTasks.length > 0 && (
                              <button
                                type="button"
                                className="w-btn w-btn-subtle w-btn-sm"
                                style={{ marginTop: 14 }}
                                onClick={() => setTaskFilter('completed')}
                              >
                                View completed ({doneTasks.length})
                              </button>
                            )}
                          </div>
                        )
                      ) : doneTasks.length > 0 ? (
                        <div className="w-task-list">
                          {doneTasks.map(({ sop, prog }) => (
                            <div
                              key={sop.id}
                              className="w-task-card is-done"
                              role="button"
                              tabIndex={0}
                              onClick={(e) => openTask(sop, e)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  openTask(sop, e);
                                }
                              }}
                            >
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: 16.5, fontWeight: 800, color: 'var(--w-muted)' }}>
                                  {sop.title}
                                </div>
                                <div
                                  className="w-num"
                                  style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--w-green-ink)', marginTop: 2 }}
                                >
                                  {prog.total}/{prog.total} finished
                                </div>
                              </div>
                              <button
                                type="button"
                                className="w-btn w-btn-sm w-btn-subtle"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openTask(sop, e);
                                }}
                              >
                                <Check size={15} strokeWidth={3} />
                                <span>Done</span>
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="w-card" style={{ textAlign: 'center', padding: '36px 20px' }}>
                          <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>No completed tasks yet</div>
                          <div style={{ fontSize: 15, color: 'var(--w-muted)', fontWeight: 600 }}>
                            Finished checklists will show up here.
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {/* Manager-posted holidays shown below all tasks */}
                  {holidays.length > 0 && (
                    <section className="w-holiday-list" aria-label="Upcoming holidays">
                      {holidays.map((holiday) => (
                        <div key={holiday.id} className="w-holiday-box">
                          <div className="w-holiday-icon" aria-hidden="true">
                            <Calendar size={22} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div className="w-holiday-kicker">
                              Holiday · {formatHolidayDate(holiday.holiday_date)}
                            </div>
                            <div className="w-holiday-title">{holiday.title}</div>
                            {holiday.details && (
                              <div className="w-holiday-details">{holiday.details}</div>
                            )}
                          </div>
                        </div>
                      ))}
                    </section>
                  )}
                </div>
              )}

              {tab === 'query' && (
                <WorkerQueryTab
                  queries={queries}
                  profile={profile}
                  onCreated={loadQueries}
                />
              )}

              {tab === 'profile' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {/* Employee Info */}
                  <div className="w-card" style={{ display: 'flex', alignItems: 'center', gap: 16, padding: 20 }}>
                    <div
                      style={{
                        width: 64,
                        height: 64,
                        borderRadius: 999,
                        background: 'var(--w-tab-soft)',
                        color: 'var(--w-tab-accent)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 26,
                        fontWeight: 900,
                        flexShrink: 0,
                      }}
                    >
                      {profile.full_name?.[0] || 'E'}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 21, fontWeight: 900, color: 'var(--w-ink)' }}>
                        {profile.full_name}
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--w-muted)', marginTop: 2 }}>
                        {profile.worker_role || 'Staff'} · {restaurant?.name || 'One Bite'}
                      </div>
                      <div
                        className="w-num"
                        style={{ fontSize: 14, fontWeight: 700, color: 'var(--w-muted)', marginTop: 2 }}
                      >
                        {profile.phone}
                      </div>
                    </div>
                  </div>

                  {/* Week Attendance (clickable for full visual calendar report) */}
                  <button
                    type="button"
                    className="w-card w-week-card"
                    style={{ padding: 20 }}
                    onClick={openAttendance}
                    aria-label="Open full attendance report"
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <span style={{ fontSize: 17, fontWeight: 800 }}>This week</span>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 2,
                          fontSize: 13.5,
                          fontWeight: 800,
                          color: 'var(--w-tab-accent)',
                        }}
                      >
                        <span>Calendar</span>
                        <ChevronRight size={16} />
                      </span>
                    </div>
                    <div className="w-week-grid">
                      {metrics.weekAttendance.map((d) => (
                        <div key={d.key} className="w-day-cell">
                          <span>{d.label}</span>
                          <div
                            className={`w-day-dot w-num ${
                              d.status === 'present' ? 'present' : d.status === 'leave' ? 'leave' : ''
                            } ${d.isToday ? 'today' : ''}`}
                          >
                            {d.status === 'present' ? (
                              <Check size={16} strokeWidth={3} />
                            ) : d.status === 'leave' ? (
                              'L'
                            ) : (
                              d.dayNum
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </button>

                  {/* Strictly Two Boxes: Work rating & Attendance */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14 }}>
                    <div className="w-card" style={{ padding: 20 }}>
                      <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--w-muted)' }}>
                        Work rating
                      </div>
                      <div
                        style={{
                          fontSize: 25,
                          fontWeight: 900,
                          color: ratingColor,
                          marginTop: 8,
                          lineHeight: 1.15,
                        }}
                      >
                        {metrics.ratingLabel}
                      </div>
                      <div
                        className="w-num"
                        style={{ fontSize: 14, fontWeight: 700, color: 'var(--w-muted)', marginTop: 4 }}
                      >
                        {metrics.completionPct}% tasks done
                      </div>
                    </div>

                    <div className="w-card" style={{ padding: 20 }}>
                      <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--w-muted)' }}>
                        Attendance
                      </div>
                      <div
                        className="w-num"
                        style={{
                          fontSize: 25,
                          fontWeight: 900,
                          color: 'var(--w-ink)',
                          marginTop: 8,
                          lineHeight: 1.15,
                        }}
                      >
                        {metrics.presentDays} {metrics.presentDays === 1 ? 'day' : 'days'}
                      </div>
                      <div
                        className="w-num"
                        style={{ fontSize: 14, fontWeight: 700, color: 'var(--w-muted)', marginTop: 4 }}
                      >
                        Present{metrics.leaveDays > 0 ? ` · ${metrics.leaveDays} leave` : ''}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </main>
        </div>

        {/* Floating Transparent Bottom Navigation with Generous Spacing */}
        <nav className="w-bottom-nav" aria-label="Bottom navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`w-nav-item ${active ? 'active' : ''}`}
                onClick={() => switchTab(item.id)}
              >
                <Icon size={24} strokeWidth={active ? 2.5 : 2} />
                <span>{item.label}</span>
                <span className="w-nav-indicator" aria-hidden="true" />
              </button>
            );
          })}
        </nav>
      </div>

      {activeSop && (
        <WorkerSopRunner
          sop={activeSop}
          completion={completions.find(
            (c) => c.sop_id === activeSop.id && c.day_key === dayKeyFor(activeSop.type)
          )}
          onBack={closeTask}
          onOptimisticChange={handleOptimisticCompletion}
          origin={sopOrigin}
          closing={sopClosing}
        />
      )}

      <AttendanceReportModal
        open={showAttendance}
        onClose={() => setShowAttendance(false)}
        metrics={metrics}
        workerName={profile.full_name}
        origin={attendanceOrigin}
      />
    </div>
  );
}
