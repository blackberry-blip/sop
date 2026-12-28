import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import {
  LogOut,
  BarChart3,
  ClipboardList,
  Users,
  Inbox,
  ChevronDown,
  ChevronUp,
  Eye,
  ArrowLeft,
  ClipboardCheck,
  CalendarPlus,
  X,
  LayoutGrid,
  Megaphone,
  ThumbsUp,
  Check,
} from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { supabase } from '../lib/supabase.js';
import { dayKeyFor, todayKey } from '../lib/api.js';
import { listRestaurantQueries, QUERIES_CHANGED_EVENT } from '../lib/queries.js';
import { listRestaurantNotices, NOTICES_CHANGED_EVENT } from '../lib/notices.js';
import { listHolidays, HOLIDAYS_CHANGED_EVENT } from '../lib/holidays.js';
import { isTaskOverdue, reportOverdueIfNeeded } from '../lib/dueTime.js';
import {
  listOutlets,
  getActiveOutletId,
  setActiveOutletId as saveActiveOutletId,
  getEntityOutletId,
  matchesOutletFilter,
  OUTLETS_CHANGED_EVENT,
} from '../lib/outlets.js';
import { REVIEW_CHANGED_EVENT, syncUnsyncedLocalReviews, getCompletionReview } from '../lib/reviews.js';
import { listAttendanceLogs, ATTENDANCE_CHANGED_EVENT } from '../lib/attendance.js';
import { getWorkerShift, evaluateShiftAttendance } from '../lib/shifts.js';
import { listTaskHandovers, HANDOVERS_CHANGED_EVENT } from '../lib/handovers.js';
import { listLeaveRequests, createLeaveRequest, LEAVES_CHANGED_EVENT } from '../lib/leaves.js';
import { emitInAppAlert } from '../lib/pushNotifications.js';
import { applyThemeColor } from '../lib/themeColor.js';
import { getTimeGreeting } from '../lib/workerStats.js';
import TodayProgress, { CompletionViewer, PhotoLightboxModal } from '../components/TodayProgress.jsx';
import SopsManager from '../components/SopsManager.jsx';
import WorkersManager from '../components/WorkersManager.jsx';
import { getManagerOutletIds, isManagerSop } from '../lib/managers.js';
import { getSopDepartment, getDepartmentColor } from '../lib/departments.js';
import WorkerSopRunner from '../components/WorkerSopRunner.jsx';
import ManagerUpdatesTab from '../components/ManagerUpdatesTab.jsx';
import OutletsModal from '../components/OutletsModal.jsx';
import AttendanceQrModal from '../components/AttendanceQrModal.jsx';
import ReportsPage from '../components/ReportsPage.jsx';
import StaffLogsPage from '../components/StaffLogsPage.jsx';
import { isWorkerArchived, WORKER_ARCHIVE_EVENT } from '../lib/workerArchive.js';
import { isSopScheduledForDate } from '../lib/sopEngine.js';
import { isRecipeSop } from '../lib/recipes.js';
import PwaInstallBanner from '../components/PwaInstallBanner.jsx';

const TAB_ORDER = ['today', 'tasks', 'team', 'sops'];

export default function ManagerView({ ownerOutletOverride = null, onBackToOwner = null } = {}) {
  const { profile, signOut } = useAuth();
  const [tab, setTab] = useState('today');
  const [slideDir, setSlideDir] = useState('');
  const [restaurant, setRestaurant] = useState(null);
  const [workers, setWorkers] = useState([]);
  const [archiveTick, setArchiveTick] = useState(0);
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
  const [outletsOrigin, setOutletsOrigin] = useState(null);
  const [showQr, setShowQr] = useState(false);
  const [qrOrigin, setQrOrigin] = useState(null);
  const [showReports, setShowReports] = useState(false);
  const [showTeamLogs, setShowTeamLogs] = useState(false);
  const [showInbox, setShowInbox] = useState(false);
  const [inboxInitialSection, setInboxInitialSection] = useState('queries');
  const [expandedOutletId, setExpandedOutletId] = useState(null);
  const [pendingReviewTarget, setPendingReviewTarget] = useState(null);
  const [homeReviewing, setHomeReviewing] = useState(null);
  const [homeReviewOrigin, setHomeReviewOrigin] = useState(null);
  const [homeReviewClosing, setHomeReviewClosing] = useState(false);
  const [homeActivePhoto, setHomeActivePhoto] = useState(null);
  const homeReviewCloseTimerRef = useRef(null);
  const [activeManagerSop, setActiveManagerSop] = useState(null);
  const [showMgrLeaveModal, setShowMgrLeaveModal] = useState(false);
  const [mgrLeaveStart, setMgrLeaveStart] = useState(() => todayKey());
  const [mgrLeaveEnd, setMgrLeaveEnd] = useState(() => todayKey());
  const [mgrLeaveReason, setMgrLeaveReason] = useState('');
  const [mgrLeaveBusy, setMgrLeaveBusy] = useState(false);
  const [mgrLeaveErr, setMgrLeaveErr] = useState('');
  const [mgrPhoto, setMgrPhoto] = useState(() => {
    try {
      return (
        localStorage.getItem(`sop_fast_mgr_photo_${profile?.id}`) ||
        profile?.avatar_url ||
        profile?.photo_url ||
        ''
      );
    } catch {
      return profile?.avatar_url || profile?.photo_url || '';
    }
  });
  const mgrPhotoInputRef = useRef(null);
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
  const lastVisibleRefreshRef = useRef(0);
  const restaurantNameRef = useRef('Main Outlet');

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
        setTab('today');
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
        const isLunchLate = msgText.startsWith('Lunch break overdue:');
        const isOverdue = msgText.startsWith('Overdue task:');
        const staffName = w?.full_name || 'Staff';
        const winMatch = msgText.match(/Scheduled lunch \(([^,)]+)/i);
        const title = isLunchLate
          ? `Late lunch - ${staffName}`
          : isOverdue
          ? `Overdue task - ${staffName}`
          : `New query - ${staffName}`;
        const body = isLunchLate
          ? winMatch
            ? `Lunch time ended (${winMatch[1].trim()}). Not checked back in yet.`
            : 'Lunch time ended. Not checked back in yet.'
          : isOverdue
          ? msgText.replace(/^Overdue task:\s*/i, '').slice(0, 140)
          : msgText.slice(0, 140);
        emitInAppAlert({
          kind: isOverdue || isLunchLate ? 'manager_overdue' : 'query_created',
          dedupeKey: `query-${newestOpen.id}`,
          title,
          body,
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

  useEffect(() => {
    if (restaurant?.name) restaurantNameRef.current = restaurant.name;
  }, [restaurant?.name]);

  // Load outlets
  const loadOutlets = useCallback(async () => {
    const { data } = await listOutlets(profile.restaurant_id, restaurantNameRef.current || 'Main Outlet');
    setOutlets(data || []);
  }, [profile.restaurant_id]);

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
      } else if (k === 'sop_fast_completion_reviews_v1') {
        onLocalReviews();
      } else if (
        k === 'sop_fast_attendance_logs_v1' ||
        k === 'sop_fast_attendance_checkouts_v1' ||
        k === 'sop_fast_staff_work_hours_v1'
      ) {
        onLocalAttendance();
      }
    };
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastVisibleRefreshRef.current < 5000) return;
      lastVisibleRefreshRef.current = now;
      loadCompletions();
      loadQueries();
      loadAttendanceLogs();
      loadHandovers();
      loadLeaves();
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
    window.addEventListener('storage', onStorage);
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
      window.removeEventListener('storage', onStorage);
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
      if (profile.role === 'manager' && assignedOutletIds.length > 0) {
        return assignedOutletIds.some((id) => matchesOutletFilter(entityType, entity, id, primaryOutletId));
      }
      return true;
    },
    [ownerOutletOverride, profile.role, assignedOutletIds, primaryOutletId]
  );

  const visibleSops = useMemo(
    () => staffOnlySops.filter((s) => inManagerScope('sop', s)),
    [staffOnlySops, inManagerScope]
  );
  const visibleWorkers = useMemo(
    () => workers.filter((w) => inManagerScope('worker', w)),
    [workers, inManagerScope]
  );
  const visibleActiveWorkers = useMemo(
    () => visibleWorkers.filter((w) => !isWorkerArchived(w)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleWorkers, archiveTick]
  );
  const visibleTodaySops = useMemo(
    () => visibleSops.filter((s) => !isRecipeSop(s) && isSopScheduledForDate(s, todayKey())),
    [visibleSops]
  );
  const workerIdSet = useMemo(() => new Set(workers.map((w) => w.id)), [workers]);
  const staffLeaves = useMemo(
    () => leaves.filter((lv) => workerIdSet.has(lv.worker_id)),
    [leaves, workerIdSet]
  );

  useEffect(() => {
    const onArchive = () => setArchiveTick((t) => t + 1);
    window.addEventListener(WORKER_ARCHIVE_EVENT, onArchive);
    return () => window.removeEventListener(WORKER_ARCHIVE_EVENT, onArchive);
  }, []);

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
    visibleActiveWorkers.forEach((w) => {
      const log = todayLogs.get(w.id);
      if (log) {
        presentCount += 1;
        const timing = evaluateShiftAttendance({ log, shift: getWorkerShift(w), dayKey: todayStr });
        if (timing?.isLateCheckIn) lateCount += 1;
      }
    });
    const visibleWorkerIds = new Set(visibleActiveWorkers.map((w) => w.id));
    let assignedTotal = 0;
    let doneTotal = 0;
    let pendingReviewCount = 0;
    visibleTodaySops.forEach((sop) => {
      const dKey = dayKeyFor(sop.type);
      (sop.assigned_to || [])
        .filter((id) => visibleWorkerIds.has(id))
        .forEach((wId) => {
          assignedTotal += 1;
          const c = completions.find((x) => x.sop_id === sop.id && x.worker_id === wId && x.day_key === dKey);
          const rev = c ? getCompletionReview(c) : null;
          if (c?.completed_at && rev?.status !== 'rejected') {
            doneTotal += 1;
            if (rev?.status !== 'approved') pendingReviewCount += 1;
          }
        });
    });
    const onTimeCount = Math.max(0, presentCount - lateCount);
    return {
      staffTotal: visibleActiveWorkers.length,
      presentCount,
      lateCount,
      attendancePct: visibleActiveWorkers.length ? Math.round((presentCount / visibleActiveWorkers.length) * 100) : 0,
      onTimePct: presentCount ? Math.round((onTimeCount / presentCount) * 100) : 0,
      assignedTotal,
      doneTotal,
      pendingReviewCount,
      taskPct: assignedTotal ? Math.round((doneTotal / assignedTotal) * 100) : 0,
    };
  }, [visibleActiveWorkers, visibleTodaySops, completions, attendanceLogs]);

  // Done tasks waiting for manager review (promoted on Manager Home)
  const pendingReviewItems = useMemo(() => {
    const workerById = new Map(visibleWorkers.map((w) => [w.id, w]));
    const items = [];
    const seen = new Set();
    visibleSops.forEach((sop) => {
      const dKey = dayKeyFor(sop.type);
      const department = getSopDepartment(sop);
      completions.forEach((c) => {
        if (c.sop_id !== sop.id || !c.completed_at) return;
        if (sop.type !== 'onetime' && c.day_key !== dKey) return;
        const worker = workerById.get(c.worker_id);
        if (!worker) return;
        const rev = getCompletionReview(c);
        if (rev?.status === 'approved' || rev?.status === 'rejected') return;
        const key = `${c.id || `${sop.id}-${worker.id}-${c.day_key || dKey}`}`;
        if (seen.has(key)) return;
        seen.add(key);
        items.push({
          id: key,
          sop,
          worker,
          completion: c,
          department,
          submittedAt: c.completed_at,
        });
      });
    });
    items.sort((a, b) => new Date(b.submittedAt || 0).getTime() - new Date(a.submittedAt || 0).getTime());
    return items;
  }, [visibleWorkers, visibleSops, completions]);

  useEffect(() => {
    if (!pendingReviewTarget || tab !== 'today') return;
    if (!completions.length || !sops.length || !workers.length) return;
    const target = pendingReviewTarget;
    const matchCompletion =
      (target.completionId && completions.find((c) => c.id === target.completionId)) ||
      (target.sopId &&
        target.workerId &&
        completions.find(
          (c) => c.sop_id === target.sopId && c.worker_id === target.workerId && c.completed_at
        ));
    if (!matchCompletion) return;
    const sop = sops.find((s) => s.id === matchCompletion.sop_id);
    const worker = workers.find((w) => w.id === matchCompletion.worker_id);
    if (!sop || !worker) return;
    if (homeReviewCloseTimerRef.current) {
      window.clearTimeout(homeReviewCloseTimerRef.current);
      homeReviewCloseTimerRef.current = null;
    }
    setHomeReviewOrigin(null);
    setHomeReviewClosing(false);
    setHomeReviewing({
      id: matchCompletion.id || `${sop.id}-${worker.id}-${matchCompletion.day_key}`,
      sop,
      worker,
      department: getSopDepartment(sop),
      completion: matchCompletion,
      review: getCompletionReview(matchCompletion),
      handedOverFrom: null,
    });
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
  }, [pendingReviewTarget, tab, completions, sops, workers]);

  useEffect(() => {
    return () => {
      if (homeReviewCloseTimerRef.current) {
        window.clearTimeout(homeReviewCloseTimerRef.current);
      }
    };
  }, []);

  // Multi-outlet scorecards shown right on Manager Home when manager has 2+ assigned outlets
  const mgrOutletScorecards = useMemo(() => {
    if (ownerOutletOverride || allowedOutlets.length < 2) return [];
    const todayStr = todayKey();
    const todayLogs = new Map();
    attendanceLogs.forEach((l) => {
      if (l.day_key === todayStr && l.worker_id && !todayLogs.has(l.worker_id)) {
        todayLogs.set(l.worker_id, l);
      }
    });
    return allowedOutlets.map((outlet) => {
      const oWorkers = workers.filter((w) => getEntityOutletId('worker', w, primaryOutletId) === outlet.id);
      const oWorkerIds = new Set(oWorkers.map((w) => w.id));
      const oSops = staffOnlySops.filter((s) => getEntityOutletId('sop', s, primaryOutletId) === outlet.id);
      let presentCount = 0;
      let lateCount = 0;
      oWorkers.forEach((w) => {
        const log = todayLogs.get(w.id);
        if (log) {
          presentCount += 1;
          const timing = evaluateShiftAttendance({ log, shift: getWorkerShift(w), dayKey: todayStr });
          if (timing?.isLateCheckIn) lateCount += 1;
        }
      });
      let assignedTotal = 0;
      let doneTotal = 0;
      let pendingReviewTasks = 0;
      let delayedTasks = 0;
      oSops.forEach((sop) => {
        const dKey = dayKeyFor(sop.type);
        (sop.assigned_to || [])
          .filter((id) => oWorkerIds.has(id))
          .forEach((wId) => {
            assignedTotal += 1;
            const c = completions.find((x) => x.sop_id === sop.id && x.worker_id === wId && x.day_key === dKey);
            const rev = c ? getCompletionReview(c) : null;
            if (rev?.status === 'rejected') {
              // waiting redo
            } else if (c?.completed_at) {
              doneTotal += 1;
              if (rev?.status !== 'approved') pendingReviewTasks += 1;
            } else if (isTaskOverdue(sop, c)) {
              delayedTasks += 1;
            }
          });
      });
      const openIssues = queries.filter((q) => q.status === 'open' && oWorkerIds.has(q.worker_id)).length;
      const attendancePct = oWorkers.length ? Math.round((presentCount / oWorkers.length) * 100) : 0;
      const onTimePct = presentCount ? Math.round((Math.max(0, presentCount - lateCount) / presentCount) * 100) : 0;
      const taskPct = assignedTotal ? Math.round((doneTotal / assignedTotal) * 100) : 0;
      const milestones = [
        { num: '01', label: 'Staff', value: `${presentCount}/${oWorkers.length}`, fillPct: oWorkers.length ? attendancePct : 0, done: presentCount > 0 && attendancePct >= 80, alert: oWorkers.length > 0 && presentCount === 0 },
        { num: '02', label: 'On time', value: `${onTimePct}%`, fillPct: presentCount ? onTimePct : 0, done: presentCount > 0 && lateCount === 0, alert: lateCount > 0 },
        { num: '03', label: 'Done', value: `${doneTotal}/${assignedTotal}`, fillPct: assignedTotal ? taskPct : 0, done: assignedTotal > 0 && taskPct === 100, alert: false },
        { num: '04', label: 'Review', value: String(pendingReviewTasks), fillPct: pendingReviewTasks === 0 ? 100 : Math.max(24, 100 - pendingReviewTasks * 20), done: pendingReviewTasks === 0, alert: pendingReviewTasks > 0 },
        { num: '05', label: 'Late', value: String(delayedTasks), fillPct: delayedTasks === 0 ? 100 : Math.max(24, 100 - delayedTasks * 25), done: delayedTasks === 0, alert: delayedTasks > 0 },
        { num: '06', label: 'Issues', value: String(openIssues), fillPct: openIssues === 0 ? 100 : Math.max(24, 100 - openIssues * 25), done: openIssues === 0, alert: openIssues > 0 },
      ];
      return { outlet, staffCount: oWorkers.length, presentCount, taskPct, milestones };
    });
  }, [ownerOutletOverride, allowedOutlets, workers, staffOnlySops, completions, attendanceLogs, queries, primaryOutletId]);

  const greeting = getTimeGreeting();
  const mgrFirstName = (profile?.full_name || 'Manager').split(' ')[0];
  const formattedToday = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const navItems = [
    { id: 'today', label: 'Home', icon: LayoutGrid, badge: pendingReviewItems.length },
    { id: 'tasks', label: 'Tasks', icon: ClipboardCheck },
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
          {/* Minimal header only when Owner drills in or on the SOPs tab (Sign out) */}
          {(onBackToOwner || tab === 'sops') && (
            <header className="w-topbar m-topbar" style={{ background: '#ffffff', borderBottom: 'none', paddingBottom: 0 }}>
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
              </div>
              {tab === 'sops' && (
                <button
                  type="button"
                  className="own-d-icon-btn is-danger-icon"
                  onClick={signOut}
                  aria-label="Sign out"
                  title="Sign out"
                >
                  <LogOut size={18} />
                </button>
              )}
            </header>
          )}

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
                    key={inboxInitialSection}
                    initialSection={inboxInitialSection}
                    queries={queries}
                    notices={notices}
                    acks={noticeAcks}
                    holidays={holidays}
                    leaves={staffLeaves}
                    sops={staffOnlySops}
                    completions={completions}
                    attendanceLogs={attendanceLogs}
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

              {/* ==================== MANAGER HOME (Greeting hero + split stats + outlets + fill bars) ==================== */}
              {tab === 'today' && !showReports && !showInbox && (
                <div className="own-d-stack" style={{ gap: 18 }}>
                  {/* Bold Flame-Orange Greeting Box with one-time profile photo + Announcement + Inbox buttons */}
                  <section className="own-mgr-greeting-card">
                    <div className="own-mgr-greeting-top">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 13, minWidth: 0, flex: 1 }}>
                        {mgrPhoto ? (
                          <div className="own-mgr-photo-box is-set" aria-label={`${mgrFirstName} profile photo`}>
                            <img src={mgrPhoto} alt={profile?.full_name || 'Manager'} />
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="own-mgr-photo-box is-empty"
                              onClick={() => mgrPhotoInputRef.current?.click()}
                              aria-label="Set profile photo once"
                              title="Tap to set profile photo (one-time)"
                            >
                              <span>{(mgrFirstName || 'M')[0].toUpperCase()}</span>
                            </button>
                            <input
                              ref={mgrPhotoInputRef}
                              type="file"
                              accept="image/*"
                              style={{ display: 'none' }}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (!file || mgrPhoto) return;
                                if (file.size > 1.5 * 1024 * 1024) return;
                                const reader = new FileReader();
                                reader.onload = async () => {
                                  const dataUrl = String(reader.result || '');
                                  if (!dataUrl) return;
                                  setMgrPhoto(dataUrl);
                                  try {
                                    localStorage.setItem(`sop_fast_mgr_photo_${profile.id}`, dataUrl);
                                  } catch {
                                    // ignore quota errors
                                  }
                                  try {
                                    await supabase
                                      .from('profiles')
                                      .update({ avatar_url: dataUrl })
                                      .eq('id', profile.id);
                                  } catch {
                                    // gracefully keep local copy
                                  }
                                };
                                reader.readAsDataURL(file);
                                e.target.value = '';
                              }}
                            />
                          </>
                        )}
                        <div style={{ minWidth: 0 }}>
                          <h1 className="own-mgr-greeting-title">
                            {greeting}, {mgrFirstName}
                          </h1>
                          <p className="own-mgr-greeting-sub">{formattedToday}</p>
                        </div>
                      </div>
                      <div className="own-d-head-icons">
                        <button
                          type="button"
                          className="own-greet-icon-btn"
                          onClick={() => {
                            setInboxInitialSection('notices');
                            setShowInbox(true);
                          }}
                          aria-label="Announcements"
                          title="Announcements"
                        >
                          <Megaphone size={18} />
                        </button>
                        <button
                          type="button"
                          className="own-greet-icon-btn own-inbox-top-btn"
                          onClick={() => {
                            setInboxInitialSection(pendingLeaveCount > 0 && openQueryCount === 0 ? 'leave' : 'queries');
                            setShowInbox(true);
                          }}
                          aria-label="Open Inbox"
                          title="Inbox & Leave requests"
                        >
                          <Inbox size={18} />
                          {inboxBadge > 0 && <span className="own-greet-badge w-num">{inboxBadge}</span>}
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="own-greet-report-btn"
                      onClick={() => setShowReports(true)}
                    >
                      <BarChart3 size={15} strokeWidth={2.4} />
                      <span>Reports</span>
                    </button>
                  </section>

                  <PwaInstallBanner compact />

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

                  {/* Multi-Outlet Cards (shown when manager has 2+ assigned outlets) */}
                  {mgrOutletScorecards.length > 1 && (
                    <section className="own-d-section">
                      <div className="own-d-sec-head">
                        <h2 className="own-d-sec-title">Outlets</h2>
                      </div>
                      <div className="own-d-outlet-stack">
                        {mgrOutletScorecards.map((card, idx) => {
                          const tone = ['orange', 'blue', 'white'][idx % 3];
                          const isExpanded = expandedOutletId === card.outlet.id;
                          return (
                            <div
                              key={card.outlet.id}
                              className={`own-d-outlet-card is-${tone} ${isExpanded ? 'expanded' : ''}`}
                              style={{ cursor: 'pointer' }}
                              role="button"
                              tabIndex={0}
                              onClick={() => {
                                handleSelectOutlet(card.outlet.id);
                                switchTab('tasks');
                              }}
                              aria-label={`View tasks for ${card.outlet.name}`}
                            >
                              <div className="own-d-outlet-top">
                                <div style={{ minWidth: 0 }}>
                                  <div className="own-d-outlet-title">{card.outlet.name}</div>
                                  {isExpanded && (
                                    <div className="own-d-outlet-desc w-num">
                                      {card.presentCount}/{card.staffCount} in · {card.taskPct}% tasks
                                    </div>
                                  )}
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                  {!isExpanded && (
                                    <span className="own-d-outlet-collapsed-pct w-num">
                                      {card.taskPct}%
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    className="own-d-chev-circle"
                                    style={{ border: 0, cursor: 'pointer', color: 'inherit' }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setExpandedOutletId((prev) =>
                                        prev === card.outlet.id ? null : card.outlet.id
                                      );
                                    }}
                                    aria-label={isExpanded ? 'Collapse checkpoints' : 'Expand checkpoints'}
                                  >
                                    {isExpanded ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
                                  </button>
                                </div>
                              </div>
                              {isExpanded && (
                                <>
                                  <div className="own-d-levels-label">Today at a glance:</div>
                                  <div className="own-d-levels-row">
                                    {card.milestones.map((m) => (
                                      <div
                                        key={m.num}
                                        className={`own-d-level-bar is-meter ${m.done ? 'done' : ''} ${m.alert ? 'is-alert' : ''}`}
                                        title={`${m.label}: ${m.value}`}
                                      >
                                        <span
                                          className="own-d-level-fill"
                                          style={{ height: `${Math.max(12, Math.min(100, m.fillPct))}%` }}
                                          aria-hidden="true"
                                        />
                                        <span className="own-d-level-val w-num">
                                          {m.done && (m.num === '04' || m.num === '05' || m.num === '06') ? (
                                            <Check size={14} strokeWidth={3} />
                                          ) : (
                                            m.value
                                          )}
                                        </span>
                                        <span className="own-d-level-num">{m.label}</span>
                                      </div>
                                    ))}
                                  </div>
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* On-time Progress Bar */}
                  <div className="own-d-fillbars">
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

                  {/* Tasks to Review (solid department colors) */}
                  <section className="own-review-section">
                    <div className="own-d-section-head">
                      <h2 className="own-d-section-title">
                        Tasks to review{pendingReviewItems.length > 0 ? ` (${pendingReviewItems.length})` : ''}
                      </h2>
                    </div>
                    {pendingReviewItems.length === 0 ? (
                      <div className="own-review-empty">
                        <span>All submitted tasks are reviewed</span>
                        <Check size={16} color="#16a34a" strokeWidth={3} />
                      </div>
                    ) : (
                      <div className="own-review-stack">
                        {pendingReviewItems.map((item) => {
                          const deptColor = getDepartmentColor(item.department);
                          const timeStr = item.submittedAt
                            ? new Date(item.submittedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
                            : '';
                          return (
                            <button
                              key={item.id}
                              type="button"
                              className="own-review-card"
                              style={{ background: deptColor.accent }}
                              onClick={(e) => {
                                if (homeReviewCloseTimerRef.current) {
                                  window.clearTimeout(homeReviewCloseTimerRef.current);
                                  homeReviewCloseTimerRef.current = null;
                                }
                                setHomeReviewOrigin(getOrigin(e));
                                setHomeReviewClosing(false);
                                setHomeReviewing({
                                  id: item.id,
                                  sop: item.sop,
                                  worker: item.worker,
                                  department: item.department,
                                  completion: item.completion,
                                  review: getCompletionReview(item.completion),
                                  handedOverFrom: null,
                                });
                              }}
                            >
                              <div className="own-review-main">
                                <div className="own-review-title">{item.sop.title}</div>
                                <div className="own-review-meta w-num">
                                  <span>{item.worker.full_name}</span>
                                  <span>· {item.department}</span>
                                  {timeStr ? <span>· {timeStr}</span> : null}
                                </div>
                              </div>
                              <span className="own-review-cta">
                                <Eye size={13} />
                                <span>Review</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </section>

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
                  sops={visibleTodaySops}
                  workers={visibleActiveWorkers}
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
                  workers={visibleActiveWorkers}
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
                  restaurantId={profile.restaurant_id}
                  managerId={profile.id}
                  onReviewed={() => {
                    loadCompletions();
                    loadNotices();
                  }}
                />
              )}
              {tab === 'team' && !showTeamLogs && (
                <WorkersManager
                  workers={visibleWorkers}
                  sops={visibleSops}
                  completions={completions}
                  attendanceLogs={attendanceLogs}
                  leaves={leaves}
                  handovers={handovers}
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
      {homeReviewing && (
        <CompletionViewer
          viewing={homeReviewing}
          restaurantId={profile.restaurant_id}
          managerId={profile.id}
          origin={homeReviewOrigin}
          closing={homeReviewClosing}
          onClose={() => {
            if (homeReviewClosing) return;
            setHomeReviewClosing(true);
            homeReviewCloseTimerRef.current = window.setTimeout(() => {
              setHomeReviewing(null);
              setHomeReviewClosing(false);
              homeReviewCloseTimerRef.current = null;
            }, 220);
          }}
          onReviewed={() => {
            loadCompletions();
            loadNotices();
            setHomeReviewClosing(true);
            homeReviewCloseTimerRef.current = window.setTimeout(() => {
              setHomeReviewing(null);
              setHomeReviewClosing(false);
              homeReviewCloseTimerRef.current = null;
            }, 220);
          }}
          onOpenPhoto={(url) => setHomeActivePhoto(url)}
        />
      )}

      {homeActivePhoto && (
        <PhotoLightboxModal url={homeActivePhoto} onClose={() => setHomeActivePhoto(null)} />
      )}
    </div>
  );
}