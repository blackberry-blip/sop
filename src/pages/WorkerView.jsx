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
  QrCode,
  ShieldCheck,
  Bell,
  ArrowRightLeft,
  CalendarPlus,
  X,
  Globe,
  Camera,
  Briefcase,
  Share2,
  Copy,
  Printer,
  BookOpen,
  ChefHat,
  UtensilsCrossed,
  Search,
} from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { supabase } from '../lib/supabase.js';
import { todayKey, dayKeyFor, computeProgress } from '../lib/api.js';
import { computeWorkerMetrics, computeStaffRatingTrend } from '../lib/workerStats.js';
import { getSopDepartment, getDepartmentColor, getWorkerDepartment } from '../lib/departments.js';
import {
  LANGUAGES,
  getSavedLanguage,
  saveWorkerLanguage,
  getT,
  getLocaleForLang,
  getGreetingLocalized,
  getLanguageMeta,
  translateDept,
  useTextTranslator,
} from '../lib/i18n.js';
import {
  listWorkerQueries,
  QUERIES_CHANGED_EVENT,
  readQueryAckMap,
  isOverdueTaskQuery,
  extractOverdueTaskTitle,
  isQueryReplied,
  isQueryAcknowledged,
  needsWorkerQueryAction,
} from '../lib/queries.js';
import {
  getWorkerLunchSchedule,
  getTodayLunchReturn,
  evaluateLunchStatus,
  reportLunchOverdueIfNeeded,
  isLunchOverdueQuery,
  formatCountdownClock,
  formatLunchWindowLabel,
  LUNCH_CHANGED_EVENT,
} from '../lib/lunchBreak.js';
import {
  getLunchNotificationPermission,
  requestLunchNotificationPermission,
  syncLunchBreakNotification,
  closeLunchBreakNotification,
} from '../lib/lunchNotification.js';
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
import { loadNotificationPreferences } from '../lib/pushNotifications.js';
import { listOutlets, OUTLETS_CHANGED_EVENT } from '../lib/outlets.js';
import { listAttendanceLogs, ATTENDANCE_CHANGED_EVENT } from '../lib/attendance.js';
import { getCompletionReview, REVIEW_CHANGED_EVENT } from '../lib/reviews.js';
import { getDueRecurringSteps, getSopMeta, getSopShiftLabel, isSopScheduledForDate } from '../lib/sopEngine.js';
import {
  listTaskHandovers,
  createTaskHandover,
  getWorkerCanHandover,
  getIncomingHandoversForWorker,
  getOutgoingHandoverForSop,
  formatDateRangeShort,
  HANDOVERS_CHANGED_EVENT,
} from '../lib/handovers.js';
import {
  listLeaveRequests,
  createLeaveRequest,
  LEAVES_CHANGED_EVENT,
} from '../lib/leaves.js';
import { emitInAppAlert } from '../lib/pushNotifications.js';
import { applyThemeColor, TAB_THEME_COLORS } from '../lib/themeColor.js';
import WorkerSopRunner from '../components/WorkerSopRunner.jsx';
import WorkerQueryTab from '../components/WorkerQueryTab.jsx';
import WorkerAttendanceTab from '../components/WorkerAttendanceTab.jsx';
import WorkerCheckInModal from '../components/WorkerCheckInModal.jsx';
import PushNotificationsModal from '../components/PushNotificationsModal.jsx';
import PwaInstallBanner from '../components/PwaInstallBanner.jsx';
import LunchCountdownCard from '../components/LunchCountdownCard.jsx';
import WorkPassportCard from '../components/WorkPassportCard.jsx';
import VerifiedBadge from '../components/VerifiedBadge.jsx';
import RecipeGuideViewer from '../components/RecipeGuideViewer.jsx';
import { isRecipeSop, parseRecipeFromSop, getTotalRecipeMinutes } from '../lib/recipes.js';
import {
  getOpenToWorkStatus,
  saveOpenToWorkStatus,
  buildWorkPassportSnapshot,
  getWorkPassportUrl,
  formatPassportShareText,
  hasVerifiedWorkPassport,
  resolveStaffPosition,
} from '../lib/workPassport.js';

const TAB_ORDER = ['tasks', 'query', 'attendance', 'profile'];

export default function WorkerView() {
  const { profile, signOut } = useAuth();
  const [tab, setTab] = useState('tasks');
  const [slideDir, setSlideDir] = useState(''); // '' | 'slide-left' | 'slide-right'
  const [restaurant, setRestaurant] = useState(null);
  const [sops, setSops] = useState([]);
  const [allSops, setAllSops] = useState([]);
  const [teammates, setTeammates] = useState([]);
  const [completions, setCompletions] = useState([]);
  const [sharedCompletions, setSharedCompletions] = useState([]);
  const [handovers, setHandovers] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [restaurantLeaves, setRestaurantLeaves] = useState([]);
  const [queries, setQueries] = useState([]);
  const [queryAckMap, setQueryAckMap] = useState(() => readQueryAckMap(profile.id));
  const [unreadNotices, setUnreadNotices] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [outlets, setOutlets] = useState([]);
  const [todayCheckIn, setTodayCheckIn] = useState(null);
  const [attendanceLogs, setAttendanceLogs] = useState([]);
  const [restaurantAttendanceToday, setRestaurantAttendanceToday] = useState([]);
  const [attendanceLoaded, setAttendanceLoaded] = useState(false);
  const [showCheckIn, setShowCheckIn] = useState(false);
  const [showCheckOutQr, setShowCheckOutQr] = useState(false);
  const [showLunchReturnQr, setShowLunchReturnQr] = useState(false);
  const [liveProfile, setLiveProfile] = useState(profile);
  const [staffPhoto, setStaffPhoto] = useState(() => {
    try {
      return (
        profile?.avatar_url ||
        profile?.photo_url ||
        localStorage.getItem(`sop_fast_staff_photo_${profile?.id}`) ||
        ''
      );
    } catch {
      return profile?.avatar_url || profile?.photo_url || '';
    }
  });
  const [staffPhotoErr, setStaffPhotoErr] = useState('');
  const [staffPhotoBusy, setStaffPhotoBusy] = useState(false);
  const staffPhotoInputRef = useRef(null);
  const [lunchVersion, setLunchVersion] = useState(0);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [notifPermission, setNotifPermission] = useState(() => getLunchNotificationPermission());
  const lunchAlertSentRef = useRef(new Set());
  const defaultTitleRef = useRef(typeof document !== 'undefined' ? document.title : 'Churmuri Task');
  const [checkInOrigin, setCheckInOrigin] = useState(null);
  const pendingSopRef = useRef(null);
  const [taskFilter, setTaskFilter] = useState('active');
  const [ackingNoticeId, setAckingNoticeId] = useState(null);
  const [activeSop, setActiveSop] = useState(null);
  const [sopOrigin, setSopOrigin] = useState(null);
  const [sopClosing, setSopClosing] = useState(false);
  const [activeRecipeGuide, setActiveRecipeGuide] = useState(null);
  const [workerGuideSearch, setWorkerGuideSearch] = useState('');
  const [showAlerts, setShowAlerts] = useState(false);
  const [handoverSop, setHandoverSop] = useState(null);
  const [handoverTargetId, setHandoverTargetId] = useState('');
  const [handoverStartDate, setHandoverStartDate] = useState(() => todayKey());
  const [handoverEndDate, setHandoverEndDate] = useState(() => todayKey());
  const [handoverReason, setHandoverReason] = useState('');
  const [handoverBusy, setHandoverBusy] = useState(false);
  const [handoverErr, setHandoverErr] = useState('');
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [leaveStartDate, setLeaveStartDate] = useState(() => todayKey());
  const [leaveEndDate, setLeaveEndDate] = useState(() => todayKey());
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveHandoverIds, setLeaveHandoverIds] = useState([]);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [leaveErr, setLeaveErr] = useState('');
  const [openToWork, setOpenToWork] = useState(() => getOpenToWorkStatus(profile).openToWork);
  const [openToWorkBusy, setOpenToWorkBusy] = useState(false);
  const [showWorkPassport, setShowWorkPassport] = useState(false);
  const [includeWorkplace, setIncludeWorkplace] = useState(true);
  const [passportCopied, setPassportCopied] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [lang, setLang] = useState(() => getSavedLanguage(profile));
  const [showLangMenu, setShowLangMenu] = useState(false);
  const langMenuRef = useRef(null);
  const t = useMemo(() => getT(lang), [lang]);
  const langMeta = useMemo(() => getLanguageMeta(lang), [lang]);

  useEffect(() => {
    if (!showLangMenu) return undefined;
    const onPointerDown = (e) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target)) {
        setShowLangMenu(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
    };
  }, [showLangMenu]);

  const handleSelectLanguage = useCallback(
    (nextLang) => {
      setLang(nextLang);
      setShowLangMenu(false);
      saveWorkerLanguage(profile.id, nextLang);
    },
    [profile.id]
  );

  // Brief opening animation with the staff member's real name (plays once on mount)
  const [showWelcome, setShowWelcome] = useState(true);
  const [welcomeLeaving, setWelcomeLeaving] = useState(false);

  // Swipe gesture & overlay close tracking refs
  const touchStartRef = useRef(null);
  const closeSopTimerRef = useRef(null);
  const sopsSeededRef = useRef(false);
  const seenSopIdsRef = useRef(new Set());
  const reviewsSeededRef = useRef(false);
  const seenReviewKeysRef = useRef(new Set());
  const repliesSeededRef = useRef(false);
  const seenReplyKeysRef = useRef(new Set());
  const noticesSeededRef = useRef(false);
  const seenNoticeIdsRef = useRef(new Set());
  const holidaysSeededRef = useRef(false);
  const seenHolidayIdsRef = useRef(new Set());
  const sopsRef = useRef([]);
  const notifPrefsCacheRef = useRef({ userId: null, ts: 0, prefs: null });
  const lastVisibleRefreshRef = useRef(0);
  const restaurantNameRef = useRef('Main Outlet');
  const queriesLoadedRef = useRef(false);
  const inFlightRef = useRef(new Set());

  useEffect(() => {
    sopsRef.current = sops;
  }, [sops]);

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
      .then(({ data }) => {
        if (data?.name) restaurantNameRef.current = data.name;
        setRestaurant(data);
      });
  }, [profile.restaurant_id]);

  const loadSops = useCallback(async () => {
    if (inFlightRef.current.has('sops')) return;
    inFlightRef.current.add('sops');
    try {
      const { data, error } = await supabase
        .from('sops')
        .select('*, sop_assignments!inner(worker_id)')
        .eq('restaurant_id', profile.restaurant_id)
        .eq('archived', false)
        .eq('sop_assignments.worker_id', profile.id);
      if (error) return;
      const list = data || [];
      setSops(list);

    if (!sopsSeededRef.current) {
      seenSopIdsRef.current = new Set(list.map((s) => s.id));
      sopsSeededRef.current = true;
    } else {
      const added = list.find((s) => !seenSopIdsRef.current.has(s.id));
      list.forEach((s) => seenSopIdsRef.current.add(s.id));
      if (added) {
        emitInAppAlert({
          kind: 'task_assigned',
          dedupeKey: `task-assigned-${added.id}`,
          title: 'New task assigned',
          body: `${added.title || 'New checklist'}${added.due_time ? ` (due ${added.due_time})` : ''}`,
          url: `/?tab=tasks&sop=${encodeURIComponent(added.id)}`,
        });
      }
    }
    } finally {
      inFlightRef.current.delete('sops');
    }
  }, [profile.restaurant_id, profile.id]);

  const loadTeammates = useCallback(async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, worker_role, role')
      .eq('restaurant_id', profile.restaurant_id)
      .eq('role', 'worker')
      .order('full_name', { ascending: true });
    if (!error && Array.isArray(data)) {
      setTeammates(data);
    }
  }, [profile.restaurant_id]);

  const loadAllRestaurantSops = useCallback(async () => {
    const { data, error } = await supabase
      .from('sops')
      .select('*')
      .eq('restaurant_id', profile.restaurant_id)
      .neq('archived', true);
    if (!error && Array.isArray(data)) {
      setAllSops(data);
    }
  }, [profile.restaurant_id]);

  const loadHandovers = useCallback(async () => {
    const { data } = await listTaskHandovers({ restaurantId: profile.restaurant_id });
    setHandovers(data || []);
  }, [profile.restaurant_id]);

  const loadLeaves = useCallback(async () => {
    const { data } = await listLeaveRequests({
      restaurantId: profile.restaurant_id,
    });
    const allRows = data || [];
    setRestaurantLeaves(allRows);
    setLeaves(allRows.filter((lv) => lv.worker_id === profile.id));
  }, [profile.restaurant_id, profile.id]);

  const loadSharedCompletions = useCallback(async () => {
    const { data, error } = await supabase
      .from('completions')
      .select('id, sop_id, worker_id, day_key, completed_at, review_status, step_completions')
      .eq('day_key', todayKey())
      .not('completed_at', 'is', null);
    if (!error && Array.isArray(data)) {
      setSharedCompletions(data);
    }
  }, []);

  const loadCompletions = useCallback(async () => {
    if (inFlightRef.current.has('completions')) return;
    inFlightRef.current.add('completions');
    try {
      const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const { data, error } = await supabase
        .from('completions')
        .select('*')
        .eq('worker_id', profile.id)
        .gte('day_key', cutoff)
        .order('updated_at', { ascending: false });
      if (error) {
        setLoadingData(false);
        return;
      }
      const list = data || [];
      setCompletions(list);
      setLoadingData(false);

      if (!reviewsSeededRef.current) {
        const initial = new Set();
        list.forEach((c) => {
          const rev = getCompletionReview(c);
          if (rev?.status === 'approved' || rev?.status === 'rejected') {
            initial.add(`${c.id}:${rev.status}:${rev.reviewed_at || rev.reason || ''}`);
          }
        });
        seenReviewKeysRef.current = initial;
        reviewsSeededRef.current = true;
      } else {
        for (const c of list) {
          const rev = getCompletionReview(c);
          if (rev?.status !== 'approved' && rev?.status !== 'rejected') continue;
          const key = `${c.id}:${rev.status}:${rev.reviewed_at || rev.reason || ''}`;
          if (!seenReviewKeysRef.current.has(key)) {
            seenReviewKeysRef.current.add(key);
            const sop = sopsRef.current.find((s) => s.id === c.sop_id);
            const isReject = rev.status === 'rejected';
            const kind = isReject ? 'task_rejected' : 'task_approved';
            emitInAppAlert({
              kind,
              dedupeKey: `task-review-${kind}-${c.id}`,
              title: isReject
                ? `Redo requested: ${sop?.title || 'Task'}`
                : `Approved: ${sop?.title || 'Task'}`,
              body: isReject
                ? rev.reason || 'Manager asked you to redo this task.'
                : 'Great work! Your submission was approved.',
              url: `/?tab=tasks&sop=${encodeURIComponent(c.sop_id)}`,
            });
            break;
          }
        }
      }
    } finally {
      inFlightRef.current.delete('completions');
    }
  }, [profile.id]);

  const loadQueries = useCallback(async () => {
    if (inFlightRef.current.has('queries')) return;
    inFlightRef.current.add('queries');
    try {
      const { data, error } = await listWorkerQueries(profile.id);
      if (error) return;
      queriesLoadedRef.current = true;
      const list = data || [];
      setQueries(list);

      if (!repliesSeededRef.current) {
        const initial = new Set();
        list.forEach((q) => {
          if (q.status === 'replied' && q.manager_reply) {
            initial.add(`${q.id}:${q.replied_at || q.manager_reply}`);
          }
        });
        seenReplyKeysRef.current = initial;
        repliesSeededRef.current = true;
      } else {
        for (const q of list) {
          if (q.status !== 'replied' || !q.manager_reply) continue;
          const key = `${q.id}:${q.replied_at || q.manager_reply}`;
          if (!seenReplyKeysRef.current.has(key)) {
            seenReplyKeysRef.current.add(key);
            emitInAppAlert({
              kind: 'query_replied',
              dedupeKey: `query-reply-${q.id}`,
              title: 'Reply to your query',
              body: String(q.manager_reply).slice(0, 180),
              url: '/?tab=query',
            });
            break;
          }
        }
      }
    } finally {
      inFlightRef.current.delete('queries');
    }
  }, [profile.id]);

  const loadNotices = useCallback(async () => {
    const { data, error } = await listWorkerUnreadNotices(profile.restaurant_id, profile.id);
    if (error) return;
    const filtered = (data || []).filter(
      (n) => !String(n?.title || '').toLowerCase().startsWith('redo requested:')
    );
    setUnreadNotices(filtered);

    if (!noticesSeededRef.current) {
      seenNoticeIdsRef.current = new Set(filtered.map((n) => n.id));
      noticesSeededRef.current = true;
    } else {
      const added = filtered.find((n) => !seenNoticeIdsRef.current.has(n.id));
      filtered.forEach((n) => seenNoticeIdsRef.current.add(n.id));
      if (added) {
        emitInAppAlert({
          kind: 'notice',
          dedupeKey: `notice-${added.id}`,
          title: added.title || 'New notice from manager',
          body: String(added.message || '').slice(0, 180),
          url: '/?tab=tasks',
        });
      }
    }
  }, [profile.restaurant_id, profile.id]);

  const loadHolidays = useCallback(async () => {
    const { data, error } = await listHolidays(profile.restaurant_id);
    if (error) return;
    const list = data || [];
    setHolidays(list);

    if (!holidaysSeededRef.current) {
      seenHolidayIdsRef.current = new Set(list.map((h) => h.id));
      holidaysSeededRef.current = true;
    } else {
      const added = list.find((h) => !seenHolidayIdsRef.current.has(h.id));
      list.forEach((h) => seenHolidayIdsRef.current.add(h.id));
      if (added) {
        emitInAppAlert({
          kind: 'holiday',
          dedupeKey: `holiday-${added.id}`,
          title: `Holiday: ${added.title || 'Upcoming holiday'}`,
          body: formatHolidayDate(added.holiday_date),
          url: '/?tab=tasks',
        });
      }
    }
  }, [profile.restaurant_id]);

  const loadOutlets = useCallback(async () => {
    if (inFlightRef.current.has('outlets')) return;
    inFlightRef.current.add('outlets');
    try {
      const { data } = await listOutlets(profile.restaurant_id, restaurantNameRef.current || 'Main Outlet');
      setOutlets(data || []);
    } finally {
      inFlightRef.current.delete('outlets');
    }
  }, [profile.restaurant_id]);

  const loadTodayAttendance = useCallback(async () => {
    if (inFlightRef.current.has('attendance')) return;
    inFlightRef.current.add('attendance');
    try {
      const today = todayKey();
      const [mine, team] = await Promise.all([
        listAttendanceLogs({
          restaurantId: profile.restaurant_id,
          workerId: profile.id,
        }),
        listAttendanceLogs({
          restaurantId: profile.restaurant_id,
          dayKey: today,
        }),
      ]);
      // A failed request must not wipe what is already on screen
      if (!mine.error) {
        const logs = mine.data || [];
        setAttendanceLogs(logs);
        setTodayCheckIn(logs.find((l) => l.day_key === today) || null);
        setAttendanceLoaded(true);
      }
      if (!team.error) {
        setRestaurantAttendanceToday(Array.isArray(team.data) ? team.data : []);
      }
    } finally {
      inFlightRef.current.delete('attendance');
    }
  }, [profile.restaurant_id, profile.id]);

  const loadLiveProfile = useCallback(async () => {
    if (inFlightRef.current.has('liveProfile')) return;
    inFlightRef.current.add('liveProfile');
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', profile.id)
        .maybeSingle();
      if (!error && data) {
        setLiveProfile(data);
      }
    } finally {
      inFlightRef.current.delete('liveProfile');
    }
  }, [profile.id]);

  useEffect(() => {
    setLiveProfile(profile);
  }, [profile]);

  useEffect(() => {
    // Load core task home data first so the screen settles fast
    loadSops();
    loadCompletions();
    loadTodayAttendance();
    loadNotices();
    loadQueries();
    loadHandovers();
    loadLeaves();

    // Slightly stagger secondary data so initial connection pool stays responsive
    const t = window.setTimeout(() => {
      loadSharedCompletions();
      loadAllRestaurantSops();
      loadTeammates();
      loadHolidays();
      loadOutlets();
    }, 250);
    return () => window.clearTimeout(t);
  }, [loadSops, loadAllRestaurantSops, loadTeammates, loadCompletions, loadSharedCompletions, loadHandovers, loadLeaves, loadQueries, loadNotices, loadHolidays, loadOutlets, loadTodayAttendance]);

  const lunchSchedule = useMemo(
    () => getWorkerLunchSchedule(liveProfile),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [liveProfile, lunchVersion]
  );

  const lunchReturnedAt = useMemo(
    () => getTodayLunchReturn(profile.id, todayKey(), todayCheckIn),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profile.id, todayCheckIn, lunchVersion, nowTick]
  );

  const lunchStatus = useMemo(
    () => evaluateLunchStatus(lunchSchedule, nowTick, lunchReturnedAt),
    [lunchSchedule, nowTick, lunchReturnedAt]
  );

  // Tick every 1s during active/warning/overdue lunch break; 30s otherwise
  useEffect(() => {
    const fast =
      lunchStatus.phase === 'active' ||
      lunchStatus.phase === 'warning' ||
      lunchStatus.phase === 'overdue';
    const id = window.setInterval(() => setNowTick(Date.now()), fast ? 1000 : 30000);
    return () => window.clearInterval(id);
  }, [lunchStatus.phase]);

  // Sync persistent notification bar & tab title until staff scans the restaurant QR
  useEffect(() => {
    const phase = lunchStatus.phase;
    const isRunning =
      !lunchReturnedAt && (phase === 'active' || phase === 'warning' || phase === 'overdue');

    if (isRunning) {
      const clock =
        phase === 'overdue'
          ? `+${formatCountdownClock(lunchStatus.overdueMs)}`
          : formatCountdownClock(lunchStatus.remainingMs);
      document.title =
        phase === 'overdue'
          ? `Lunch overdue (${clock}) — Churmuri Task`
          : `Lunch ${clock} left — Churmuri Task`;
      syncLunchBreakNotification({
        status: lunchStatus,
        nowMs: nowTick,
        labels: {
          title: `${t('lunchBreak')} · ${lunchStatus.startLabel}`,
          latePrefix: t('overdue'),
          leftSuffix: t('remaining'),
        },
      });
    } else {
      if (document.title !== defaultTitleRef.current) {
        document.title = defaultTitleRef.current;
      }
      closeLunchBreakNotification();
    }
  }, [lunchStatus, lunchReturnedAt, nowTick, t]);

  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined' && document.title !== defaultTitleRef.current) {
        document.title = defaultTitleRef.current;
      }
      closeLunchBreakNotification();
    };
  }, []);

  const handleEnableLunchNotifications = useCallback(async () => {
    const perm = await requestLunchNotificationPermission();
    setNotifPermission(perm);
    if (perm === 'granted') {
      await syncLunchBreakNotification({
        status: lunchStatus,
        force: true,
        nowMs: Date.now(),
        labels: {
          title: `${t('lunchBreak')} · ${lunchStatus.startLabel}`,
          latePrefix: t('overdue'),
          leftSuffix: t('remaining'),
        },
      });
    }
  }, [lunchStatus, t]);

  // Notify staff and auto-raise manager/owner query if lunch timer finishes without QR scan
  useEffect(() => {
    if (!lunchSchedule || lunchStatus.phase !== 'overdue' || lunchReturnedAt) return;
    const dKey = todayKey();
    const alertKey = `${dKey}:${profile.id}`;
    if (!lunchAlertSentRef.current.has(alertKey)) {
      lunchAlertSentRef.current.add(alertKey);
      emitInAppAlert({
        kind: 'task_overdue',
        dedupeKey: `lunch-overdue-${alertKey}`,
        title: t('lateLunchTitle'),
        body: t('lateLunchPendingNoTime'),
        url: '/?tab=tasks&action=lunch_return',
      });
    }
    reportLunchOverdueIfNeeded({
      workerId: profile.id,
      restaurantId: profile.restaurant_id,
      dayKey: dKey,
      schedule: lunchSchedule,
      existingQueries: queries,
    }).then((didReport) => {
      if (didReport) loadQueries();
    });
  }, [lunchSchedule, lunchStatus.phase, lunchReturnedAt, profile.id, profile.restaurant_id, queries, loadQueries, t]);

  // Automatic delayed-task check, manager inbox report, and repeating staff reminders at configured interval
  useEffect(() => {
    if (!sops.length || loadingData || !queriesLoadedRef.current) return;
    const REPEAT_KEY = 'sop_fast_delayed_repeat_ts_v1';
    const checkOverdue = async () => {
      let reportedAny = false;
      const nowMs = Date.now();
      const cached = notifPrefsCacheRef.current;
      let prefs = cached.userId === profile.id ? cached.prefs : null;
      if (cached.userId !== profile.id || nowMs - cached.ts > 5 * 60 * 1000) {
        prefs = await loadNotificationPreferences(profile.id).catch(() => prefs);
        notifPrefsCacheRef.current = { userId: profile.id, ts: nowMs, prefs };
      }
      const repeatEnabled = prefs?.push_enabled !== false && prefs?.overdue_alerts !== false;
      const repeatMs = Math.max(10, Math.min(120, Number(prefs?.overdue_repeat_minutes) || 30)) * 60000;
      let lastAlertMap = {};
      try {
        lastAlertMap = JSON.parse(localStorage.getItem(REPEAT_KEY) || '{}') || {};
      } catch {
        lastAlertMap = {};
      }
      let mapChanged = false;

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

          if (repeatEnabled) {
            const alertKey = `${dKey}:${sop.id}`;
            const prevTs = Number(lastAlertMap[alertKey] || 0);
            if (!prevTs || nowMs - prevTs >= repeatMs) {
              lastAlertMap[alertKey] = nowMs;
              mapChanged = true;
              const dueTime = getSopDueTime(sop);
              emitInAppAlert({
                kind: 'task_overdue',
                dedupeKey: `delayed-${alertKey}-${Math.floor(nowMs / repeatMs)}`,
                title: `${t('overdueTaskTitle')} - ${profile.full_name || ''}`.replace(/\s*-\s*$/, ''),
                body: dueTime
                  ? t('overdueTaskPendingMsg').replace('{task}', sop.title).replace('{due}', formatDueTime(dueTime))
                  : t('overdueTaskPendingNoDue').replace('{task}', sop.title),
                url: `/?tab=tasks&sop=${encodeURIComponent(sop.id)}`,
              });
            }
          }
        }
      }
      if (mapChanged) {
        try {
          localStorage.setItem(REPEAT_KEY, JSON.stringify(lastAlertMap));
        } catch {
          // ignore storage errors
        }
      }
      if (reportedAny) loadQueries();
    };
    checkOverdue();
    const timer = window.setInterval(checkOverdue, 30000);
    return () => window.clearInterval(timer);
  }, [sops, completions, queries, loadingData, profile.id, profile.restaurant_id, loadQueries]);

  // Realtime sync so manager replies and new notices appear automatically
  useEffect(() => {
    const rtTimers = {};
    const debounced = (key, fn, wait = 600) => {
      if (rtTimers[key]) window.clearTimeout(rtTimers[key]);
      rtTimers[key] = window.setTimeout(() => {
        delete rtTimers[key];
        fn();
      }, wait);
    };
    const channel = supabase
      .channel(`worker-queries-${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'completions', filter: `worker_id=eq.${profile.id}` }, () => {
        debounced('completions', loadCompletions);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'queries', filter: `worker_id=eq.${profile.id}` }, () => {
        debounced('queries', loadQueries);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notices', filter: `restaurant_id=eq.${profile.restaurant_id}` }, () => {
        debounced('notices', loadNotices);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notice_acknowledgements', filter: `worker_id=eq.${profile.id}` }, () => {
        debounced('notices', loadNotices);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'holidays', filter: `restaurant_id=eq.${profile.restaurant_id}` }, () => {
        debounced('holidays', loadHolidays);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${profile.id}` }, () => {
        debounced('liveProfile', loadLiveProfile);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'leave_requests', filter: `restaurant_id=eq.${profile.restaurant_id}` }, () => {
        debounced('leaves', () => {
          loadLeaves();
          loadHandovers();
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_handovers', filter: `restaurant_id=eq.${profile.restaurant_id}` }, () => {
        debounced('handovers', () => {
          loadHandovers();
          loadAllRestaurantSops();
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance_logs', filter: `restaurant_id=eq.${profile.restaurant_id}` }, () => {
        debounced('attendance', loadTodayAttendance);
      })
      .subscribe();
    const onLocalQueries = () => {
      setQueryAckMap(readQueryAckMap(profile.id));
      loadQueries();
    };
    const onLocalNotices = () => loadNotices();
    const onLocalHolidays = () => loadHolidays();
    const onLocalHandovers = () => {
      loadHandovers();
      loadAllRestaurantSops();
    };
    const onLocalLeaves = () => {
      loadLeaves();
      loadHandovers();
    };
    const onLocalOutlets = () => loadOutlets();
    const onLocalAttendance = () => loadTodayAttendance();
    const onLocalReviews = () => loadCompletions();
    const onLocalLunch = () => {
      setLunchVersion((v) => v + 1);
      loadLiveProfile();
      loadTodayAttendance();
    };
    const onStorage = (e) => {
      const k = e?.key;
      if (!k) return;
      if (k === 'sop_fast_queries_local_v1' || k.startsWith('sop_fast_query_acks_v1:')) {
        onLocalQueries();
      } else if (k === 'sop_fast_notices_local_v1' || k === 'sop_fast_notice_acks_local_v1') {
        onLocalNotices();
      } else if (k === 'sop_fast_holidays_local_v1') {
        onLocalHolidays();
      } else if (k === 'sop_fast_task_handovers_v1' || k === 'sop_fast_can_handover_v1') {
        onLocalHandovers();
      } else if (k === 'sop_fast_leave_requests_v1') {
        onLocalLeaves();
      } else if (
        k === 'sop_fast_outlets_local_v1' ||
        k === 'sop_fast_active_outlet_v1' ||
        k === 'sop_fast_entity_outlet_map_v1'
      ) {
        onLocalOutlets();
      } else if (
        k === 'sop_fast_attendance_logs_v1' ||
        k === 'sop_fast_attendance_checkouts_v1' ||
        k === 'sop_fast_staff_work_hours_v1'
      ) {
        onLocalAttendance();
      } else if (k === 'sop_fast_completion_reviews_v1') {
        onLocalReviews();
      } else if (k === 'sop_fast_staff_lunch_v1' || k === 'sop_fast_lunch_returns_v1') {
        onLocalLunch();
      }
    };
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastVisibleRefreshRef.current < 15000) return;
      lastVisibleRefreshRef.current = now;
      loadSops();
      loadCompletions();
      loadSharedCompletions();
      loadNotices();
      loadQueries();
      loadTodayAttendance();
      setNowTick(now);
    };
    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadCompletions();
        loadSharedCompletions();
        loadQueries();
        loadNotices();
        loadTodayAttendance();
      }
    }, 60000);
    window.addEventListener(QUERIES_CHANGED_EVENT, onLocalQueries);
    window.addEventListener(NOTICES_CHANGED_EVENT, onLocalNotices);
    window.addEventListener(HOLIDAYS_CHANGED_EVENT, onLocalHolidays);
    window.addEventListener(HANDOVERS_CHANGED_EVENT, onLocalHandovers);
    window.addEventListener(LEAVES_CHANGED_EVENT, onLocalLeaves);
    window.addEventListener(OUTLETS_CHANGED_EVENT, onLocalOutlets);
    window.addEventListener(ATTENDANCE_CHANGED_EVENT, onLocalAttendance);
    window.addEventListener(REVIEW_CHANGED_EVENT, onLocalReviews);
    window.addEventListener(LUNCH_CHANGED_EVENT, onLocalLunch);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      Object.values(rtTimers).forEach((id) => window.clearTimeout(id));
      window.clearInterval(pollTimer);
      supabase.removeChannel(channel);
      window.removeEventListener(QUERIES_CHANGED_EVENT, onLocalQueries);
      window.removeEventListener(NOTICES_CHANGED_EVENT, onLocalNotices);
      window.removeEventListener(HOLIDAYS_CHANGED_EVENT, onLocalHolidays);
      window.removeEventListener(HANDOVERS_CHANGED_EVENT, onLocalHandovers);
      window.removeEventListener(LEAVES_CHANGED_EVENT, onLocalLeaves);
      window.removeEventListener(OUTLETS_CHANGED_EVENT, onLocalOutlets);
      window.removeEventListener(ATTENDANCE_CHANGED_EVENT, onLocalAttendance);
      window.removeEventListener(REVIEW_CHANGED_EVENT, onLocalReviews);
      window.removeEventListener(LUNCH_CHANGED_EVENT, onLocalLunch);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [profile.id, profile.restaurant_id, loadSops, loadAllRestaurantSops, loadQueries, loadNotices, loadHolidays, loadHandovers, loadLeaves, loadSharedCompletions, loadOutlets, loadTodayAttendance, loadCompletions, loadLiveProfile]);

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

  const launchTask = useCallback(
    (sop, origin) => {
      if (closeSopTimerRef.current) {
        window.clearTimeout(closeSopTimerRef.current);
        closeSopTimerRef.current = null;
      }
      setSopOrigin(origin || null);
      setSopClosing(false);
      setActiveSop(sop);
    },
    []
  );

  const openTask = useCallback(
    (sop, e, allowWithoutCheckIn = false) => {
      const origin = getOriginFromEvent(e);
      if (!allowWithoutCheckIn && attendanceLoaded && !todayCheckIn) {
        pendingSopRef.current = { sop, origin };
        setCheckInOrigin(origin);
        setShowCheckIn(true);
        return;
      }
      launchTask(sop, origin);
    },
    [getOriginFromEvent, attendanceLoaded, todayCheckIn, launchTask]
  );

  const handleCloseCheckIn = useCallback(
    (didComplete = false) => {
      const wasCheckout = showCheckOutQr;
      const wasLunchReturn = showLunchReturnQr;
      setShowCheckIn(false);
      setShowCheckOutQr(false);
      setShowLunchReturnQr(false);
      if (!wasCheckout && !wasLunchReturn && didComplete && pendingSopRef.current) {
        const pending = pendingSopRef.current;
        pendingSopRef.current = null;
        window.setTimeout(() => {
          launchTask(pending.sop, pending.origin);
        }, 120);
      } else if (!didComplete) {
        pendingSopRef.current = null;
      }
    },
    [launchTask, showCheckOutQr, showLunchReturnQr]
  );

  const openCheckOutQr = useCallback(
    (e) => {
      pendingSopRef.current = null;
      setCheckInOrigin(getOriginFromEvent(e));
      setShowCheckIn(false);
      setShowLunchReturnQr(false);
      setShowCheckOutQr(true);
    },
    [getOriginFromEvent]
  );

  const openLunchReturnQr = useCallback(
    (e) => {
      pendingSopRef.current = null;
      setCheckInOrigin(getOriginFromEvent(e));
      setShowCheckIn(false);
      setShowCheckOutQr(false);
      setShowLunchReturnQr(true);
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

  // Deep-link to a specific assigned task when opening from a push notification
  const [deepLinkSopId, setDeepLinkSopId] = useState(() => {
    try {
      return new URL(window.location.href).searchParams.get('sop') || null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    const applyNav = (rawUrl) => {
      try {
        const parsed = new URL(rawUrl, window.location.origin);
        const nextTab = parsed.searchParams.get('tab');
        const sopId = parsed.searchParams.get('sop');
        const action = parsed.searchParams.get('action');
        if (nextTab && TAB_ORDER.includes(nextTab)) {
          setTab(nextTab);
        }
        if (action === 'lunch_return') {
          setTab('tasks');
          setShowCheckIn(false);
          setShowCheckOutQr(false);
          setShowLunchReturnQr(true);
          try {
            const clean = new URL(window.location.href);
            clean.searchParams.delete('action');
            window.history.replaceState({}, '', clean.pathname + clean.search + clean.hash);
          } catch {
            // ignore history errors
          }
        }
        if (sopId) {
          setTab('tasks');
          setDeepLinkSopId(sopId);
        }
      } catch {
        // ignore malformed URL
      }
    };
    applyNav(window.location.href);
    const onCustomNav = (event) => {
      if (event?.detail?.url) applyNav(event.detail.url);
    };
    window.addEventListener('sop-fast-navigate', onCustomNav);

    if (!('serviceWorker' in navigator)) {
      return () => window.removeEventListener('sop-fast-navigate', onCustomNav);
    }
    const onMessage = (event) => {
      if (event?.data?.type === 'SOP_FAST_NAVIGATE' && event.data?.url) {
        applyNav(event.data.url);
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('sop-fast-navigate', onCustomNav);
      navigator.serviceWorker.removeEventListener('message', onMessage);
    };
  }, []);

  useEffect(() => {
    if (!deepLinkSopId || !sops.length) return;
    const target = sops.find((s) => s.id === deepLinkSopId);
    if (!target) return;
    setTab('tasks');
    setDeepLinkSopId(null);
    openTask(target, null);
    try {
      const clean = new URL(window.location.href);
      clean.searchParams.delete('sop');
      window.history.replaceState({}, '', clean.pathname + clean.search + clean.hash);
    } catch {
      // ignore history errors
    }
  }, [deepLinkSopId, sops, openTask]);

  const openAttendance = useCallback(() => {
    switchTab('attendance');
  }, [switchTab]);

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

  useEffect(() => {
    setOpenToWork(getOpenToWorkStatus(profile).openToWork);
  }, [profile]);

  const ratingTrend30d = useMemo(
    () =>
      computeStaffRatingTrend({
        sops,
        completions,
        attendanceLogs,
        profile,
        days: 30,
      }),
    [sops, completions, attendanceLogs, profile]
  );

  const isPassportVerified = useMemo(
    () =>
      hasVerifiedWorkPassport({
        presentDays: metrics.presentDays,
        ratedDays: ratingTrend30d.ratedDaysCount,
        workerId: profile.id,
        attendanceLogs,
        completions,
      }),
    [metrics.presentDays, ratingTrend30d.ratedDaysCount, profile.id, attendanceLogs, completions]
  );

  const staffPositionLabel = useMemo(
    () => resolveStaffPosition(profile, getWorkerDepartment(profile)),
    [profile]
  );

  const workPassportSnapshot = useMemo(
    () =>
      buildWorkPassportSnapshot({
        profile,
        ratingTrend30d,
        metrics,
        attendanceLogs,
        restaurantName: restaurant?.name || '',
        deptFallback: getWorkerDepartment(profile),
        includeWorkplace,
        openToWork: false,
      }),
    [profile, ratingTrend30d, metrics, attendanceLogs, restaurant?.name, includeWorkplace]
  );

  const workPassportUrl = useMemo(
    () => getWorkPassportUrl(workPassportSnapshot, staffPhoto, profile?.id || ''),
    [workPassportSnapshot, staffPhoto, profile?.id]
  );

  const handleToggleOpenToWork = async () => {
    if (openToWorkBusy) return;
    const nextVal = !openToWork;
    setOpenToWork(nextVal);
    setOpenToWorkBusy(true);
    const { error } = await saveOpenToWorkStatus(profile.id, nextVal);
    if (error) {
      setOpenToWork(!nextVal);
    }
    setOpenToWorkBusy(false);
  };

  const handleCopyPassportLink = async () => {
    if (!workPassportUrl) return;
    try {
      await navigator.clipboard.writeText(workPassportUrl);
      setPassportCopied(true);
      window.setTimeout(() => setPassportCopied(false), 2000);
    } catch {
      // ignore clipboard errors in restricted iframes
    }
  };

  const handleSharePassport = async () => {
    const text = formatPassportShareText(workPassportSnapshot, workPassportUrl);
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${profile.full_name} — Verified Work Passport`,
          text,
          url: workPassportUrl,
        });
        return;
      } catch {
        // fall through to copy
      }
    }
    await handleCopyPassportLink();
  };

  const canHandover = getWorkerCanHandover(liveProfile);
  const teammateMap = useMemo(() => {
    const m = new Map();
    teammates.forEach((t) => m.set(t.id, t));
    return m;
  }, [teammates]);

  // Ensure any SOP referenced by an active incoming handover is fetched even if allSops was stale
  useEffect(() => {
    const today = todayKey();
    const incomingList = getIncomingHandoversForWorker({
      handovers,
      workerId: profile.id,
      dayKey: today,
    });
    if (incomingList.length === 0) return;
    const knownIds = new Set([...allSops.map((s) => s.id), ...sops.map((s) => s.id)]);
    const missingIds = Array.from(
      new Set(incomingList.map((h) => h.sop_id).filter((id) => id && !knownIds.has(id)))
    );
    if (missingIds.length === 0) return;
    let cancelled = false;
    supabase
      .from('sops')
      .select('*')
      .in('id', missingIds)
      .then(({ data, error }) => {
        if (cancelled || error || !Array.isArray(data) || data.length === 0) return;
        setAllSops((prev) => {
          const prevIds = new Set(prev.map((p) => p.id));
          const additions = data.filter((d) => d?.id && !prevIds.has(d.id));
          return additions.length > 0 ? [...prev, ...additions] : prev;
        });
      });
    return () => {
      cancelled = true;
    };
  }, [handovers, profile.id, allSops, sops]);

  const effectiveTaskEntries = useMemo(() => {
    const today = todayKey();
    const map = new Map();
    sops.forEach((sop) => {
      if (isRecipeSop(sop)) return; // Recipe guides stay in the Guides tab, never in daily tasks
      const outgoing = getOutgoingHandoverForSop({
        handovers,
        sopId: sop.id,
        workerId: profile.id,
        dayKey: today,
      });
      if (outgoing) return; // Handed over to a teammate for today
      const dKey = dayKeyFor(sop.type);
      const hasTodayActivity = completions.some(
        (c) => c.sop_id === sop.id && c.day_key === dKey
      );
      if (!hasTodayActivity && !isSopScheduledForDate(sop, today)) return;
      map.set(sop.id, { sop, handedOverFrom: null, handoverNote: '' });
    });

    const incomingList = getIncomingHandoversForWorker({
      handovers,
      workerId: profile.id,
      dayKey: today,
    });
    incomingList.forEach((h) => {
      const foundSop = allSops.find((s) => s.id === h.sop_id) || sops.find((s) => s.id === h.sop_id);
      if (!foundSop) return;
      const fromName = teammateMap.get(h.from_worker_id)?.full_name || 'Teammate';
      const existing = map.get(foundSop.id);
      if (!existing) {
        map.set(foundSop.id, {
          sop: foundSop,
          handedOverFrom: fromName,
          handoverNote: h.reason || '',
        });
      } else if (!existing.handedOverFrom) {
        // Also display handover badge if the receiver already had the task (e.g. shared/redo)
        map.set(foundSop.id, {
          ...existing,
          handedOverFrom: fromName,
          handoverNote: h.reason || existing.handoverNote || '',
        });
      }
    });
    return Array.from(map.values());
  }, [sops, allSops, handovers, completions, profile.id, teammateMap]);

  const workerRecipeGuides = useMemo(
    () => allSops.filter((s) => isRecipeSop(s)),
    [allSops]
  );

  const filteredWorkerGuides = useMemo(() => {
    const q = workerGuideSearch.trim().toLowerCase();
    if (!q) return workerRecipeGuides;
    return workerRecipeGuides.filter((sop) => {
      const r = parseRecipeFromSop(sop);
      const ingText = r.ingredients.map((i) => i.name).join(' ');
      return `${r.title} ${r.station} ${r.description} ${ingText}`.toLowerCase().includes(q);
    });
  }, [workerRecipeGuides, workerGuideSearch]);

  const taskItems = useMemo(() => {
    return effectiveTaskEntries.map(({ sop, handedOverFrom, handoverNote }) => {
      const dKey = dayKeyFor(sop.type);
      const completion = completions.find((c) => c.sop_id === sop.id && c.day_key === dKey);
      const meta = getSopMeta(sop);
      const isSharedAnyOne = meta.completion_mode === 'any_one';
      const teammateDone = isSharedAnyOne
        ? sharedCompletions.find(
            (c) => c.sop_id === sop.id && c.day_key === dKey && c.worker_id !== profile.id && c.completed_at
          )
        : null;
      const completedByTeammate = teammateDone
        ? teammateMap.get(teammateDone.worker_id)?.full_name || 'Teammate'
        : null;

      const selfDone =
        sop.type === 'onetime'
          ? Boolean(completions.find((c) => c.sop_id === sop.id && c.completed_at))
          : Boolean(completion?.completed_at);
      const isDone = selfDone || Boolean(completedByTeammate);
      const prog = isDone
        ? { done: sop.steps?.length || 0, total: sop.steps?.length || 0, pct: 100 }
        : computeProgress(sop, completion);
      const isInProgress = !isDone && prog.done > 0;
      const photoCount = (sop.steps || []).filter((s) => s.requirePhoto).length;
      const dueTime = getSopDueTime(sop);
      const isOverdue = !isDone && isTaskOverdue(sop, completion);
      const review = getCompletionReview(completion);
      const dueRepeatCount = getDueRecurringSteps(sop, completion, nowTick).length;
      return {
        sop,
        completion,
        prog,
        isDone,
        isInProgress,
        photoCount,
        dueTime,
        isOverdue,
        review,
        dueRepeatCount,
        handedOverFrom,
        handoverNote,
        isSharedAnyOne,
        completedByTeammate,
      };
    });
  }, [effectiveTaskEntries, completions, sharedCompletions, profile.id, teammateMap, nowTick]);

  const presentTodayWorkerIds = useMemo(() => {
    const ids = new Set();
    const today = todayKey();
    restaurantAttendanceToday.forEach((l) => {
      if (l?.day_key === today && l.worker_id && l.checked_in_at && !l.checked_out_at) {
        ids.add(l.worker_id);
      }
    });
    return ids;
  }, [restaurantAttendanceToday]);

  const isTeammateEligibleForRange = useCallback(
    (workerId, startDate, endDate) => {
      if (!workerId || workerId === profile.id) return false;
      const today = todayKey();
      const s = String(startDate || today).slice(0, 10);
      const e = String(endDate || s).slice(0, 10);
      const onApprovedLeave = restaurantLeaves.some((lv) => {
        if (lv.worker_id !== workerId || lv.status !== 'approved') return false;
        const ls = String(lv.start_date || '').slice(0, 10);
        const le = String(lv.end_date || ls).slice(0, 10);
        return Boolean(ls && s <= le && ls <= e);
      });
      if (onApprovedLeave) return false;
      const includesToday = s <= today && today <= e;
      if (includesToday && !presentTodayWorkerIds.has(workerId)) return false;
      return true;
    },
    [profile.id, restaurantLeaves, presentTodayWorkerIds]
  );

  const handleSubmitHandover = async (e) => {
    e.preventDefault();
    if (!handoverSop || !handoverTargetId) {
      setHandoverErr('Choose a present teammate to hand over this task.');
      return;
    }
    const startDate = handoverStartDate || todayKey();
    const endDate = handoverEndDate || startDate;
    if (!isTeammateEligibleForRange(handoverTargetId, startDate, endDate)) {
      setHandoverTargetId('');
      setHandoverErr('Tasks can only be handed over to present staff who are not on leave.');
      return;
    }
    setHandoverBusy(true);
    setHandoverErr('');

    // If this task is currently sent back for Redo, carry the Redo context to the teammate
    const dKey = dayKeyFor(handoverSop.type);
    const currentComp = completions.find((c) => c.sop_id === handoverSop.id && c.day_key === dKey);
    const rev = getCompletionReview(currentComp);
    const baseNote = String(handoverReason || '').trim();
    const finalReason =
      rev?.status === 'rejected'
        ? `Redo: ${rev.reason || 'Please redo this task'}${baseNote ? ` · ${baseNote}` : ''}`
        : baseNote;

    const { error, localOnly } = await createTaskHandover({
      restaurantId: profile.restaurant_id,
      sopId: handoverSop.id,
      fromWorkerId: profile.id,
      toWorkerId: handoverTargetId,
      startDate: handoverStartDate || todayKey(),
      endDate: handoverEndDate || handoverStartDate || todayKey(),
      reason: finalReason,
      source: 'manual',
      createdBy: profile.id,
    });
    setHandoverBusy(false);
    if (error) {
      setHandoverErr(error.message || 'Could not hand over task.');
      return;
    }
    if (localOnly) {
      loadHandovers();
      setHandoverErr('Saved on this device only — run the task_handovers SQL migration in Supabase so teammates receive it.');
      return;
    }
    setHandoverSop(null);
    setHandoverTargetId('');
    setHandoverReason('');
    loadHandovers();
  };

  const handleSubmitLeave = async (e) => {
    e.preventDefault();
    setLeaveBusy(true);
    setLeaveErr('');
    const finalEnd = leaveEndDate || leaveStartDate;
    const validLeaveTargets = leaveHandoverIds.filter((id) =>
      isTeammateEligibleForRange(id, leaveStartDate, finalEnd)
    );
    const { error, localOnly } = await createLeaveRequest({
      restaurantId: profile.restaurant_id,
      workerId: profile.id,
      startDate: leaveStartDate,
      endDate: finalEnd,
      reason: leaveReason,
      handoverToWorkerIds: validLeaveTargets,
    });
    setLeaveBusy(false);
    if (error) {
      setLeaveErr(error.message || 'Could not send leave request.');
      return;
    }
    if (localOnly) {
      loadLeaves();
      setLeaveErr('Saved on this device only — manager will not receive it until the leave_requests table is created in Supabase.');
      return;
    }
    setShowLeaveModal(false);
    setLeaveReason('');
    setLeaveHandoverIds([]);
    loadLeaves();
  };

  const openTasks = taskItems
    .filter((i) => !i.isDone)
    .sort((a, b) => {
      const aRej = a.review?.status === 'rejected' ? 1 : 0;
      const bRej = b.review?.status === 'rejected' ? 1 : 0;
      return bRej - aRej;
    });
  const doneTasks = taskItems.filter((i) => i.isDone);

  const greeting = getGreetingLocalized(lang);
  const firstName = (profile.full_name || 'there').split(' ')[0];

  const isActiveCheckedIn = Boolean(todayCheckIn && !todayCheckIn.checked_out_at);
  const isCheckedOutToday = Boolean(todayCheckIn && todayCheckIn.checked_out_at);
  const checkedInTimeLabel = todayCheckIn?.checked_in_at
    ? new Date(todayCheckIn.checked_in_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : '';
  const checkedOutTimeLabel = todayCheckIn?.checked_out_at
    ? new Date(todayCheckIn.checked_out_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : '';

  const locale = getLocaleForLang(lang);
  const dynamicTexts = useMemo(() => {
    const arr = [];
    taskItems.forEach((item) => {
      if (item.sop?.title) arr.push(item.sop.title);
      const dept = getSopDepartment(item.sop);
      if (dept) arr.push(dept);
      if (item.review?.reason) arr.push(item.review.reason);
      if (item.handoverNote) arr.push(item.handoverNote);
    });
    unreadNotices.forEach((n) => {
      if (n?.title) arr.push(n.title);
      if (n?.message) arr.push(n.message);
    });
    holidays.forEach((h) => {
      if (h?.title) arr.push(h.title);
      if (h?.details) arr.push(h.details);
    });
    leaves.forEach((lv) => {
      if (lv?.reason) arr.push(lv.reason);
      if (lv?.manager_reason) arr.push(lv.manager_reason);
    });
    if (handoverSop?.title) arr.push(handoverSop.title);
    if (profile.worker_role) arr.push(profile.worker_role);
    return arr;
  }, [taskItems, unreadNotices, holidays, leaves, handoverSop?.title, profile.worker_role]);
  const tr = useTextTranslator(dynamicTexts, lang);

  const greetingNote =
    openTasks.length === 0
      ? t('allCaughtUpToday')
      : openTasks.length === 1
      ? t('oneTaskLeft')
      : `${openTasks.length} ${t('manyTasksLeft')}`;

  const queryActionCount = useMemo(() => {
    return queries.filter((q) => {
      if (isLunchOverdueQuery(q)) {
        if (isQueryAcknowledged(q, queryAckMap)) return false;
        if (isQueryReplied(q)) return true;
        return !lunchReturnedAt;
      }
      let isTaskDone = false;
      if (isOverdueTaskQuery(q)) {
        const title = extractOverdueTaskTitle(q.message);
        const matchedSop = title
          ? sops.find((s) => String(s.title || '').trim().toLowerCase() === title.toLowerCase())
          : null;
        if (matchedSop) {
          isTaskDone =
            matchedSop.type === 'onetime'
              ? Boolean(completions.find((c) => c.sop_id === matchedSop.id && c.completed_at))
              : Boolean(
                  completions.find(
                    (c) =>
                      c.sop_id === matchedSop.id &&
                      c.day_key === dayKeyFor(matchedSop.type) &&
                      c.completed_at
                  )
                );
        }
      }
      return needsWorkerQueryAction(q, queryAckMap, isTaskDone);
    }).length;
  }, [queries, queryAckMap, sops, completions, lunchReturnedAt]);

  const navItems = [
    { id: 'tasks', label: t('tabTasks'), icon: ClipboardList },
    { id: 'query', label: t('tabQuery'), icon: MessageSquare, badge: queryActionCount },
    { id: 'attendance', label: t('tabAttendance'), icon: CalendarCheck2 },
    { id: 'profile', label: t('tabProfile'), icon: User },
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
            {restaurant?.name || 'Churmuri Task'}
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
                {item.badge > 0 && (
                  <span className="w-side-badge w-num">{item.badge}</span>
                )}
              </button>
            );
          })}
          <div style={{ flex: 1 }} />
        </aside>

        <div style={{ flex: 1, minWidth: 0 }}>
          {/* Minimal Top Bar: attendance on Tasks/Query, Sign out icon only on Profile */}
          <header className="w-topbar">
            <span className="w-brand">{restaurant?.name || 'Churmuri Task'}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div className="w-lang-menu-wrap" ref={langMenuRef}>
                <button
                  type="button"
                  className="w-lang-pill-btn"
                  onClick={() => setShowLangMenu((v) => !v)}
                  aria-haspopup="menu"
                  aria-expanded={showLangMenu}
                  aria-label="Change language"
                  title={t('language')}
                >
                  <Globe size={15} />
                  <span>{langMeta.short}</span>
                </button>
                {showLangMenu && (
                  <div className="w-lang-dropdown" role="menu">
                    {LANGUAGES.map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={lang === l.id}
                        className={`w-lang-option ${lang === l.id ? 'active' : ''}`}
                        onClick={() => handleSelectLanguage(l.id)}
                      >
                        <span>{l.native}</span>
                        {lang === l.id && <Check size={14} strokeWidth={2.6} />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {tab === 'profile' ? (
                <button
                  type="button"
                  className="w-attendance-strip w-signout-icon-btn"
                  onClick={signOut}
                  aria-label={t('signOut')}
                  title={t('signOut')}
                >
                  <LogOut size={19} color="var(--w-red)" />
                </button>
              ) : tab === 'attendance' ? null : (
                <button
                  type="button"
                  className="w-attendance-strip"
                  onClick={openAttendance}
                  aria-label={`Open attendance tab (${metrics.presentDays} days present${
                    metrics.leaveDays > 0 ? `, ${metrics.leaveDays} leave days` : ''
                  })`}
                  title={t('attendance')}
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
            </div>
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
                  <PwaInstallBanner compact />
                  {/* Big Rounded Lunch Break Countdown Clock */}
                  <LunchCountdownCard
                    status={lunchStatus}
                    onScanQr={openLunchReturnQr}
                    notificationPermission={notifPermission}
                    onEnableNotifications={handleEnableLunchNotifications}
                    lang={lang}
                    t={t}
                  />

                  {/* Manager Notice replaces greeting box until acknowledged */}
                  {unreadNotices.length > 0 ? (
                    <>
                      <section className="w-notice-box" role="alert" aria-live="polite">
                        <div className="w-notice-top">
                          <span className="w-notice-badge">
                            <Megaphone size={15} />
                            <span>{t('noticeFromManager')}</span>
                          </span>
                          {unreadNotices.length > 1 && (
                            <span className="w-notice-count w-num">1 / {unreadNotices.length}</span>
                          )}
                        </div>
                        {unreadNotices[0].title && (
                          <h1 className="w-notice-title">{tr(unreadNotices[0].title)}</h1>
                        )}
                        <p className="w-notice-msg">{tr(unreadNotices[0].message)}</p>
                        <button
                          type="button"
                          className="w-notice-ack-btn"
                          disabled={ackingNoticeId === unreadNotices[0].id}
                          onClick={() => handleAcknowledgeNotice(unreadNotices[0].id)}
                        >
                          <Check size={17} strokeWidth={3} />
                          <span>
                            {ackingNoticeId === unreadNotices[0].id ? t('saving') : t('acknowledge')}
                          </span>
                        </button>
                      </section>

                      {attendanceLoaded && !isActiveCheckedIn && (
                        <div className="w-checkin-banner">
                          <span className="w-checkin-banner-text">
                            {isCheckedOutToday
                              ? `${t('checkedOutAt')} ${checkedOutTimeLabel}`
                              : t('checkInStart')}
                          </span>
                          <button
                            type="button"
                            className="w-checkin-banner-btn"
                            onClick={(e) => {
                              pendingSopRef.current = null;
                              setCheckInOrigin(getOriginFromEvent(e));
                              setShowCheckIn(true);
                            }}
                          >
                            <QrCode size={16} />
                            <span>{isCheckedOutToday ? t('checkInAgain') : t('checkIn')}</span>
                          </button>
                        </div>
                      )}
                      {isActiveCheckedIn && (
                        <div className="w-checkin-banner">
                          <span className="w-checkin-banner-text w-num">{t('inSince')} {checkedInTimeLabel}</span>
                          <button
                            type="button"
                            className="w-checkin-banner-btn"
                            style={{ background: '#dc2626' }}
                            onClick={openCheckOutQr}
                          >
                            <LogOut size={15} />
                            <span>{t('checkOut')}</span>
                          </button>
                        </div>
                      )}
                    </>
                  ) : (
                    /* Personalized Time-of-Day Greeting Box */
                    <section className="w-greeting-box">
                      <h1 className="w-greeting-title">
                        {greeting}, {firstName}
                      </h1>
                      <p className="w-greeting-sub">
                        {attendanceLoaded && !todayCheckIn
                          ? t('checkInFirst')
                          : isCheckedOutToday
                          ? `${t('checkedOutAt')} ${checkedOutTimeLabel} · ${t('seeYouNextShift')}`
                          : isActiveCheckedIn
                          ? `${t('inSince')} ${checkedInTimeLabel} · ${greetingNote}`
                          : greetingNote}
                      </p>
                      {attendanceLoaded && !isActiveCheckedIn && (
                        <button
                          type="button"
                          className="w-greeting-checkin-btn"
                          onClick={(e) => {
                            pendingSopRef.current = null;
                            setCheckInOrigin(getOriginFromEvent(e));
                            setShowCheckIn(true);
                          }}
                        >
                          <QrCode size={17} />
                          <span>{isCheckedOutToday ? t('checkInAgain') : t('checkIn')}</span>
                        </button>
                      )}
                      {isActiveCheckedIn && (
                        <button
                          type="button"
                          className="w-greeting-checkin-btn is-checkout"
                          onClick={openCheckOutQr}
                        >
                          <LogOut size={16} />
                          <span>{t('checkOut')}</span>
                        </button>
                      )}
                    </section>
                  )}

                  {loadingData ? (
                    <div className="spinner" />
                  ) : taskItems.length === 0 && workerRecipeGuides.length === 0 ? (
                    <div className="w-card" style={{ textAlign: 'center', padding: '44px 20px' }}>
                      <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>{t('noTasksRightNow')}</div>
                      <div style={{ fontSize: 15, color: 'var(--w-muted)', fontWeight: 600 }}>
                        {t('checkBackLater')}
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="w-filter-bar">
                        <div className="w-filter-row" role="tablist" aria-label="Task filter">
                          <button
                            type="button"
                            role="tab"
                            aria-selected={taskFilter === 'active'}
                            className={`w-filter-btn w-num ${taskFilter === 'active' ? 'active' : ''}`}
                            onClick={() => setTaskFilter('active')}
                          >
                            {t('active')} ({openTasks.length})
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={taskFilter === 'completed'}
                            className={`w-filter-btn w-num ${taskFilter === 'completed' ? 'active' : ''}`}
                            onClick={() => setTaskFilter('completed')}
                          >
                            {t('completed')} ({doneTasks.length})
                          </button>
                          {workerRecipeGuides.length > 0 && (
                            <button
                              type="button"
                              role="tab"
                              aria-selected={taskFilter === 'guides'}
                              className={`w-filter-btn w-num ${taskFilter === 'guides' ? 'active' : ''}`}
                              onClick={() => setTaskFilter('guides')}
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                            >
                              <BookOpen size={14} />
                              <span>Guides ({workerRecipeGuides.length})</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {taskFilter === 'guides' ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                          <div className="m-team-search-wrap" style={{ maxWidth: '100%' }}>
                            <Search size={17} className="m-team-search-icon" aria-hidden="true" />
                            <input
                              type="search"
                              className="m-team-search-input"
                              value={workerGuideSearch}
                              onChange={(e) => setWorkerGuideSearch(e.target.value)}
                              placeholder="Search dish or ingredient..."
                              aria-label="Search recipe guides"
                            />
                            {workerGuideSearch && (
                              <button
                                type="button"
                                className="m-team-search-clear"
                                onClick={() => setWorkerGuideSearch('')}
                                aria-label="Clear search"
                              >
                                <X size={15} />
                              </button>
                            )}
                          </div>

                          {filteredWorkerGuides.length === 0 ? (
                            <div className="w-card" style={{ textAlign: 'center', padding: '32px 20px' }}>
                              <div style={{ fontSize: 16, fontWeight: 800 }}>No matching recipes</div>
                            </div>
                          ) : (
                            <div className="w-task-list">
                              {filteredWorkerGuides.map((sop) => {
                                const r = parseRecipeFromSop(sop);
                                const totalMins = getTotalRecipeMinutes(r);
                                const ingCount = r.ingredients.filter((i) => i.name.trim()).length;
                                const stepCount = r.steps.filter((s) => s.text.trim()).length;
                                return (
                                  <button
                                    key={sop.id}
                                    type="button"
                                    className="w-card"
                                    onClick={() => setActiveRecipeGuide(sop)}
                                    style={{
                                      width: '100%',
                                      textAlign: 'left',
                                      padding: 12,
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 12,
                                      border: '1px solid #e2e8f0',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <div
                                      style={{
                                        width: 60,
                                        height: 60,
                                        borderRadius: 14,
                                        overflow: 'hidden',
                                        flexShrink: 0,
                                        background: '#fff7ed',
                                        color: '#ea580c',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                      }}
                                    >
                                      {r.photoUrl ? (
                                        <img
                                          src={r.photoUrl}
                                          alt={r.title}
                                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                        />
                                      ) : (
                                        <ChefHat size={26} />
                                      )}
                                    </div>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                      <div style={{ fontSize: 16, fontWeight: 900, color: '#0f172a', marginBottom: 2 }}>
                                        {tr(r.title)}
                                      </div>
                                      <div
                                        className="w-num"
                                        style={{
                                          display: 'flex',
                                          alignItems: 'center',
                                          flexWrap: 'wrap',
                                          gap: 8,
                                          fontSize: 12.5,
                                          fontWeight: 700,
                                          color: '#64748b',
                                        }}
                                      >
                                        <span style={{ color: '#ea580c', fontWeight: 800 }}>{tr(r.station)}</span>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                          <UtensilsCrossed size={11} />
                                          {ingCount}
                                        </span>
                                        <span>· {stepCount} steps</span>
                                        {totalMins > 0 && (
                                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                            <Clock size={11} />
                                            {totalMins}m
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                    <ChevronRight size={20} color="#94a3b8" style={{ flexShrink: 0 }} />
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ) : taskFilter === 'active' ? (
                        openTasks.length > 0 ? (
                          <div className="w-task-list">
                            {openTasks.map(({ sop, prog, isInProgress, photoCount, dueTime, isOverdue, review, handedOverFrom, handoverNote, isSharedAnyOne }) => {
                              const isRedoHandover = Boolean(handedOverFrom && /^Redo:/i.test(String(handoverNote || '')));
                              const cleanHandoverNote = isRedoHandover
                                ? String(handoverNote || '').replace(/^Redo:\s*/i, '').trim()
                                : handoverNote;
                              const isRejected = review?.status === 'rejected' || isRedoHandover;
                              const redoReasonText =
                                review?.status === 'rejected'
                                  ? review.reason || 'Please review the instructions and redo this task.'
                                  : cleanHandoverNote || 'Please review the instructions and redo this task.';
                              const deptName = getSopDepartment(sop);
                              const deptColor = getDepartmentColor(deptName);
                              return (
                                <div
                                  key={sop.id}
                                  className={`w-task-card dept-solid-card ${isOverdue ? 'is-overdue-ring' : ''}`}
                                  style={{
                                    background: isRejected ? '#dc2626' : deptColor.accent,
                                    color: '#ffffff',
                                  }}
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
                                    <div style={{ fontSize: 17.5, fontWeight: 800, color: '#ffffff' }}>
                                      {isRejected && <span className="w-redo-badge">{t('redo')}</span>}
                                      {tr(sop.title)}
                                    </div>
                                    {handedOverFrom && (
                                      <div className="w-handover-badge">
                                        <ArrowRightLeft size={12} />
                                        <span>
                                          {t('handedOverFrom')} {handedOverFrom}
                                          {!isRedoHandover && cleanHandoverNote ? ` · ${tr(cleanHandoverNote)}` : ''}
                                        </span>
                                      </div>
                                    )}
                                    <div
                                      className="w-num"
                                      style={{
                                        fontSize: 14,
                                        fontWeight: 700,
                                        color: 'rgba(255, 255, 255, 0.9)',
                                        marginTop: 3,
                                        display: 'flex',
                                        alignItems: 'center',
                                        flexWrap: 'wrap',
                                        gap: 4,
                                      }}
                                    >
                                      <span style={{ color: '#ffffff', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                        <span
                                          aria-hidden="true"
                                          style={{
                                            width: 7,
                                            height: 7,
                                            borderRadius: 999,
                                            background: '#ffffff',
                                            display: 'inline-block',
                                          }}
                                        />
                                        {(() => {
                                          const dHit = translateDept(deptName, lang);
                                          return dHit !== deptName ? dHit : tr(deptName);
                                        })()}
                                      </span>
                                      <span>
                                        · {sop.type === 'onetime' ? t('oneTime') : t('daily')}
                                        {isSharedAnyOne ? ` · ${t('shared')}` : ''}
                                        {' · '}
                                        {prog.done}/{prog.total} {t('steps')}
                                        {photoCount > 0 ? ` · ${t('photo')}` : ''}
                                      </span>
                                    </div>
                                    {isRejected && (
                                      <div className="w-redo-reason-box">
                                        <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                                        <span>
                                          {t('reason')}: {tr(redoReasonText)}
                                        </span>
                                      </div>
                                    )}
                                    {dueTime && !isRejected && (
                                      <div
                                        className="w-num"
                                        style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: 5,
                                          marginTop: 5,
                                          fontSize: 13.5,
                                          fontWeight: 800,
                                          color: isOverdue ? '#fef08a' : '#ffffff',
                                        }}
                                      >
                                        {isOverdue ? <AlertTriangle size={14} /> : <Clock size={14} />}
                                        <span>
                                          {isOverdue
                                            ? `${t('delayedDue')} ${formatDueTime(dueTime)}`
                                            : `${t('dueBy')} ${formatDueTime(dueTime)}`}
                                        </span>
                                      </div>
                                    )}
                                    {(() => {
                                      const shLabel = getSopShiftLabel(getSopMeta(sop)?.schedule_config?.shift);
                                      if (!shLabel || isRejected) return null;
                                      return (
                                        <span
                                          style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            marginTop: 5,
                                            marginLeft: dueTime ? 8 : 0,
                                            padding: '2px 8px',
                                            borderRadius: 999,
                                            background: 'rgba(255,255,255,0.2)',
                                            color: '#ffffff',
                                            fontSize: 11.5,
                                            fontWeight: 800,
                                          }}
                                        >
                                          {shLabel} shift
                                        </span>
                                      );
                                    })()}
                                    {prog.done > 0 && (
                                      <div className="w-progress" style={{ marginTop: 10 }}>
                                        <div className="w-progress-fill" style={{ width: `${prog.pct}%` }} />
                                      </div>
                                    )}
                                  </div>

                                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6, flexShrink: 0 }}>
                                    <button
                                      type="button"
                                      className="w-btn w-btn-sm"
                                      style={{
                                        background: '#ffffff',
                                        color: isRejected ? '#dc2626' : '#111317',
                                        border: '0',
                                      }}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openTask(sop, e);
                                      }}
                                    >
                                      {isRejected ? t('redo') : isInProgress ? t('continueBtn') : t('start')}
                                    </button>
                                    {canHandover && !handedOverFrom && (
                                      <button
                                        type="button"
                                        className="w-handover-link-btn"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setHandoverSop(sop);
                                          setHandoverTargetId('');
                                          setHandoverStartDate(todayKey());
                                          setHandoverEndDate(todayKey());
                                          setHandoverReason('');
                                          setHandoverErr('');
                                          loadTodayAttendance();
                                          loadLeaves();
                                        }}
                                      >
                                        <ArrowRightLeft size={12} />
                                        <span>{t('handOver')}</span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="w-card" style={{ textAlign: 'center', padding: '36px 20px' }}>
                            <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>{t('allCaughtUp')}</div>
                            <div style={{ fontSize: 15, color: 'var(--w-muted)', fontWeight: 600 }}>
                              {t('noPendingTasks')}
                            </div>
                            {doneTasks.length > 0 && (
                              <button
                                type="button"
                                className="w-btn w-btn-sm"
                                style={{
                                  marginTop: 14,
                                  background: '#ffffff',
                                  color: '#141414',
                                  border: '1px solid #d1d5db',
                                }}
                                onClick={() => setTaskFilter('completed')}
                              >
                                {t('viewCompleted')} ({doneTasks.length})
                              </button>
                            )}
                          </div>
                        )
                      ) : doneTasks.length > 0 ? (
                        <div className="w-task-list">
                          {doneTasks.map(({ sop, prog, review, dueRepeatCount, completedByTeammate }) => {
                            const isApproved = review?.status === 'approved';
                            const isDoneByMate = Boolean(completedByTeammate);
                            const deptName = getSopDepartment(sop);
                            const deptColor = getDepartmentColor(deptName);
                            const isSolidDone = !isApproved && !isDoneByMate;
                            return (
                              <div
                                key={sop.id}
                                className={`w-task-card ${isSolidDone ? 'dept-solid-card' : 'is-done'}`}
                                style={
                                  isSolidDone
                                    ? {
                                        background: deptColor.accent,
                                        color: '#ffffff',
                                      }
                                    : {
                                        borderLeftWidth: 5,
                                        borderLeftColor: deptColor.accent,
                                      }
                                }
                                role={isDoneByMate ? undefined : 'button'}
                                tabIndex={isDoneByMate ? undefined : 0}
                                onClick={(e) => !isDoneByMate && openTask(sop, e, true)}
                                onKeyDown={(e) => {
                                  if (!isDoneByMate && (e.key === 'Enter' || e.key === ' ')) {
                                    e.preventDefault();
                                    openTask(sop, e, true);
                                  }
                                }}
                              >
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div
                                    style={{
                                      fontSize: 16.5,
                                      fontWeight: 800,
                                      color: isSolidDone ? '#ffffff' : 'var(--w-muted)',
                                    }}
                                  >
                                    {tr(sop.title)}
                                  </div>
                                  <div
                                    className="w-num"
                                    style={{
                                      fontSize: 13.5,
                                      fontWeight: 800,
                                      color: isSolidDone
                                        ? dueRepeatCount > 0
                                          ? '#fef08a'
                                          : 'rgba(255, 255, 255, 0.92)'
                                        : isDoneByMate
                                        ? '#065f46'
                                        : dueRepeatCount > 0
                                        ? '#dc2626'
                                        : isApproved
                                        ? '#065f46'
                                        : 'var(--w-tab-accent)',
                                      marginTop: 2,
                                    }}
                                  >
                                    {isDoneByMate
                                      ? `${t('completedBy')} ${completedByTeammate}`
                                      : dueRepeatCount > 0
                                      ? `${t('nextCheckDue')} (${dueRepeatCount} ${dueRepeatCount === 1 ? t('repeatingStep') : t('repeatingSteps')})`
                                      : isApproved
                                      ? t('approvedByManager')
                                      : `${prog.total}/${prog.total} ${t('awaitingReview')}`}
                                  </div>
                                </div>
                                {!isDoneByMate && (
                                  <button
                                    type="button"
                                    className="w-btn w-btn-sm w-btn-subtle"
                                    style={
                                      isSolidDone
                                        ? {
                                            background: '#ffffff',
                                            color: dueRepeatCount > 0 ? '#dc2626' : '#111317',
                                            borderColor: '#ffffff',
                                          }
                                        : dueRepeatCount > 0
                                        ? { color: '#dc2626' }
                                        : isApproved
                                        ? { color: '#ffffff', background: '#16a34a', borderColor: '#16a34a' }
                                        : undefined
                                    }
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openTask(sop, e, true);
                                    }}
                                  >
                                    {dueRepeatCount > 0 ? (
                                      <Clock size={15} />
                                    ) : isApproved ? (
                                      <ShieldCheck size={15} strokeWidth={2.6} />
                                    ) : (
                                      <Check size={15} strokeWidth={3} />
                                    )}
                                    <span>{dueRepeatCount > 0 ? t('logCheck') : isApproved ? t('approved') : t('submitted')}</span>
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="w-card" style={{ textAlign: 'center', padding: '36px 20px' }}>
                          <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>{t('noCompletedTasks')}</div>
                          <div style={{ fontSize: 15, color: 'var(--w-muted)', fontWeight: 600 }}>
                            {t('finishedWillShow')}
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {/* Manager-posted holidays shown below all tasks */}
                  {holidays.length > 0 && (
                    <section className="w-holiday-list" aria-label={t('upcomingHolidays')}>
                      {holidays.map((holiday) => (
                        <div key={holiday.id} className="w-holiday-box">
                          <div className="w-holiday-icon" aria-hidden="true">
                            <Calendar size={22} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div className="w-holiday-kicker">
                              {t('holiday')} · {formatHolidayDate(holiday.holiday_date, locale)}
                            </div>
                            <div className="w-holiday-title">{tr(holiday.title)}</div>
                            {holiday.details && (
                              <div className="w-holiday-details">{tr(holiday.details)}</div>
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
                  sops={sops}
                  completions={completions}
                  ackMap={queryAckMap}
                  onCreated={loadQueries}
                  onOpenTask={(sop, e) => openTask(sop, e)}
                  onAckChange={() => setQueryAckMap(readQueryAckMap(profile.id))}
                  onScanLunchQr={openLunchReturnQr}
                  lunchReturnedToday={Boolean(lunchReturnedAt)}
                  lang={lang}
                  t={t}
                />
              )}

              {tab === 'attendance' && (
                <WorkerAttendanceTab
                  metrics={metrics}
                  profile={profile}
                  sops={sops}
                  completions={completions}
                  attendanceLogs={attendanceLogs}
                  todayCheckIn={todayCheckIn}
                  attendanceLoaded={attendanceLoaded}
                  holidays={holidays}
                  onCheckIn={(e) => {
                    pendingSopRef.current = null;
                    setCheckInOrigin(getOriginFromEvent(e));
                    setShowCheckIn(true);
                  }}
                  onCheckOut={openCheckOutQr}
                  lang={lang}
                  t={t}
                />
              )}

              {tab === 'profile' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {/* Employee Info (with one-time profile photo setup) */}
                  <div className="w-card" style={{ display: 'flex', alignItems: 'center', gap: 16, padding: 20 }}>
                    {staffPhoto ? (
                      <div className="wp-profile-avatar-wrap" title="Profile photo saved">
                        <div
                          style={{
                            width: 64,
                            height: 64,
                            borderRadius: 999,
                            overflow: 'hidden',
                            border: '2px solid var(--w-tab-accent)',
                            flexShrink: 0,
                            background: 'var(--w-tab-soft)',
                          }}
                        >
                          <img
                            src={staffPhoto}
                            alt={profile.full_name}
                            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                          />
                        </div>
                        {isPassportVerified && (
                          <VerifiedBadge size={21} className="wp-avatar-verified" />
                        )}
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => staffPhotoInputRef.current?.click()}
                          disabled={staffPhotoBusy}
                          aria-label="Set profile photo once"
                          title="Tap to set profile photo (one-time)"
                          style={{
                            position: 'relative',
                            width: 64,
                            height: 64,
                            borderRadius: 999,
                            border: '2px dashed var(--w-tab-accent)',
                            background: 'var(--w-tab-soft)',
                            color: 'var(--w-tab-accent)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 26,
                            fontWeight: 900,
                            flexShrink: 0,
                            cursor: 'pointer',
                            padding: 0,
                          }}
                        >
                          <span>{profile.full_name?.[0] || 'E'}</span>
                          <span
                            aria-hidden="true"
                            style={{
                              position: 'absolute',
                              right: -2,
                              bottom: -2,
                              width: 24,
                              height: 24,
                              borderRadius: 999,
                              background: 'var(--w-ink)',
                              color: '#ffffff',
                              border: '2px solid #ffffff',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Camera size={12} strokeWidth={2.5} />
                          </span>
                        </button>
                        <input
                          ref={staffPhotoInputRef}
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file || staffPhoto) return;
                            if (!file.type.startsWith('image/')) {
                              setStaffPhotoErr('Choose an image file.');
                              return;
                            }
                            if (file.size > 5 * 1024 * 1024) {
                              setStaffPhotoErr('Photo must be under 5MB.');
                              return;
                            }
                            setStaffPhotoErr('');
                            setStaffPhotoBusy(true);
                            const reader = new FileReader();
                            reader.onload = () => {
                              const rawUrl = String(reader.result || '');
                              if (!rawUrl) {
                                setStaffPhotoBusy(false);
                                return;
                              }
                              const finishSave = async (finalDataUrl) => {
                                setStaffPhoto(finalDataUrl);
                                try {
                                  localStorage.setItem(`sop_fast_staff_photo_${profile.id}`, finalDataUrl);
                                } catch {
                                  // ignore quota errors
                                }
                                try {
                                  await supabase
                                    .from('profiles')
                                    .update({ avatar_url: finalDataUrl })
                                    .eq('id', profile.id);
                                } catch {
                                  // keep local copy if avatar_url column isn't added yet
                                }
                                setStaffPhotoBusy(false);
                              };
                              // Resize to compact square avatar (max 320px JPEG) for fast DB storage
                              const img = new Image();
                              img.onload = () => {
                                try {
                                  const maxDim = 320;
                                  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
                                  const w = Math.max(1, Math.round(img.width * scale));
                                  const h = Math.max(1, Math.round(img.height * scale));
                                  const canvas = document.createElement('canvas');
                                  canvas.width = w;
                                  canvas.height = h;
                                  const ctx = canvas.getContext('2d');
                                  if (ctx) {
                                    ctx.drawImage(img, 0, 0, w, h);
                                    finishSave(canvas.toDataURL('image/jpeg', 0.82));
                                    return;
                                  }
                                } catch {
                                  // fall through to rawUrl
                                }
                                finishSave(rawUrl);
                              };
                              img.onerror = () => finishSave(rawUrl);
                              img.src = rawUrl;
                            };
                            reader.onerror = () => {
                              setStaffPhotoErr('Could not read photo.');
                              setStaffPhotoBusy(false);
                            };
                            reader.readAsDataURL(file);
                          }}
                        />
                      </>
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="wp-profile-name-row">
                        <span style={{ fontSize: 21, fontWeight: 900, color: 'var(--w-ink)' }}>
                          {profile.full_name}
                        </span>
                        {isPassportVerified && <VerifiedBadge size={19} />}
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--w-muted)', marginTop: 2 }}>
                        {(() => {
                          const dHit = translateDept(staffPositionLabel, lang);
                          return dHit !== staffPositionLabel ? dHit : tr(staffPositionLabel);
                        })()}{' '}
                        · {restaurant?.name || 'One Bite'}
                      </div>
                      <div
                        className="w-num"
                        style={{ fontSize: 14, fontWeight: 700, color: 'var(--w-muted)', marginTop: 2 }}
                      >
                        {profile.phone}
                      </div>
                      {!staffPhoto && (
                        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--w-tab-accent)', marginTop: 4 }}>
                          {staffPhotoBusy ? 'Saving photo…' : 'Tap circle to set photo (one-time)'}
                        </div>
                      )}
                      {staffPhotoErr && (
                        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--w-red)', marginTop: 3 }}>
                          {staffPhotoErr}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Strictly Two Boxes: Work rating & Attendance */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14 }}>
                    <div className="w-card" style={{ padding: 20 }}>
                      <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--w-muted)' }}>
                        {t('workRating')}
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
                        {metrics.completionPct}% {t('tasksDone')}
                      </div>
                    </div>

                    <div className="w-card" style={{ padding: 20 }}>
                      <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--w-muted)' }}>
                        {t('attendance')}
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
                        {metrics.presentDays} {metrics.presentDays === 1 ? t('day') : t('days')}
                      </div>
                      <div
                        className="w-num"
                        style={{ fontSize: 14, fontWeight: 700, color: 'var(--w-muted)', marginTop: 4 }}
                      >
                        {t('present')}{metrics.leaveDays > 0 ? ` · ${metrics.leaveDays} ${t('leave')}` : ''}
                      </div>
                      {lunchSchedule && (
                        <div
                          className="w-num"
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: 'var(--w-muted)',
                            marginTop: 6,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <Clock size={12} />
                          <span>{t('lunch')} {formatLunchWindowLabel(lunchSchedule)}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Phase 1: Verified Work Passport Summary Card */}
                  <section className="w-card wp-profile-panel" aria-label={t('workPassportTitle')}>
                    <div className="wp-profile-head">
                      <div className="wp-profile-icon" aria-hidden="true">
                        <ShieldCheck size={20} strokeWidth={2.4} />
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="wp-profile-title-row">
                          <span className="wp-profile-title">{t('workPassportTitle')}</span>
                          {isPassportVerified && <VerifiedBadge size={15} />}
                        </div>
                        <div className="wp-profile-sub">
                          {ratingTrend30d.avgScore !== null
                            ? `${ratingTrend30d.avgScore}/100 · ★ ${ratingTrend30d.starRating.toFixed(1)} · ${staffPositionLabel}`
                            : t('workPassportSub')}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="w-btn w-btn-primary w-btn-sm wp-open-btn"
                      onClick={() => setShowWorkPassport(true)}
                    >
                      <ShieldCheck size={16} />
                      <span>{t('viewWorkCard')}</span>
                    </button>
                  </section>

                  {/* Push Alerts & Reminders Settings */}
                  <button
                    type="button"
                    className="w-card w-week-card"
                    style={{
                      padding: '16px 20px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      textAlign: 'left',
                    }}
                    onClick={() => setShowAlerts(true)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                      <div
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 12,
                          background: 'var(--w-tab-soft)',
                          color: 'var(--w-tab-accent)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <Bell size={20} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 15.5, fontWeight: 800, color: 'var(--w-ink)' }}>
                          {t('alertsTitle')}
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--w-muted)' }}>
                          {t('alertsSub')}
                        </div>
                      </div>
                    </div>
                    <ChevronRight size={18} color="var(--w-muted)" />
                  </button>

                  {/* Ask Leave Button + Recent Requests */}
                  <button
                    type="button"
                    className="w-card w-week-card"
                    style={{
                      padding: '16px 20px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      textAlign: 'left',
                    }}
                    onClick={() => {
                      setLeaveStartDate(todayKey());
                      setLeaveEndDate(todayKey());
                      setLeaveReason('');
                      setLeaveHandoverIds([]);
                      setLeaveErr('');
                      setShowLeaveModal(true);
                      loadTodayAttendance();
                      loadLeaves();
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                      <div
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 12,
                          background: 'var(--w-tab-soft)',
                          color: 'var(--w-tab-accent)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <CalendarPlus size={20} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 15.5, fontWeight: 800, color: 'var(--w-ink)' }}>
                          {t('askLeave')}
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--w-muted)' }}>
                          {t('askLeaveSub')}
                        </div>
                      </div>
                    </div>
                    <ChevronRight size={18} color="var(--w-muted)" />
                  </button>

                  {leaves.length > 0 && (
                    <div className="w-card" style={{ padding: '14px 16px' }}>
                      <div style={{ fontSize: 13.5, fontWeight: 900, color: 'var(--w-ink)', marginBottom: 10 }}>
                        {t('myLeaveRequests')}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {leaves.slice(0, 5).map((lv) => (
                          <div key={lv.id} className="w-leave-status-row">
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div className="w-num" style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--w-ink)' }}>
                                {formatDateRangeShort(lv.start_date, lv.end_date)}
                              </div>
                              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--w-muted)' }}>
                                {tr(lv.reason)}
                              </div>
                              {lv.status === 'rejected' && lv.manager_reason && (
                                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--w-red)', marginTop: 2 }}>
                                  {t('rejected')}: {tr(lv.manager_reason)}
                                </div>
                              )}
                            </div>
                            <span
                              className={`m-status-tag ${
                                lv.status === 'approved' ? 'is-duty' : lv.status === 'pending' ? 'is-lunch' : 'is-absent'
                              }`}
                            >
                              {lv.status === 'approved' ? t('approved') : lv.status === 'pending' ? t('pending') : t('rejected')}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </main>
        </div>

        {/* Floating Transparent Bottom Navigation with Generous Spacing */}
        <nav className="w-bottom-nav is-manager" aria-label="Bottom navigation">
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
                {item.badge > 0 && <span className="m-nav-badge w-num">{item.badge}</span>}
                <span className="w-nav-indicator" aria-hidden="true" />
              </button>
            );
          })}
        </nav>
      </div>

      {activeSop && (
        <WorkerSopRunner
          key={`${activeSop.id}:${dayKeyFor(activeSop.type)}`}
          sop={activeSop}
          completion={completions.find(
            (c) => c.sop_id === activeSop.id && c.day_key === dayKeyFor(activeSop.type)
          )}
          onBack={closeTask}
          onOptimisticChange={handleOptimisticCompletion}
          origin={sopOrigin}
          closing={sopClosing}
          lang={lang}
          t={t}
        />
      )}

      <WorkerCheckInModal
        open={showCheckIn || showCheckOutQr || showLunchReturnQr}
        onClose={handleCloseCheckIn}
        outlets={outlets}
        restaurantId={profile.restaurant_id}
        workerId={profile.id}
        mode={showLunchReturnQr ? 'lunch_return' : showCheckOutQr ? 'checkout' : 'checkin'}
        existingLog={todayCheckIn}
        alreadyCheckedIn={isActiveCheckedIn}
        onCheckedIn={loadTodayAttendance}
        onCheckedOut={(updated) => {
          if (updated) setTodayCheckIn(updated);
          loadTodayAttendance();
        }}
        onLunchReturned={(updated) => {
          if (updated) setTodayCheckIn(updated);
          setLunchVersion((v) => v + 1);
          loadTodayAttendance();
        }}
        origin={checkInOrigin}
      />

      <PushNotificationsModal
        open={showAlerts}
        onClose={() => setShowAlerts(false)}
        userId={profile.id}
        restaurantId={profile.restaurant_id}
        role="worker"
      />

      {/* Staff Handover Modal */}
      {handoverSop && (
        <div
          className="w-modal-backdrop"
          onClick={() => setHandoverSop(null)}
          role="dialog"
          aria-modal="true"
          aria-label={t('handOverTask')}
        >
          <form
            className="w-modal-sheet"
            style={{ maxWidth: 440 }}
            onSubmit={handleSubmitHandover}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-modal-head">
              <div>
                <h2 className="w-modal-title">{t('handOverTask')}</h2>
                <div className="w-modal-sub">{tr(handoverSop.title)}</div>
              </div>
              <button type="button" className="w-icon-btn" onClick={() => setHandoverSop(null)} aria-label={t('cancel')}>
                <X size={22} />
              </button>
            </div>

            {(() => {
              const hoStart = handoverStartDate || todayKey();
              const hoEnd = handoverEndDate || hoStart;
              const eligibleTeammates = teammates.filter((tm) =>
                isTeammateEligibleForRange(tm.id, hoStart, hoEnd)
              );
              const excludedAny = teammates.filter((tm) => tm.id !== profile.id).length > eligibleTeammates.length;
              return (
                <>
                  <div className="w-label" style={{ marginBottom: 8 }}>{t('selectTeammate')}</div>
                  {eligibleTeammates.length === 0 ? (
                    <div
                      style={{
                        padding: '11px 13px',
                        borderRadius: 12,
                        background: '#fef2f2',
                        border: '1px solid #fecaca',
                        color: '#991b1b',
                        fontSize: 13,
                        fontWeight: 700,
                      }}
                    >
                      No present teammates available for these dates. Tasks can only be handed over to staff who are checked in and not on leave.
                    </div>
                  ) : (
                    <>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {eligibleTeammates.map((tm) => {
                          const active = handoverTargetId === tm.id;
                          return (
                            <button
                              key={tm.id}
                              type="button"
                              className={`m-chip-btn ${active ? 'active' : ''}`}
                              onClick={() => setHandoverTargetId(tm.id)}
                            >
                              {active ? '✓ ' : ''}
                              {tm.full_name}
                            </button>
                          );
                        })}
                      </div>
                      {excludedAny && (
                        <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--w-muted)', marginTop: 6 }}>
                          Absent and on-leave staff are hidden.
                        </div>
                      )}
                    </>
                  )}

                  <div style={{ height: 12 }} />
                  <div className="m-grid-2">
                    <div>
                      <label className="w-label" htmlFor="ho-start">{t('from')}</label>
                      <input
                        id="ho-start"
                        type="date"
                        className="w-input w-num"
                        value={handoverStartDate}
                        onChange={(e) => {
                          const nextStart = e.target.value;
                          setHandoverStartDate(nextStart);
                          const nextEnd = handoverEndDate < nextStart ? nextStart : handoverEndDate;
                          if (handoverEndDate < nextStart) setHandoverEndDate(nextStart);
                          if (handoverTargetId && !isTeammateEligibleForRange(handoverTargetId, nextStart, nextEnd)) {
                            setHandoverTargetId('');
                          }
                        }}
                      />
                    </div>
                    <div>
                      <label className="w-label" htmlFor="ho-end">{t('until')}</label>
                      <input
                        id="ho-end"
                        type="date"
                        className="w-input w-num"
                        value={handoverEndDate}
                        min={handoverStartDate}
                        onChange={(e) => {
                          const nextEnd = e.target.value;
                          setHandoverEndDate(nextEnd);
                          if (handoverTargetId && !isTeammateEligibleForRange(handoverTargetId, handoverStartDate, nextEnd)) {
                            setHandoverTargetId('');
                          }
                        }}
                      />
                    </div>
                  </div>

                  <div style={{ height: 12 }} />
                  <label className="w-label" htmlFor="ho-reason">{t('noteOptional')}</label>
                  <input
                    id="ho-reason"
                    className="w-input"
                    value={handoverReason}
                    onChange={(e) => setHandoverReason(e.target.value)}
                    placeholder={t('egOnLeave')}
                  />

                  {handoverErr && (
                    <div style={{ color: 'var(--w-red)', fontSize: 13, fontWeight: 700, marginTop: 10 }}>
                      {handoverErr}
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 8, marginTop: 18, justifyContent: 'flex-end' }}>
                    <button type="button" className="w-btn w-btn-subtle w-btn-sm" onClick={() => setHandoverSop(null)}>
                      {t('cancel')}
                    </button>
                    <button
                      type="submit"
                      className="w-btn w-btn-primary w-btn-sm"
                      disabled={handoverBusy || eligibleTeammates.length === 0}
                    >
                      <ArrowRightLeft size={15} />
                      <span>{handoverBusy ? t('saving') : t('confirmHandover')}</span>
                    </button>
                  </div>
                </>
              );
            })()}
          </form>
        </div>
      )}

      {/* Full-screen Kitchen Recipe Cook Mode */}
      {activeRecipeGuide && (
        <RecipeGuideViewer
          sop={activeRecipeGuide}
          lang={lang}
          onClose={() => setActiveRecipeGuide(null)}
        />
      )}

      {/* Ask Leave Modal */}
      {showLeaveModal && (
        <div
          className="w-modal-backdrop"
          onClick={() => setShowLeaveModal(false)}
          role="dialog"
          aria-modal="true"
          aria-label={t('askLeave')}
        >
          <form
            className="w-modal-sheet"
            style={{ maxWidth: 460 }}
            onSubmit={handleSubmitLeave}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-modal-head">
              <div>
                <h2 className="w-modal-title">{t('askLeave')}</h2>
                <div className="w-modal-sub">{t('leaveModalSub')}</div>
              </div>
              <button type="button" className="w-icon-btn" onClick={() => setShowLeaveModal(false)} aria-label={t('cancel')}>
                <X size={22} />
              </button>
            </div>

            <div className="m-grid-2">
              <div>
                <label className="w-label" htmlFor="lv-start">{t('fromDate')}</label>
                <input
                  id="lv-start"
                  type="date"
                  className="w-input w-num"
                  value={leaveStartDate}
                  onChange={(e) => {
                    setLeaveStartDate(e.target.value);
                    if (leaveEndDate < e.target.value) setLeaveEndDate(e.target.value);
                  }}
                />
              </div>
              <div>
                <label className="w-label" htmlFor="lv-end">{t('toDate')}</label>
                <input
                  id="lv-end"
                  type="date"
                  className="w-input w-num"
                  value={leaveEndDate}
                  min={leaveStartDate}
                  onChange={(e) => setLeaveEndDate(e.target.value)}
                />
              </div>
            </div>

            <div style={{ height: 12 }} />
            <label className="w-label" htmlFor="lv-reason">{t('reason')}</label>
            <textarea
              id="lv-reason"
              className="w-textarea"
              rows={2}
              value={leaveReason}
              onChange={(e) => setLeaveReason(e.target.value)}
              placeholder={t('leaveReasonPlaceholder')}
            />

            {(() => {
              const eligibleLeaveCover = teammates.filter((tm) =>
                isTeammateEligibleForRange(tm.id, leaveStartDate, leaveEndDate || leaveStartDate)
              );
              if (teammates.filter((tm) => tm.id !== profile.id).length === 0) return null;
              return (
                <>
                  <div style={{ height: 12 }} />
                  <div className="w-label" style={{ marginBottom: 4 }}>
                    {t('handOverIfApproved')}
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--w-muted)', marginBottom: 7 }}>
                    {t('handOverIfApprovedNote')}
                  </div>
                  {eligibleLeaveCover.length === 0 ? (
                    <div
                      style={{
                        fontSize: 12.5,
                        fontWeight: 700,
                        color: '#991b1b',
                        background: '#fef2f2',
                        border: '1px solid #fecaca',
                        padding: '8px 11px',
                        borderRadius: 11,
                      }}
                    >
                      No eligible present teammates available for these dates.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {eligibleLeaveCover.map((tm) => {
                        const active = leaveHandoverIds.includes(tm.id);
                        return (
                          <button
                            key={tm.id}
                            type="button"
                            className={`m-chip-btn ${active ? 'active' : ''}`}
                            style={{ fontSize: 12.5, padding: '5px 11px' }}
                            onClick={() =>
                              setLeaveHandoverIds((prev) =>
                                prev.includes(tm.id) ? prev.filter((id) => id !== tm.id) : [...prev, tm.id]
                              )
                            }
                          >
                            {active ? '✓ ' : ''}
                            {tm.full_name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}

            {leaveErr && (
              <div style={{ color: 'var(--w-red)', fontSize: 13, fontWeight: 700, marginTop: 10 }}>
                {leaveErr}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 18, justifyContent: 'flex-end' }}>
              <button type="button" className="w-btn w-btn-subtle w-btn-sm" onClick={() => setShowLeaveModal(false)}>
                {t('cancel')}
              </button>
              <button type="submit" className="w-btn w-btn-primary w-btn-sm" disabled={leaveBusy}>
                <span>{leaveBusy ? t('sending') : t('sendRequest')}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Shareable Verified Work Passport Full-Screen View */}
      {showWorkPassport && (
        <div
          className="wp2-modal-fullscreen"
          role="dialog"
          aria-modal="true"
          aria-label={t('workPassportTitle')}
        >
          <WorkPassportCard
            snapshot={workPassportSnapshot}
            shareUrl={workPassportUrl}
            avatarUrl={staffPhoto}
            locale={getLocaleForLang(lang)}
            onBack={() => setShowWorkPassport(false)}
            footerSlot={
              <label className="wp2-privacy-check">
                <input
                  type="checkbox"
                  checked={includeWorkplace}
                  onChange={(e) => setIncludeWorkplace(e.target.checked)}
                />
                <span>{t('showWorkplaceLabel')}</span>
              </label>
            }
          />
        </div>
      )}
    </div>
  );
}
