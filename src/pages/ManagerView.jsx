import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import {
  LogOut,
  BarChart3,
  ClipboardList,
  Users,
  Inbox,
  ChevronDown,
  ChevronRight,
  Building2,
  ArrowLeft,
  ClipboardCheck,
  CalendarPlus,
  X,
  LayoutGrid,
  Smile,
  Award,
  ThumbsUp,
  MessageSquare,
} from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { supabase } from '../lib/supabase.js';
import { dayKeyFor } from '../lib/api.js';
import { listRestaurantQueries, QUERIES_CHANGED_EVENT } from '../lib/queries.js';
import { listRestaurantNotices, NOTICES_CHANGED_EVENT } from '../lib/notices.js';
import { listHolidays, HOLIDAYS_CHANGED_EVENT } from '../lib/holidays.js';
import { isTaskOverdue, reportOverdueIfNeeded } from '../lib/dueTime.js';
import {
  listOutlets,
  getActiveOutletId,
  setActiveOutletId as saveActiveOutletId,
  matchesOutletFilter,
  OUTLETS_CHANGED_EVENT,
} from '../lib/outlets.js';
import { REVIEW_CHANGED_EVENT, syncUnsyncedLocalReviews } from '../lib/reviews.js';
import { Check } from 'lucide-react';
import { listAttendanceLogs, ATTENDANCE_CHANGED_EVENT } from '../lib/attendance.js';
import { getWorkerShift, evaluateShiftAttendance } from '../lib/shifts.js';
import { listTaskHandovers, HANDOVERS_CHANGED_EVENT } from '../lib/handovers.js';
import { listLeaveRequests, LEAVES_CHANGED_EVENT } from '../lib/leaves.js';
import { emitInAppAlert } from '../lib/pushNotifications.js';
import { applyThemeColor, TAB_THEME_COLORS } from '../lib/themeColor.js';
import TodayProgress from '../components/TodayProgress.jsx';
import SopsManager from '../components/SopsManager.jsx';
import WorkersManager from '../components/WorkersManager.jsx';
import { getManagerOutletIds, isManagerSop } from '../lib/managers.js';
import { createLeaveRequest } from '../lib/leaves.js';
import { getCompletionReview } from '../lib/reviews.js';
import { todayKey } from '../lib/api.js';
import WorkerSopRunner from '../components/WorkerSopRunner.jsx';
import ManagerUpdatesTab from '../components/ManagerUpdatesTab.jsx';
import OutletsModal from '../components/OutletsModal.jsx';
import AttendanceQrModal from '../components/AttendanceQrModal.jsx';
import ReportsPage from '../components/ReportsPage.jsx';
import StaffLogsPage from '../components/StaffLogsPage.jsx';

const TAB_ORDER = ['today', 'tasks', 'team', 'sops'];

export default function ManagerView({ ownerOutletOverride = null, onBackToOwner = null } = {}) {
  const { profile, signOut } = useAuth();
  const [tab, setTab] = useState('today');
  const [slideDir, setSlideDir] = useState('');
  const [restaurant, setRestaurant] = useState(null);
  const [workers, setWorkers] = useState([]);
  const [sops, setSops] = useState([]);
  const [completions, setCompletions] = useState([]);
  const [queries, setQueries] = useState([]);
  const [notices, setNotices] = useState([]);
  const [noticeAcks, setNoticeAcks] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [handovers, setHandovers] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [leavesSyncNotice, setLeavesSyncNotice] = useState('');
  const [outlets, setOutlets] = useState([]);
  const [attendanceLogs, setAttendanceLogs] = useState([]);
  const [activeOutletId, setActiveOutletId] = useState(
    () => ownerOutletOverride || getActiveOutletId(profile.restaurant_id)
  );
  const [showOutlets, setShowOutlets] = useState(false);
  const [showOutletMenu, setShowOutletMenu] = useState(false);
  const [outletsOrigin, setOutletsOrigin] = useState(null);
  const [showQr, setShowQr] = useState(false);
  const [qrOrigin, setQrOrigin] = useState(null);
  const [showReports, setShowReports] = useState(false);
  const [showTeamLogs, setShowTeamLogs] = useState(false);
  const [showInbox, setShowInbox] = useState(false);
  const [pendingReviewTarget, setPendingReviewTarget] = useState(null);
  const [activeManagerSop, setActiveManagerSop] = useState(null);
  const [showMgrLeaveModal, setShowMgrLeaveModal] = useState(false);
  const [mgrLeaveStart, setMgrLeaveStart] = useState(() => todayKey());
  const [mgrLeaveEnd, setMgrLeaveEnd] = useState(() => todayKey());
  const [mgrLeaveReason, setMgrLeaveReason] = useState('');
  const [mgrLeaveBusy, setMgrLeaveBusy] = useState(false);
  const [mgrLeaveErr, setMgrLeaveErr] = useState('');
  const completionsSeededRef = useRef(false);
  const seenCompletedKeysRef = useRef(new Set());
  const queriesSeededRef = useRef(false);
  const seenQueryIdsRef = useRef(new Set());
  const attendanceSeededRef = useRef(false);
  const seenAttendanceKeysRef = useRef(new Set());
  const workersRef = useRef([]);
  const sopsRef = useRef([]);
  const outletsRef = useRef([]);
  const touchStartRef = useRef(null);
  const outletMenuRef = useRef(null);

  const parseDeepLink = useCallback((rawUrl) => {
    try {
      const parsed = new URL(rawUrl, window.location.origin);
      const nextTab = parsed.searchParams.get('tab');
      const reviewCompletion = parsed.searchParams.get('reviewCompletion');
      const sopId = parsed.searchParams.get('sop');
      const workerId = parsed.searchParams.get('worker');
      if (nextTab === 'inbox') {
        setShowReports(false);
        setShowTeamLogs(false);
        setTab('today');
        setShowInbox(true);
        return;
      }
      if (nextTab && TAB_ORDER.includes(nextTab)) {
        setShowReports(false);
        setShowTeamLogs(false);
        setShowInbox(false);
        setTab(nextTab);
      }
      if (reviewCompletion || (sopId && workerId)) {
        setShowReports(false);
        setShowTeamLogs(false);
        setShowInbox(false);
        setTab('tasks');
        setPendingReviewTarget({
          completionId: reviewCompletion || null,
          sopId: sopId || null,
          workerId: workerId || null,
        });
      }
    } catch {
      // ignore malformed URL
    }
  }, []);

  useEffect(() => {
    parseDeepLink(window.location.href);
    const onCustomNav = (event) => {
      if (event?.detail?.url) parseDeepLink(event.detail.url);
    };
    window.addEventListener('sop-fast-navigate', onCustomNav);

    if (!('serviceWorker' in navigator)) {
      return () => window.removeEventListener('sop-fast-navigate', onCustomNav);
    }
    const onMessage = (event) => {
      if (event?.data?.type === 'SOP_FAST_NAVIGATE' && event.data?.url) {
        parseDeepLink(event.data.url);
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('sop-fast-navigate', onCustomNav);
      navigator.serviceWorker.removeEventListener('message', onMessage);
    };
  }, [parseDeepLink]);

  // Sync browser/PWA header & footer color with the active tab
  useEffect(() => {
    applyThemeColor('#ffffff');
  }, [tab]);

  const switchTab = useCallback(
    (nextTab) => {
      if (nextTab === 'inbox') {
        setShowReports(false);
        setShowTeamLogs(false);
        setTab('today');
        setShowInbox(true);
        return;
      }
      setShowInbox(false);
      if (nextTab === tab) {
        if (nextTab === 'today' && showReports) setShowReports(false);
        if (nextTab === 'team' && showTeamLogs) setShowTeamLogs(false);
        return;
      }
      setShowReports(false);
      setShowTeamLogs(false);
      const prevIdx = TAB_ORDER.indexOf(tab);
      const nextIdx = TAB_ORDER.indexOf(nextTab);
      if (prevIdx !== -1 && nextIdx !== -1) {
        setSlideDir(nextIdx > prevIdx ? 'slide-left' : 'slide-right');
      } else {
        setSlideDir('');
      }
      setTab(nextTab);
    },
    [tab, showReports, showTeamLogs]
  );

  const handleTouchStart = (e) => {
    if ((showReports && tab === 'today') || (showTeamLogs && tab === 'team')) {
      touchStartRef.current = null;
      return;
    }
    const tag = e.target?.tagName?.toLowerCase();
    if (
      tag === 'textarea' ||
      tag === 'input' ||
      tag === 'select' ||
      e.target?.closest?.('.m-filter-scroll, .rpt-shell, .rpt-table-wrap, .logs-shell')
    ) {
      touchStartRef.current = null;
      return;
    }
    const touch = e.touches?.[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e) => {
    if ((showReports && tab === 'today') || (showTeamLogs && tab === 'team')) {
      touchStartRef.current = null;
      return;
    }
    if (!touchStartRef.current) return;
    const touch = e.changedTouches?.[0];
    if (!touch) {
      touchStartRef.current = null;
      return;
    }
    const dx = touch.clientX - touchStartRef.current.x;
    const dy = touch.clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    if (Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(dy) * 1.35) return;

    const currentIdx = TAB_ORDER.indexOf(tab);
    if (dx < 0 && currentIdx < TAB_ORDER.length - 1) {
      switchTab(TAB_ORDER[currentIdx + 1]);
    } else if (dx > 0 && currentIdx > 0) {
      switchTab(TAB_ORDER[currentIdx - 1]);
    }
  };

  // Load restaurant
  useEffect(() => {
    supabase
      .from('restaurants')
      .select('*')
      .eq('id', profile.restaurant_id)
      .single()
      .then(({ data }) => setRestaurant(data));
  }, [profile.restaurant_id]);

  // Load workers
  const loadWorkers = useCallback(async () => {
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('restaurant_id', profile.restaurant_id)
      .eq('role', 'worker')
      .order('created_at', { ascending: false });
    setWorkers(data || []);
  }, [profile.restaurant_id]);

  // Load SOPs with assignments
  const loadSops = useCallback(async () => {
    const { data } = await supabase
      .from('sops')
      .select('*, sop_assignments(worker_id)')
      .eq('restaurant_id', profile.restaurant_id)
      .eq('archived', false)
      .order('created_at', { ascending: false });
    const flat = (data || []).map((s) => ({
      ...s,
      assigned_to: (s.sop_assignments || []).map((a) => a.worker_id),
    }));
    setSops(flat);
  }, [profile.restaurant_id]);

  useEffect(() => {
    workersRef.current = workers;
  }, [workers]);

  useEffect(() => {
    sopsRef.current = sops;
  }, [sops]);

  useEffect(() => {
    outletsRef.current = outlets;
  }, [outlets]);

  useEffect(() => {
    if (!showOutletMenu) return undefined;
    const onPointerDown = (e) => {
      if (outletMenuRef.current && !outletMenuRef.current.contains(e.target)) {
        setShowOutletMenu(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setShowOutletMenu(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [showOutletMenu]);

  // Load completions
  const loadCompletions = useCallback(async () => {
    const { data, error } = await supabase
      .from('completions')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(500);
    if (error) {
      console.error('Failed to load completions:', error);
      return;
    }
    const list = data || [];
    setCompletions(list);

    // Trigger an in-app alert banner + chime when a task is newly submitted while open
    if (!completionsSeededRef.current) {
      const initial = new Set();
      list.forEach((c) => {
        if (c.completed_at) initial.add(`${c.id}:${c.completed_at}`);
      });
      seenCompletedKeysRef.current = initial;
      completionsSeededRef.current = true;
    } else {
      let newest = null;
      list.forEach((c) => {
        if (!c.completed_at) return;
        const key = `${c.id}:${c.completed_at}`;
        if (!seenCompletedKeysRef.current.has(key)) {
          seenCompletedKeysRef.current.add(key);
          if (!newest || new Date(c.completed_at) > new Date(newest.completed_at)) {
            newest = c;
          }
        }
      });
      if (newest) {
        const w = workersRef.current.find((x) => x.id === newest.worker_id);
        const s = sopsRef.current.find((x) => x.id === newest.sop_id);
        const isAutoApproved =
          newest.review_status === 'approved' ||
          newest.step_completions?._review?.review_status === 'approved';
        emitInAppAlert({
          kind: 'task_completed',
          dedupeKey: `task-review-${newest.id}`,
          title: isAutoApproved ? 'Task completed' : 'Ready for review',
          body: `${w?.full_name || 'A team member'} completed ${s?.title || 'a task'}.${isAutoApproved ? '' : ' Tap to review.'}`,
          url: `/?tab=today&reviewCompletion=${encodeURIComponent(newest.id)}&sop=${encodeURIComponent(newest.sop_id)}&worker=${encodeURIComponent(newest.worker_id)}`,
        });
      }
    }

    // Backfill any approvals saved only in manager localStorage before RLS/columns were set
    if (list.length > 0) {
      syncUnsyncedLocalReviews(list, profile.id).then((didSync) => {
        if (didSync) {
          supabase
            .from('completions')
            .select('*')
            .order('updated_at', { ascending: false })
            .limit(500)
            .then(({ data: refreshed, error: refreshErr }) => {
              if (!refreshErr && refreshed) setCompletions(refreshed);
            });
        }
      });
    }
  }, [profile.id]);

  // Load queries (and alert live on new staff queries or delayed-task alerts)
  const loadQueries = useCallback(async () => {
    const { data, error } = await listRestaurantQueries(profile.restaurant_id);
    if (error) {
      console.error('Failed to load queries:', error);
      return;
    }
    const list = data || [];
    setQueries(list);

    if (!queriesSeededRef.current) {
      seenQueryIdsRef.current = new Set(list.map((q) => q.id));
      queriesSeededRef.current = true;
    } else {
      let newestOpen = null;
      list.forEach((q) => {
        if (!seenQueryIdsRef.current.has(q.id)) {
          seenQueryIdsRef.current.add(q.id);
          if (q.status === 'open') {
            if (!newestOpen || new Date(q.created_at) > new Date(newestOpen.created_at)) {
              newestOpen = q;
            }
          }
        }
      });
      if (newestOpen) {
        const w = workersRef.current.find((x) => x.id === newestOpen.worker_id);
        const msgText = String(newestOpen.message || '');
        const isOverdue = msgText.startsWith('Overdue task:');
        const isLunchLate = msgText.startsWith('Lunch break overdue:');
        const title = isLunchLate
          ? `Lunch late: ${w?.full_name || 'Staff'}`
          : isOverdue
          ? `Delayed work: ${w?.full_name || 'Staff'}`
          : `New query from ${w?.full_name || 'Staff'}`;
        emitInAppAlert({
          kind: isOverdue || isLunchLate ? 'manager_overdue' : 'query_created',
          dedupeKey: `query-${newestOpen.id}`,
          title,
          body: msgText.replace(/^Overdue task:\s*/i, '').slice(0, 180),
          url: '/?tab=inbox',
        });
      }
    }
  }, [profile.restaurant_id]);

  // Load notices & acknowledgements
  const loadNotices = useCallback(async () => {
    const { notices: nList, acks: aList } = await listRestaurantNotices(profile.restaurant_id);
    setNotices(nList || []);
    setNoticeAcks(aList || []);
  }, [profile.restaurant_id]);

  // Load holidays
  const loadHolidays = useCallback(async () => {
    const { data } = await listHolidays(profile.restaurant_id);
    setHolidays(data || []);
  }, [profile.restaurant_id]);

  // Load task handovers
  const loadHandovers = useCallback(async () => {
    const { data } = await listTaskHandovers({ restaurantId: profile.restaurant_id });
    setHandovers(data || []);
  }, [profile.restaurant_id]);

  // Load leave requests
  const loadLeaves = useCallback(async () => {
    const { data, error, localOnly } = await listLeaveRequests({ restaurantId: profile.restaurant_id });
    setLeaves(data || []);
    if (localOnly) {
      setLeavesSyncNotice('Leave sync table missing in Supabase — run the leave_requests SQL migration so staff requests appear here across devices.');
    } else if (error) {
      setLeavesSyncNotice(`Could not sync leave requests: ${error.message || 'database error'}`);
    } else {
      setLeavesSyncNotice('');
    }
  }, [profile.restaurant_id]);

  // Load outlets
  const loadOutlets = useCallback(async () => {
    const { data } = await listOutlets(profile.restaurant_id, restaurant?.name || 'Main Outlet');
    setOutlets(data || []);
  }, [profile.restaurant_id, restaurant?.name]);

  // Load attendance logs (and ring/alert live on staff check-in & check-out)
  const loadAttendanceLogs = useCallback(async () => {
    const { data, error } = await listAttendanceLogs({ restaurantId: profile.restaurant_id });
    if (error) {
      console.error('Failed to load attendance logs:', error);
      return;
    }
    const list = data || [];
    setAttendanceLogs(list);

    if (!attendanceSeededRef.current) {
      const initial = new Set();
      list.forEach((log) => {
        if (log.checked_in_at) initial.add(`${log.id}:in`);
        if (log.checked_out_at) initial.add(`${log.id}:out`);
      });
      seenAttendanceKeysRef.current = initial;
      attendanceSeededRef.current = true;
    } else {
      let latestEvt = null;
      list.forEach((log) => {
        const inKey = `${log.id}:in`;
        const outKey = `${log.id}:out`;
        if (log.checked_in_at && !seenAttendanceKeysRef.current.has(inKey)) {
          seenAttendanceKeysRef.current.add(inKey);
          const ts = new Date(log.checked_in_at).getTime();
          if (!latestEvt || ts > latestEvt.ts) {
            latestEvt = { log, type: 'checkin', ts, iso: log.checked_in_at };
          }
        }
        if (log.checked_out_at && !seenAttendanceKeysRef.current.has(outKey)) {
          seenAttendanceKeysRef.current.add(outKey);
          const ts = new Date(log.checked_out_at).getTime();
          if (!latestEvt || ts > latestEvt.ts) {
            latestEvt = { log, type: 'checkout', ts, iso: log.checked_out_at };
          }
        }
      });
      if (latestEvt) {
        const w = workersRef.current.find((x) => x.id === latestEvt.log.worker_id);
        const outletObj = latestEvt.log.outlet_id
          ? outletsRef.current.find((o) => o.id === latestEvt.log.outlet_id)
          : null;
        const isOut = latestEvt.type === 'checkout';
        const kind = isOut ? 'attendance_checkout' : 'attendance_checkin';
        const dayKey =
          latestEvt.log.day_key || new Date(latestEvt.iso).toISOString().slice(0, 10);
        const alertCopy = buildAttendanceAlertCopy({
          workerName: w?.full_name || 'A team member',
          eventType: latestEvt.type,
          eventIso: latestEvt.iso,
          shift: w ? getWorkerShift(w) : null,
          dayKey,
          outletName: outletObj?.name || '',
        });
        emitInAppAlert({
          kind,
          dedupeKey: `attendance-${kind}-${latestEvt.log.worker_id}-${dayKey}`,
          title: alertCopy.title,
          body: alertCopy.body,
          url: '/?tab=team',
        });
      }
    }
  }, [profile.restaurant_id]);

  useEffect(() => {
    loadWorkers();
    loadSops();
    loadCompletions();
    loadQueries();
    loadNotices();
    loadHolidays();
    loadHandovers();
    loadLeaves();
    loadOutlets();
    loadAttendanceLogs();
  }, [loadWorkers, loadSops, loadCompletions, loadQueries, loadNotices, loadHolidays, loadHandovers, loadLeaves, loadOutlets, loadAttendanceLogs]);

  // Periodically prune queries older than 6 hours even while the dashboard stays open
  useEffect(() => {
    const timer = window.setInterval(() => {
      loadQueries();
    }, 60000);
    return () => window.clearInterval(timer);
  }, [loadQueries]);

  // Automatic overdue task reporting to manager inbox (deduplicated per task+worker+day)
  useEffect(() => {
    if (!sops.length || !workers.length) return;
    const checkOverdue = async () => {
      let reportedAny = false;
      for (const sop of sops) {
        for (const workerId of sop.assigned_to || []) {
          if (!workers.some((w) => w.id === workerId)) continue;
          const dKey = dayKeyFor(sop.type);
          const completion = completions.find(
            (c) => c.sop_id === sop.id && c.worker_id === workerId && c.day_key === dKey
          );
          if (isTaskOverdue(sop, completion)) {
            const didReport = await reportOverdueIfNeeded({
              sop,
              workerId,
              restaurantId: profile.restaurant_id,
              dayKey: dKey,
              existingQueries: queries,
            });
            if (didReport) reportedAny = true;
          }
        }
      }
      if (reportedAny) loadQueries();
    };
    checkOverdue();
    const timer = window.setInterval(checkOverdue, 30000);
    return () => window.clearInterval(timer);
  }, [sops, workers, completions, queries, profile.restaurant_id, loadQueries]);

  // Realtime sync on completions, queries, notices, holidays
  useEffect(() => {
    const channel = supabase
      .channel('manager-completions')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'completions' }, () =>
        loadCompletions()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'queries' }, () =>
        loadQueries()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notices' }, () =>
        loadNotices()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notice_acknowledgements' },
        () => loadNotices()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'holidays' }, () =>
        loadHolidays()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance_logs' }, () =>
        loadAttendanceLogs()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'leave_requests' }, () => {
        loadLeaves();
        loadHandovers();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_handovers' }, () =>
        loadHandovers()
      )
      .subscribe();

    const onLocalQueries = () => loadQueries();
    const onLocalNotices = () => loadNotices();
    const onLocalHolidays = () => loadHolidays();
    const onLocalHandovers = () => loadHandovers();
    const onLocalLeaves = () => {
      loadLeaves();
      loadHandovers();
    };
    const onLocalOutlets = () => {
      loadOutlets();
      setActiveOutletId(getActiveOutletId(profile.restaurant_id));
    };
    const onLocalReviews = () => loadCompletions();
    const onLocalAttendance = () => {
      loadWorkers();
      loadAttendanceLogs();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        loadCompletions();
        loadQueries();
        loadAttendanceLogs();
        loadHandovers();
        loadLeaves();
      }
    };
    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadCompletions();
        loadQueries();
        loadAttendanceLogs();
        loadHandovers();
        loadLeaves();
      }
    }, 20000);
    window.addEventListener(QUERIES_CHANGED_EVENT, onLocalQueries);
    window.addEventListener(NOTICES_CHANGED_EVENT, onLocalNotices);
    window.addEventListener(HOLIDAYS_CHANGED_EVENT, onLocalHolidays);
    window.addEventListener(HANDOVERS_CHANGED_EVENT, onLocalHandovers);
    window.addEventListener(LEAVES_CHANGED_EVENT, onLocalLeaves);
    window.addEventListener(OUTLETS_CHANGED_EVENT, onLocalOutlets);
    window.addEventListener(REVIEW_CHANGED_EVENT, onLocalReviews);
    window.addEventListener(ATTENDANCE_CHANGED_EVENT, onLocalAttendance);
    window.addEventListener('storage', onLocalQueries);
    window.addEventListener('storage', onLocalNotices);
    window.addEventListener('storage', onLocalHolidays);
    window.addEventListener('storage', onLocalHandovers);
    window.addEventListener('storage', onLocalLeaves);
    window.addEventListener('storage', onLocalReviews);
    window.addEventListener('storage', onLocalAttendance);
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.clearInterval(pollTimer);
      supabase.removeChannel(channel);
      window.removeEventListener(QUERIES_CHANGED_EVENT, onLocalQueries);
      window.removeEventListener(NOTICES_CHANGED_EVENT, onLocalNotices);
      window.removeEventListener(HOLIDAYS_CHANGED_EVENT, onLocalHolidays);
      window.removeEventListener(HANDOVERS_CHANGED_EVENT, onLocalHandovers);
      window.removeEventListener(LEAVES_CHANGED_EVENT, onLocalLeaves);
      window.removeEventListener(OUTLETS_CHANGED_EVENT, onLocalOutlets);
      window.removeEventListener(REVIEW_CHANGED_EVENT, onLocalReviews);
      window.removeEventListener(ATTENDANCE_CHANGED_EVENT, onLocalAttendance);
      window.removeEventListener('storage', onLocalQueries);
      window.removeEventListener('storage', onLocalNotices);
      window.removeEventListener('storage', onLocalHolidays);
      window.removeEventListener('storage', onLocalHandovers);
      window.removeEventListener('storage', onLocalLeaves);
      window.removeEventListener('storage', onLocalReviews);
      window.removeEventListener('storage', onLocalAttendance);
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [profile.restaurant_id, loadCompletions, loadQueries, loadNotices, loadHolidays, loadHandovers, loadLeaves, loadOutlets, loadWorkers, loadAttendanceLogs]);

  const assignedOutletIds = useMemo(() => getManagerOutletIds(profile), [profile]);
  const allowedOutlets = useMemo(() => {
    if (profile.role === 'owner' || assignedOutletIds.length === 0) return outlets;
    const filtered = outlets.filter((o) => assignedOutletIds.includes(o.id));
    return filtered.length > 0 ? filtered : outlets;
  }, [outlets, assignedOutletIds, profile.role]);

  useEffect(() => {
    if (ownerOutletOverride) {
      setActiveOutletId(ownerOutletOverride);
      return;
    }
    if (profile.role === 'manager' && assignedOutletIds.length > 0 && activeOutletId !== 'all' && !assignedOutletIds.includes(activeOutletId)) {
      setActiveOutletId(assignedOutletIds[0]);
    }
  }, [ownerOutletOverride, profile.role, assignedOutletIds, activeOutletId]);

  const primaryOutletId = outlets[0]?.id || null;
  const activeOutlet = useMemo(
    () => (activeOutletId === 'all' ? allowedOutlets[0] || outlets[0] || null : outlets.find((o) => o.id === activeOutletId) || allowedOutlets[0] || null),
    [outlets, allowedOutlets, activeOutletId]
  );

  // Separate Owner->Manager tasks assigned to this manager
  const myManagerTasks = useMemo(() => {
    if (profile.role !== 'manager') return [];
    return sops.filter(
      (s) => isManagerSop(s, [profile]) || (s.assigned_to || []).includes(profile.id)
    );
  }, [sops, profile]);

  const staffOnlySops = useMemo(() => {
    return sops.filter((s) => {
      if (s.target_role === 'manager') return false;
      if (myManagerTasks.some((m) => m.id === s.id)) return false;
      return true;
    });
  }, [sops, myManagerTasks]);

  const inManagerScope = useCallback(
    (entityType, entity) => {
      if (ownerOutletOverride) {
        return matchesOutletFilter(entityType, entity, ownerOutletOverride, primaryOutletId);
      }
      if (profile.role === 'manager' && assignedOutletIds.length > 0 && activeOutletId === 'all') {
        return assignedOutletIds.some((id) => matchesOutletFilter(entityType, entity, id, primaryOutletId));
      }
      return matchesOutletFilter(entityType, entity, activeOutletId, primaryOutletId);
    },
    [ownerOutletOverride, profile.role, assignedOutletIds, activeOutletId, primaryOutletId]
  );

  const visibleSops = useMemo(
    () => staffOnlySops.filter((s) => inManagerScope('sop', s)),
    [staffOnlySops, inManagerScope]
  );
  const visibleWorkers = useMemo(
    () => workers.filter((w) => inManagerScope('worker', w)),
    [workers, inManagerScope]
  );
  const workerIdSet = useMemo(() => new Set(workers.map((w) => w.id)), [workers]);
  const staffLeaves = useMemo(
    () => leaves.filter((lv) => workerIdSet.has(lv.worker_id)),
    [leaves, workerIdSet]
  );

  const pendingMyManagerTasksCount = useMemo(() => {
    return myManagerTasks.filter((sop) => {
      const dKey = dayKeyFor(sop.type);
      const c = completions.find((x) => x.sop_id === sop.id && x.worker_id === profile.id && x.day_key === dKey);
      const rev = c ? getCompletionReview(c) : null;
      return !c?.completed_at || rev?.status === 'rejected';
    }).length;
  }, [myManagerTasks, completions, profile.id]);

  const handleSubmitManagerLeave = async (e) => {
    e.preventDefault();
    if (!mgrLeaveReason.trim()) {
      setMgrLeaveErr('Write a short reason for your leave.');
      return;
    }
    setMgrLeaveBusy(true);
    setMgrLeaveErr('');
    const { error } = await createLeaveRequest({
      restaurantId: profile.restaurant_id,
      workerId: profile.id,
      startDate: mgrLeaveStart,
      endDate: mgrLeaveEnd >= mgrLeaveStart ? mgrLeaveEnd : mgrLeaveStart,
      reason: mgrLeaveReason.trim(),
      handoverToWorkerIds: [],
    });
    setMgrLeaveBusy(false);
    if (error) {
      setMgrLeaveErr(error.message || 'Could not submit leave request.');
      return;
    }
    setShowMgrLeaveModal(false);
    setMgrLeaveReason('');
    loadLeaves();
  };

  const handleSelectOutlet = (nextId) => {
    setActiveOutletId(nextId);
    saveActiveOutletId(profile.restaurant_id, nextId);
  };

  const getOrigin = (e) => {
    const rect = e?.currentTarget?.getBoundingClientRect?.();
    if (!rect) return null;
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  };

  const openQueryCount = queries.filter((q) => q.status === 'open').length;
  const pendingLeaveCount = staffLeaves.filter((l) => l.status === 'pending').length;
  const inboxBadge = openQueryCount + pendingLeaveCount;

  // Manager Home visual metrics (matches Owner Home tri-color language)
  const mgrTodayStats = useMemo(() => {
    const todayStr = todayKey();
    const todayLogs = new Map();
    attendanceLogs.forEach((l) => {
      if (l.day_key === todayStr && l.worker_id && !todayLogs.has(l.worker_id)) {
        todayLogs.set(l.worker_id, l);
      }
    });
    let presentCount = 0;
    let lateCount = 0;
    visibleWorkers.forEach((w) => {
      const log = todayLogs.get(w.id);
      if (log) {
        presentCount += 1;
        const timing = evaluateShiftAttendance({ log, shift: getWorkerShift(w), dayKey: todayStr });
        if (timing?.isLateCheckIn) lateCount += 1;
      }
    });
    const visibleWorkerIds = new Set(visibleWorkers.map((w) => w.id));
    let assignedTotal = 0;
    let doneTotal = 0;
    let pendingReviewCount = 0;
    visibleSops.forEach((sop) => {
      const dKey = dayKeyFor(sop.type);
      (sop.assigned_to || [])
        .filter((id) => visibleWorkerIds.has(id))
        .forEach((wId) => {
          assignedTotal += 1;
          const c = completions.find((x) => x.sop_id === sop.id && x.worker_id === wId && x.day_key === dKey);
          const rev = c ? getCompletionReview(c) : null;
          if (c?.completed_at && rev?.status !== 'rejected') {
            doneTotal += 1;
            if (!rev?.status || rev.status === 'pending') pendingReviewCount += 1;
          }
        });
    });
    const onTimeCount = Math.max(0, presentCount - lateCount);
    return {
      staffTotal: visibleWorkers.length,
      presentCount,
      lateCount,
      attendancePct: visibleWorkers.length ? Math.round((presentCount / visibleWorkers.length) * 100) : 0,
      onTimePct: presentCount ? Math.round((onTimeCount / presentCount) * 100) : 0,
      assignedTotal,
      doneTotal,
      pendingReviewCount,
      taskPct: assignedTotal ? Math.round((doneTotal / assignedTotal) * 100) : 0,
    };
  }, [visibleWorkers, visibleSops, completions, attendanceLogs]);

  const mgrBrandName = activeOutlet?.name || restaurant?.name || 'Outlet';
  const mgrInitials = mgrBrandName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || 'MG';

  const navItems = [
    { id: 'today', label: 'Home', icon: LayoutGrid },
    { id: 'tasks', label: 'Tasks', icon: ClipboardCheck, badge: mgrTodayStats.pendingReviewCount },
    { id: 'team', label: 'Team', icon: Users },
    { id: 'sops', label: 'SOPs', icon: ClipboardList },
  ];

  return (
    <div className={`w-app w-theme-${tab}`}>
      <div className="w-shell is-manager">
        {/* Desktop Floating Glass Left Rail */}
        <aside className="w-sidebar is-manager" aria-label="Manager navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`w-side-btn ${tab === item.id ? 'active' : ''}`}
                onClick={() => switchTab(item.id)}
                title={item.label}
              >
                <span className="w-side-btn-inner">
                  <Icon size={20} strokeWidth={tab === item.id ? 2.4 : 2} />
                  <span>{item.label}</span>
                </span>
                {item.badge > 0 && (
                  <span className="w-side-badge w-num">{item.badge}</span>
                )}
              </button>
            );
          })}
        </aside>

        <div style={{ flex: 1, minWidth: 0 }}>
          {/* Minimal Frosted Top Bar: Outlet Switcher + Sign out icon ONLY on the Team tab */}
          <header className="w-topbar m-topbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              {onBackToOwner && (
                <button
                  type="button"
                  className="own-back-btn"
                  onClick={onBackToOwner}
                  aria-label="Back to Owner dashboard"
                >
                  <ArrowLeft size={16} />
                  <span>Owner</span>
                </button>
              )}
              <span className="w-brand">{restaurant?.name || 'Churmuri Task'}</span>
              <div className="m-outlet-menu-wrap" ref={outletMenuRef}>
                <button
                  type="button"
                  className="m-chip-btn"
                  style={{
                    minHeight: 32,
                    padding: '0 10px',
                    fontSize: 12.5,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    background: 'rgba(255,255,255,0.72)',
                    borderColor: showOutletMenu ? 'rgba(15, 28, 24, 0.35)' : 'rgba(15, 28, 24, 0.1)',
                  }}
                  onClick={() => setShowOutletMenu((v) => !v)}
                  aria-haspopup="menu"
                  aria-expanded={showOutletMenu}
                  aria-label="Switch outlet"
                >
                  <Building2 size={13} />
                  <span style={{ maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {activeOutletId === 'all' ? 'All outlets' : activeOutlet?.name || 'Outlet'}
                  </span>
                  <ChevronDown size={13} style={{ transform: showOutletMenu ? 'rotate(180deg)' : undefined, transition: 'transform 150ms ease' }} />
                </button>

                {showOutletMenu && (
                  <div className="m-outlet-dropdown" role="menu" aria-label="Available outlets">
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={activeOutletId === 'all'}
                      className={`m-outlet-option ${activeOutletId === 'all' ? 'active' : ''}`}
                      onClick={() => {
                        handleSelectOutlet('all');
                        setShowOutletMenu(false);
                      }}
                    >
                      <span>All outlets</span>
                      {activeOutletId === 'all' && <Check size={15} strokeWidth={2.6} />}
                    </button>

                    {allowedOutlets.map((o) => {
                      const active = activeOutletId === o.id;
                      return (
                        <button
                          key={o.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          className={`m-outlet-option ${active ? 'active' : ''}`}
                          onClick={() => {
                            handleSelectOutlet(o.id);
                            setShowOutletMenu(false);
                          }}
                        >
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {o.name}
                          </span>
                          {active && <Check size={15} strokeWidth={2.6} />}
                        </button>
                      );
                    })}

                    <div className="m-outlet-divider" />
                    <button
                      type="button"
                      role="menuitem"
                      className="m-outlet-option is-manage"
                      onClick={(e) => {
                        setShowOutletMenu(false);
                        setOutletsOrigin(getOrigin(e));
                        setShowOutlets(true);
                      }}
                    >
                      <span>Manage outlets</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
            {tab === 'sops' && (
              <button
                type="button"
                className="w-attendance-strip w-signout-icon-btn"
                onClick={signOut}
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut size={19} color="var(--w-red)" />
              </button>
            )}
          </header>

          {/* Swipeable Animated Content */}
          <main
            className="w-main m-main"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <div key={showInbox ? 'inbox' : showReports && tab === 'today' ? 'reports' : tab} className={`w-tab-panel ${slideDir}`}>
              {tab === 'today' && showReports && (
                <ReportsPage
                  onBack={() => setShowReports(false)}
                  restaurant={restaurant}
                  outlet={activeOutlet}
                  workers={visibleWorkers}
                  allWorkers={workers}
                  sops={visibleSops}
                  completions={completions}
                  attendanceLogs={attendanceLogs}
                  queries={queries}
                  notices={notices}
                  handovers={handovers}
                  leaves={leaves}
                />
              )}

              {tab === 'today' && showInbox && !showReports && (
                <div className="own-d-stack" style={{ gap: 14 }}>
                  <div className="own-d-page-head">
                    <div className="own-d-page-title-wrap">
                      <button
                        type="button"
                        className="own-d-circle-back"
                        onClick={() => setShowInbox(false)}
                        aria-label="Back to Home"
                      >
                        <ArrowLeft size={18} />
                      </button>
                      <h1 className="own-d-page-title" style={{ fontSize: 22 }}>Inbox</h1>
                    </div>
                  </div>
                  <ManagerUpdatesTab
                    queries={queries}
                    notices={notices}
                    acks={noticeAcks}
                    holidays={holidays}
                    leaves={staffLeaves}
                    sops={staffOnlySops}
                    completions={completions}
                    workers={workers}
                    restaurantId={profile.restaurant_id}
                    managerId={profile.id}
                    leavesSyncNotice={leavesSyncNotice}
                    onQueriesChange={loadQueries}
                    onNoticesChange={loadNotices}
                    onHolidaysChange={loadHolidays}
                    onLeavesChange={() => {
                      loadLeaves();
                      loadHandovers();
                    }}
                  />
                </div>
              )}

              {/* ==================== MANAGER HOME (matches Owner Home tri-color layout) ==================== */}
              {tab === 'today' && !showReports && !showInbox && (
                <div className="own-d-stack" style={{ gap: 18 }}>
                  {/* Header with logo tile + Brand/Outlet name + Inbox button at top */}
                  <header className="own-d-profile-head">
                    <div className="own-d-logo-tile">
                      <span className="own-d-logo-initials">{mgrInitials}</span>
                    </div>
                    <div className="own-d-brand-meta">
                      <div className="own-d-brand-top">
                        <h1 className="own-d-brand-name" style={{ fontSize: 23 }}>{mgrBrandName}</h1>
                        <button
                          type="button"
                          className="own-d-icon-btn own-inbox-top-btn"
                          onClick={() => setShowInbox(true)}
                          aria-label="Open Inbox"
                          title="Inbox"
                        >
                          <Inbox size={18} />
                          {inboxBadge > 0 && <span className="own-top-badge w-num">{inboxBadge}</span>}
                        </button>
                      </div>
                      <div className="own-d-mini-metrics w-num">
                        <span><Users size={13} /> {mgrTodayStats.staffTotal}</span>
                        <span><MessageSquare size={13} /> {openQueryCount}</span>
                        <button
                          type="button"
                          className="own-d-see-all"
                          style={{ padding: 0, fontSize: 12.5, fontWeight: 700 }}
                          onClick={() => setShowReports(true)}
                        >
                          <BarChart3 size={13} /> Reports
                        </button>
                      </div>
                    </div>
                  </header>

                  {/* Split Hero Card: % Checked in + % Tasks done */}
                  <section className="own-split-hero">
                    <button
                      type="button"
                      className="own-split-half is-light"
                      onClick={() => switchTab('team')}
                    >
                      <span className="own-split-big w-num">{mgrTodayStats.attendancePct}%</span>
                      <span className="own-split-lbl">Employees<br />Checked in</span>
                    </button>
                    <button
                      type="button"
                      className="own-split-half is-blue"
                      onClick={() => switchTab('tasks')}
                    >
                      <span className="own-split-big w-num">{mgrTodayStats.taskPct}%</span>
                      <span className="own-split-lbl">Tasks<br />Done</span>
                    </button>
                  </section>

                  {/* Color-Filled Progress Bars */}
                  <div className="own-d-fillbars">
                    <button
                      type="button"
                      className="own-fillbar-card is-orange"
                      onClick={() => switchTab('team')}
                    >
                      <div className="own-fillbar-fill" style={{ width: `${Math.min(100, Math.max(mgrTodayStats.attendancePct, 34))}%` }} />
                      <div className="own-fillbar-content">
                        <div className="own-fillbar-top">
                          <span className="own-fillbar-label">Check-in</span>
                          <span className="own-fillbar-sub w-num">{mgrTodayStats.presentCount}/{mgrTodayStats.staffTotal} in</span>
                        </div>
                        <div className="own-fillbar-bottom">
                          <span className="own-fillbar-icon"><Smile size={20} /></span>
                          <span className="own-fillbar-pct w-num">{mgrTodayStats.attendancePct}<small>%</small></span>
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      className="own-fillbar-card is-blue"
                      onClick={() => switchTab('tasks')}
                    >
                      <div className="own-fillbar-fill" style={{ width: `${Math.min(100, Math.max(mgrTodayStats.taskPct, 34))}%` }} />
                      <div className="own-fillbar-content">
                        <div className="own-fillbar-top">
                          <span className="own-fillbar-label">Tasks done</span>
                          <span className="own-fillbar-sub w-num">{mgrTodayStats.doneTotal}/{mgrTodayStats.assignedTotal} done</span>
                        </div>
                        <div className="own-fillbar-bottom">
                          <span className="own-fillbar-icon"><Award size={20} /></span>
                          <span className="own-fillbar-pct w-num">{mgrTodayStats.taskPct}<small>%</small></span>
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      className="own-fillbar-card is-white"
                      onClick={() => setShowReports(true)}
                    >
                      <div className="own-fillbar-fill" style={{ width: `${Math.min(100, Math.max(mgrTodayStats.onTimePct, 34))}%` }} />
                      <div className="own-fillbar-content">
                        <div className="own-fillbar-top">
                          <span className="own-fillbar-label">On-time</span>
                          <span className="own-fillbar-sub w-num">{mgrTodayStats.lateCount} late</span>
                        </div>
                        <div className="own-fillbar-bottom">
                          <span className="own-fillbar-icon"><ThumbsUp size={20} /></span>
                          <span className="own-fillbar-pct w-num">{mgrTodayStats.onTimePct}<small>%</small></span>
                        </div>
                      </div>
                    </button>
                  </div>

                  {/* Owner-assigned Manager Checklists */}
                  {myManagerTasks.length > 0 && !onBackToOwner && (
                    <section className="own-mgr-tasks-card">
                      <div className="own-section-head" style={{ marginBottom: 8 }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                          <ClipboardCheck size={17} color="#141414" />
                          <span style={{ fontSize: 14.5, fontWeight: 900, color: '#141414' }}>
                            My tasks from Owner
                          </span>
                          {pendingMyManagerTasksCount > 0 && (
                            <span className="own-alert-num w-num">{pendingMyManagerTasksCount} due</span>
                          )}
                        </div>
                        <button
                          type="button"
                          className="own-text-btn"
                          onClick={() => {
                            setMgrLeaveStart(todayKey());
                            setMgrLeaveEnd(todayKey());
                            setMgrLeaveReason('');
                            setMgrLeaveErr('');
                            setShowMgrLeaveModal(true);
                          }}
                        >
                          <CalendarPlus size={13} style={{ verticalAlign: '-2px', marginRight: 3 }} />
                          Leave
                        </button>
                      </div>
                      <div className="own-mgr-task-list">
                        {myManagerTasks.map((sop) => {
                          const dKey = dayKeyFor(sop.type);
                          const c = completions.find((x) => x.sop_id === sop.id && x.worker_id === profile.id && x.day_key === dKey);
                          const rev = c ? getCompletionReview(c) : null;
                          const isRedo = rev?.status === 'rejected';
                          const isApproved = rev?.status === 'approved';
                          const isDone = Boolean(c?.completed_at) && !isRedo;
                          return (
                            <button
                              key={sop.id}
                              type="button"
                              className="own-mgr-task-row"
                              onClick={() => setActiveManagerSop(sop)}
                            >
                              <span className="own-mgr-task-title">{sop.title}</span>
                              <span
                                className={`own-status-text ${
                                  isApproved ? 'is-green' : isRedo ? 'is-red' : isDone ? 'is-neutral' : 'is-amber'
                                }`}
                              >
                                {isApproved ? 'Approved' : isRedo ? 'Redo' : isDone ? 'Submitted' : 'Start'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  )}
                </div>
              )}

              {/* ==================== TASKS TO REVIEW TAB ==================== */}
              {tab === 'tasks' && (
                <TodayProgress
                  sops={visibleSops}
                  workers={visibleWorkers}
                  allWorkers={workers}
                  completions={completions}
                  queries={queries}
                  notices={notices}
                  handovers={handovers}
                  leaves={leaves}
                  managerName={profile.full_name}
                  restaurantId={profile.restaurant_id}
                  managerId={profile.id}
                  onReviewed={() => {
                    loadCompletions();
                    loadNotices();
                  }}
                  onOpenInbox={() => {
                    setTab('today');
                    setShowInbox(true);
                  }}
                  onOpenReports={() => {
                    setTab('today');
                    setShowReports(true);
                  }}
                  initialReviewTarget={pendingReviewTarget}
                  onConsumeReviewTarget={() => {
                    setPendingReviewTarget(null);
                    try {
                      const clean = new URL(window.location.href);
                      clean.searchParams.delete('reviewCompletion');
                      clean.searchParams.delete('sop');
                      clean.searchParams.delete('worker');
                      window.history.replaceState({}, '', clean.pathname + clean.search + clean.hash);
                    } catch {
                      // ignore history errors
                    }
                  }}
                />
              )}

              {tab === 'sops' && (
                <SopsManager
                  sops={visibleSops}
                  workers={visibleWorkers}
                  completions={completions}
                  restaurantId={profile.restaurant_id}
                  outlets={outlets}
                  activeOutletId={activeOutletId}
                  onChange={loadSops}
                />
              )}
              {tab === 'team' && showTeamLogs && (
                <StaffLogsPage
                  onBack={() => setShowTeamLogs(false)}
                  workers={workers}
                  sops={sops}
                  completions={completions}
                  attendanceLogs={attendanceLogs}
                  queries={queries}
                  notices={notices}
                  noticeAcks={noticeAcks}
                  handovers={handovers}
                  leaves={leaves}
                />
              )}
              {tab === 'team' && !showTeamLogs && (
                <WorkersManager
                  workers={visibleWorkers}
                  sops={visibleSops}
                  completions={completions}
                  attendanceLogs={attendanceLogs}
                  leaves={leaves}
                  restaurantId={profile.restaurant_id}
                  managerId={profile.id}
                  outlets={outlets}
                  activeOutletId={activeOutletId}
                  onOpenAttendanceQr={(e) => {
                    setQrOrigin(getOrigin(e));
                    setShowQr(true);
                  }}
                  onOpenLogs={() => setShowTeamLogs(true)}
                  onChange={loadWorkers}
                />
              )}
            </div>
          </main>
        </div>

        {/* Rounded Floating Frosted Glass Bottom Nav matching Worker app */}
        <nav className="w-bottom-nav is-manager" aria-label="Manager bottom navigation">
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
                <Icon size={23} strokeWidth={active ? 2.5 : 2} />
                <span>{item.label}</span>
                {item.badge > 0 && <span className="m-nav-badge w-num">{item.badge}</span>}
                <span className="w-nav-indicator" aria-hidden="true" />
              </button>
            );
          })}
        </nav>
      </div>

      <OutletsModal
        open={showOutlets}
        onClose={() => setShowOutlets(false)}
        outlets={outlets}
        activeOutletId={activeOutletId}
        onSelectOutlet={handleSelectOutlet}
        restaurantId={profile.restaurant_id}
        onChanged={loadOutlets}
        origin={outletsOrigin}
      />

      <AttendanceQrModal
        open={showQr}
        onClose={() => setShowQr(false)}
        outlet={activeOutlet}
        restaurantName={restaurant?.name || 'Churmuri Task'}
        workers={visibleWorkers}
        restaurantId={profile.restaurant_id}
        onOutletUpdated={loadOutlets}
        origin={qrOrigin}
      />

      {activeManagerSop && (
        <WorkerSopRunner
          key={`${activeManagerSop.id}:${dayKeyFor(activeManagerSop.type)}`}
          sop={activeManagerSop}
          completion={completions.find(
            (c) =>
              c.sop_id === activeManagerSop.id &&
              c.worker_id === profile.id &&
              c.day_key === dayKeyFor(activeManagerSop.type)
          )}
          onBack={() => {
            setActiveManagerSop(null);
            loadCompletions();
          }}
          onOptimisticChange={() => loadCompletions()}
        />
      )}

      {showMgrLeaveModal && (
        <div className="w-modal-backdrop" onClick={() => setShowMgrLeaveModal(false)}>
          <form
            className="w-modal-sheet"
            style={{ maxWidth: 420 }}
            onSubmit={handleSubmitManagerLeave}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-modal-head">
              <div>
                <h2 className="w-modal-title">Request leave</h2>
                <div className="w-modal-sub">Sent directly to the Owner for approval</div>
              </div>
              <button type="button" className="w-icon-btn" onClick={() => setShowMgrLeaveModal(false)}>
                <X size={20} />
              </button>
            </div>
            <div className="m-grid-2">
              <div>
                <label className="w-label" htmlFor="mgr-lv-start">From</label>
                <input
                  id="mgr-lv-start"
                  type="date"
                  className="w-input w-num"
                  value={mgrLeaveStart}
                  onChange={(e) => setMgrLeaveStart(e.target.value)}
                />
              </div>
              <div>
                <label className="w-label" htmlFor="mgr-lv-end">To</label>
                <input
                  id="mgr-lv-end"
                  type="date"
                  className="w-input w-num"
                  value={mgrLeaveEnd}
                  min={mgrLeaveStart}
                  onChange={(e) => setMgrLeaveEnd(e.target.value)}
                />
              </div>
            </div>
            <div style={{ height: 10 }} />
            <label className="w-label" htmlFor="mgr-lv-reason">Reason</label>
            <textarea
              id="mgr-lv-reason"
              className="w-textarea"
              rows={2}
              value={mgrLeaveReason}
              onChange={(e) => setMgrLeaveReason(e.target.value)}
              placeholder="Write reason for leave..."
            />
            {mgrLeaveErr && (
              <div style={{ color: 'var(--w-red)', fontSize: 13, fontWeight: 700, marginTop: 8 }}>
                {mgrLeaveErr}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
              <button type="button" className="w-btn w-btn-subtle w-btn-sm" onClick={() => setShowMgrLeaveModal(false)}>
                Cancel
              </button>
              <button type="submit" className="w-btn w-btn-primary w-btn-sm" disabled={mgrLeaveBusy}>
                {mgrLeaveBusy ? 'Sending...' : 'Send request'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}