import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  LayoutGrid,
  BarChart3,
  Building2,
  ClipboardCheck,
  LogOut,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Check,
  Plus,
  X,
  AlertTriangle,
  MessageSquare,
  Clock,
  Megaphone,
  Inbox,
  Download,
  FileSpreadsheet,
  FileText,
  Trash2,
  ShieldCheck,
  XCircle,
  Edit3,
  ScrollText,
  ArrowUpRight,
  ThumbsUp,
  Award,
  Smile,
} from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { supabase } from '../lib/supabase.js';
import { todayKey, dayKeyFor, uid } from '../lib/api.js';
import { isRecipeSop } from '../lib/recipes.js';
import {
  listOutlets,
  getEntityOutletId,
  matchesOutletFilter,
  OUTLETS_CHANGED_EVENT,
} from '../lib/outlets.js';
import {
  getManagerOutletIds,
  isManagerSop,
  tagSopTargetRole,
  createManagerAccount,
  updateManagerProfile,
  removeManagerProfile,
  MANAGERS_CHANGED_EVENT,
} from '../lib/managers.js';
import { listAttendanceLogs, formatDurationMinutes, ATTENDANCE_CHANGED_EVENT } from '../lib/attendance.js';
import { listRestaurantQueries, QUERIES_CHANGED_EVENT } from '../lib/queries.js';
import { listRestaurantNotices, NOTICES_CHANGED_EVENT } from '../lib/notices.js';
import { listTaskHandovers, formatDateRangeShort, HANDOVERS_CHANGED_EVENT } from '../lib/handovers.js';
import {
  listLeaveRequests,
  approveLeaveRequest,
  rejectLeaveRequest,
  isWorkerOnApprovedLeave,
  LEAVES_CHANGED_EVENT,
} from '../lib/leaves.js';
import {
  isTaskOverdue,
  getSopDueTime,
  formatDueTime,
  saveSopDueTimeFallback,
  isMissingDueTimeColumnError,
} from '../lib/dueTime.js';
import {
  getCompletionReview,
  approveCompletion,
  rejectCompletion,
  REVIEW_CHANGED_EVENT,
} from '../lib/reviews.js';
import { applyThemeColor } from '../lib/themeColor.js';
import { saveSopMetaFallback } from '../lib/sopEngine.js';
import { getWorkerShift, evaluateShiftAttendance } from '../lib/shifts.js';
import ManagerView from './ManagerView.jsx';
import OutletsModal from '../components/OutletsModal.jsx';
import { NoticesSection } from '../components/ManagerNotices.jsx';
import ReportsPage from '../components/ReportsPage.jsx';
import StaffLogsPage from '../components/StaffLogsPage.jsx';
import { buildMonthlyReportData, exportReportExcel, exportReportPdf } from '../lib/reports.js';

const OWNER_LOGO_KEY_PREFIX = 'sop_fast_brand_logo_v1_';

const NAV_ITEMS = [
  { id: 'overview', label: 'Home', icon: LayoutGrid },
  { id: 'stats', label: 'Stats', icon: BarChart3 },
  { id: 'outlets', label: 'Outlets', icon: Building2 },
  { id: 'tasks', label: 'Tasks', icon: ClipboardCheck },
];

const CARD_TONES = ['orange', 'blue', 'white'];

function readSavedBrandLogo(restaurantId) {
  if (!restaurantId) return '';
  try {
    return localStorage.getItem(`${OWNER_LOGO_KEY_PREFIX}${restaurantId}`) || '';
  } catch {
    return '';
  }
}

function saveBrandLogoLocal(restaurantId, dataUrl) {
  if (!restaurantId) return;
  try {
    if (dataUrl) localStorage.setItem(`${OWNER_LOGO_KEY_PREFIX}${restaurantId}`, dataUrl);
    else localStorage.removeItem(`${OWNER_LOGO_KEY_PREFIX}${restaurantId}`);
  } catch {
    // ignore storage quota errors
  }
}

export default function OwnerView() {
  const { profile, signOut } = useAuth();
  const [tab, setTab] = useState('overview'); // 'overview' | 'stats' | 'outlets' | 'tasks'
  const [outletsSubTab, setOutletsSubTab] = useState('managers'); // 'managers' | 'outlets' | 'broadcast'
  const [tasksSubTab, setTasksSubTab] = useState('checklists'); // 'checklists' | 'review'
  const [statsChartMode, setStatsChartMode] = useState('hourly'); // 'hourly' | 'outlets'
  const [expandedOutletId, setExpandedOutletId] = useState(null);
  const [showDeepReport, setShowDeepReport] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [showInbox, setShowInbox] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [exportNotice, setExportNotice] = useState(null);

  const [restaurant, setRestaurant] = useState(null);
  const [brandLogo, setBrandLogo] = useState(() => readSavedBrandLogo(profile.restaurant_id));
  const [outlets, setOutlets] = useState([]);
  const [selectedOutletId, setSelectedOutletId] = useState('all');
  const [drillOutletId, setDrillOutletId] = useState(null);

  const [allProfiles, setAllProfiles] = useState([]);
  const [sops, setSops] = useState([]);
  const [completions, setCompletions] = useState([]);
  const [attendanceLogs, setAttendanceLogs] = useState([]);
  const [queries, setQueries] = useState([]);
  const [notices, setNotices] = useState([]);
  const [noticeAcks, setNoticeAcks] = useState([]);
  const [handovers, setHandovers] = useState([]);
  const [leaves, setLeaves] = useState([]);

  const [showOutletsModal, setShowOutletsModal] = useState(false);
  const [showBroadcastModal, setShowBroadcastModal] = useState(false);

  // Manager create/edit modal state
  const [showManagerModal, setShowManagerModal] = useState(false);
  const [editingManager, setEditingManager] = useState(null);
  const [mgrName, setMgrName] = useState('');
  const [mgrPhone, setMgrPhone] = useState('');
  const [mgrPassword, setMgrPassword] = useState('');
  const [mgrTitle, setMgrTitle] = useState('Outlet Manager');
  const [mgrOutletIds, setMgrOutletIds] = useState([]);
  const [mgrBusy, setMgrBusy] = useState(false);
  const [mgrError, setMgrError] = useState('');
  const [confirmRemoveMgrId, setConfirmRemoveMgrId] = useState(null);

  // Manager SOP builder modal state
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskType, setTaskType] = useState('recurring');
  const [taskDueTime, setTaskDueTime] = useState('11:00');
  const [taskAssignedIds, setTaskAssignedIds] = useState([]);
  const [taskSteps, setTaskSteps] = useState([{ id: uid(), text: '', requirePhoto: false }]);
  const [taskBusy, setTaskBusy] = useState(false);
  const [taskError, setTaskError] = useState('');

  // Manager submission review state
  const [reviewingItem, setReviewingItem] = useState(null);
  const [redoReason, setRedoReason] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  // Manager leave rejection state
  const [rejectingLeaveId, setRejectingLeaveId] = useState(null);
  const [leaveRejectReason, setLeaveRejectReason] = useState('');
  const [leaveBusyId, setLeaveBusyId] = useState(null);

  const exportMenuRef = useRef(null);
  const logoInputRef = useRef(null);
  const today = todayKey();

  useEffect(() => {
    applyThemeColor('#ffffff');
  }, [tab]);

  useEffect(() => {
    if (!showExportMenu) return undefined;
    const onPointerDown = (e) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target)) {
        setShowExportMenu(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
    };
  }, [showExportMenu]);

  useEffect(() => {
    if (!exportNotice) return undefined;
    const t = window.setTimeout(() => setExportNotice(null), 3200);
    return () => window.clearTimeout(t);
  }, [exportNotice]);

  const loadRestaurant = useCallback(async () => {
    const { data } = await supabase
      .from('restaurants')
      .select('*')
      .eq('id', profile.restaurant_id)
      .single();
    if (data) {
      setRestaurant(data);
      const dbLogo = data.logo_url || data.logo || '';
      if (dbLogo) setBrandLogo(dbLogo);
    }
  }, [profile.restaurant_id]);

  const loadOutlets = useCallback(async () => {
    const { data } = await listOutlets(profile.restaurant_id, restaurant?.name || 'Main Outlet');
    const list = data || [];
    setOutlets(list);
    setExpandedOutletId((prev) => prev || list[0]?.id || null);
  }, [profile.restaurant_id, restaurant?.name]);

  const loadProfiles = useCallback(async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('restaurant_id', profile.restaurant_id)
      .order('created_at', { ascending: false });
    if (error) {
      console.error('[OwnerView] Failed to load profiles:', error);
      return;
    }
    setAllProfiles(data || []);
  }, [profile.restaurant_id]);

  const loadSops = useCallback(async () => {
    const { data } = await supabase
      .from('sops')
      .select('*, sop_assignments(worker_id)')
      .eq('restaurant_id', profile.restaurant_id)
      .eq('archived', false)
      .order('created_at', { ascending: false });
    const flat = (data || [])
      .filter((s) => !isRecipeSop(s))
      .map((s) => ({
        ...s,
        assigned_to: (s.sop_assignments || []).map((a) => a.worker_id),
      }));
    setSops(flat);
  }, [profile.restaurant_id]);

  const loadCompletions = useCallback(async () => {
    const { data } = await supabase
      .from('completions')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(800);
    setCompletions(data || []);
  }, []);

  const loadAttendance = useCallback(async () => {
    const { data } = await listAttendanceLogs({ restaurantId: profile.restaurant_id });
    setAttendanceLogs(data || []);
  }, [profile.restaurant_id]);

  const loadQueries = useCallback(async () => {
    const { data } = await listRestaurantQueries(profile.restaurant_id);
    setQueries(data || []);
  }, [profile.restaurant_id]);

  const loadNotices = useCallback(async () => {
    const { notices: nList, acks: aList } = await listRestaurantNotices(profile.restaurant_id);
    setNotices(nList || []);
    setNoticeAcks(aList || []);
  }, [profile.restaurant_id]);

  const loadHandovers = useCallback(async () => {
    const { data } = await listTaskHandovers({ restaurantId: profile.restaurant_id });
    setHandovers(data || []);
  }, [profile.restaurant_id]);

  const loadLeaves = useCallback(async () => {
    const { data } = await listLeaveRequests({ restaurantId: profile.restaurant_id });
    setLeaves(data || []);
  }, [profile.restaurant_id]);

  useEffect(() => {
    loadRestaurant();
    loadProfiles();
    loadSops();
    loadCompletions();
    loadAttendance();
    loadQueries();
    loadNotices();
    loadHandovers();
    loadLeaves();
  }, [
    loadRestaurant,
    loadProfiles,
    loadSops,
    loadCompletions,
    loadAttendance,
    loadQueries,
    loadNotices,
    loadHandovers,
    loadLeaves,
  ]);

  useEffect(() => {
    loadOutlets();
  }, [restaurant?.name, loadOutlets]);

  // Realtime + local event refresh
  useEffect(() => {
    const refreshAll = () => {
      loadOutlets();
      loadProfiles();
      loadSops();
      loadCompletions();
      loadAttendance();
      loadQueries();
      loadNotices();
      loadHandovers();
      loadLeaves();
    };
    const channel = supabase
      .channel(`owner-sync-${profile.restaurant_id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'completions' }, loadCompletions)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance_logs' }, loadAttendance)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'queries' }, loadQueries)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'leave_requests' }, loadLeaves)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_handovers' }, loadHandovers)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, loadProfiles)
      .subscribe();

    window.addEventListener(OUTLETS_CHANGED_EVENT, loadOutlets);
    window.addEventListener(MANAGERS_CHANGED_EVENT, loadProfiles);
    window.addEventListener(ATTENDANCE_CHANGED_EVENT, loadAttendance);
    window.addEventListener(QUERIES_CHANGED_EVENT, loadQueries);
    window.addEventListener(NOTICES_CHANGED_EVENT, loadNotices);
    window.addEventListener(HANDOVERS_CHANGED_EVENT, loadHandovers);
    window.addEventListener(LEAVES_CHANGED_EVENT, loadLeaves);
    window.addEventListener(REVIEW_CHANGED_EVENT, loadCompletions);
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshAll();
    }, 30000);

    return () => {
      window.clearInterval(poll);
      supabase.removeChannel(channel);
      window.removeEventListener(OUTLETS_CHANGED_EVENT, loadOutlets);
      window.removeEventListener(MANAGERS_CHANGED_EVENT, loadProfiles);
      window.removeEventListener(ATTENDANCE_CHANGED_EVENT, loadAttendance);
      window.removeEventListener(QUERIES_CHANGED_EVENT, loadQueries);
      window.removeEventListener(NOTICES_CHANGED_EVENT, loadNotices);
      window.removeEventListener(HANDOVERS_CHANGED_EVENT, loadHandovers);
      window.removeEventListener(LEAVES_CHANGED_EVENT, loadLeaves);
      window.removeEventListener(REVIEW_CHANGED_EVENT, loadCompletions);
    };
  }, [
    profile.restaurant_id,
    loadOutlets,
    loadProfiles,
    loadSops,
    loadCompletions,
    loadAttendance,
    loadQueries,
    loadNotices,
    loadHandovers,
    loadLeaves,
  ]);

  const handleUploadBrandLogo = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      setBrandLogo(dataUrl);
      saveBrandLogoLocal(profile.restaurant_id, dataUrl);
      // Best-effort sync to restaurants table if logo_url exists
      try {
        await supabase
          .from('restaurants')
          .update({ logo_url: dataUrl })
          .eq('id', profile.restaurant_id);
      } catch {
        // gracefully keep local copy
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const primaryOutletId = outlets[0]?.id || null;
  const workers = useMemo(() => allProfiles.filter((p) => p.role === 'worker'), [allProfiles]);
  const managers = useMemo(() => allProfiles.filter((p) => p.role === 'manager'), [allProfiles]);
  const managerIdSet = useMemo(() => new Set(managers.map((m) => m.id)), [managers]);

  const managerSops = useMemo(
    () => sops.filter((s) => isManagerSop(s, managers)),
    [sops, managers]
  );
  const staffSops = useMemo(
    () => sops.filter((s) => !isManagerSop(s, managers)),
    [sops, managers]
  );

  const scopedWorkers = useMemo(
    () => workers.filter((w) => matchesOutletFilter('worker', w, selectedOutletId, primaryOutletId)),
    [workers, selectedOutletId, primaryOutletId]
  );
  const scopedStaffSops = useMemo(
    () => staffSops.filter((s) => matchesOutletFilter('sop', s, selectedOutletId, primaryOutletId)),
    [staffSops, selectedOutletId, primaryOutletId]
  );
  const selectedOutlet = useMemo(
    () => (selectedOutletId === 'all' ? null : outlets.find((o) => o.id === selectedOutletId) || null),
    [outlets, selectedOutletId]
  );

  const todayLogsByUser = useMemo(() => {
    const map = new Map();
    attendanceLogs.forEach((l) => {
      if (l.day_key === today && l.worker_id) {
        if (!map.has(l.worker_id)) map.set(l.worker_id, l);
      }
    });
    return map;
  }, [attendanceLogs, today]);

  // Compute per-outlet scorecards with 6 milestone checks for the visual level strip
  const outletScorecards = useMemo(() => {
    return outlets.map((outlet) => {
      const oWorkers = workers.filter((w) => getEntityOutletId('worker', w, primaryOutletId) === outlet.id);
      const oWorkerIds = new Set(oWorkers.map((w) => w.id));
      const oSops = staffSops.filter((s) => getEntityOutletId('sop', s, primaryOutletId) === outlet.id);
      const oManagers = managers.filter((m) => {
        const assigned = getManagerOutletIds(m);
        return assigned.length === 0 || assigned.includes(outlet.id);
      });

      let presentCount = 0;
      let onLeaveCount = 0;
      let absentCount = 0;
      let onTimeCount = 0;
      let lateCount = 0;
      let overtimeMinutes = 0;

      oWorkers.forEach((w) => {
        const log = todayLogsByUser.get(w.id);
        if (log) {
          presentCount += 1;
          const shift = getWorkerShift(w);
          const timing = evaluateShiftAttendance({ log, shift, dayKey: today });
          if (timing?.isLateCheckIn) lateCount += 1;
          else onTimeCount += 1;
          if (timing?.overtimeMinutes > 0) overtimeMinutes += timing.overtimeMinutes;
        } else if (isWorkerOnApprovedLeave(leaves, w.id, today)) {
          onLeaveCount += 1;
        } else {
          absentCount += 1;
        }
      });

      let totalAssigned = 0;
      let doneTasks = 0;
      let pendingReviewTasks = 0;
      let delayedTasks = 0;
      let redoTasks = 0;

      oSops.forEach((sop) => {
        const dKey = dayKeyFor(sop.type);
        const assignees = (sop.assigned_to || []).filter((id) => oWorkerIds.has(id));
        assignees.forEach((wId) => {
          totalAssigned += 1;
          const c = completions.find((x) => x.sop_id === sop.id && x.worker_id === wId && x.day_key === dKey);
          const rev = c ? getCompletionReview(c) : null;
          if (rev?.status === 'rejected') {
            redoTasks += 1;
          } else if (c?.completed_at) {
            doneTasks += 1;
            if (rev?.status !== 'approved') pendingReviewTasks += 1;
          } else if (isTaskOverdue(sop, c)) {
            delayedTasks += 1;
          }
        });
      });

      const openIssues = queries.filter((q) => q.status === 'open' && oWorkerIds.has(q.worker_id)).length;
      const pendingLeaves = leaves.filter((lv) => lv.status === 'pending' && oWorkerIds.has(lv.worker_id)).length;

      const scheduledCount = Math.max(0, oWorkers.length - onLeaveCount);
      const attendancePct = scheduledCount
        ? Math.round((presentCount / scheduledCount) * 100)
        : oWorkers.length > 0 && onLeaveCount === oWorkers.length
        ? 100
        : 0;
      const onTimePct = presentCount ? Math.round((onTimeCount / presentCount) * 100) : 0;
      const taskPct = totalAssigned ? Math.round((doneTasks / totalAssigned) * 100) : 0;
      const score = Math.round(attendancePct * 0.35 + taskPct * 0.45 + onTimePct * 0.2);

      // 6 plain-English live workflow bars anyone can understand in 1 second
      const milestones = [
        {
          num: '01',
          label: 'Staff',
          value: onLeaveCount > 0 ? `${presentCount}/${scheduledCount} (${onLeaveCount}L)` : `${presentCount}/${oWorkers.length}`,
          fillPct: scheduledCount ? attendancePct : 0,
          done: presentCount > 0 && attendancePct >= 80,
          alert: scheduledCount > 0 && presentCount === 0,
        },
        {
          num: '02',
          label: 'On time',
          value: `${onTimePct}%`,
          fillPct: presentCount ? onTimePct : 0,
          done: presentCount > 0 && lateCount === 0,
          alert: lateCount > 0,
        },
        {
          num: '03',
          label: 'Done',
          value: `${doneTasks}/${totalAssigned}`,
          fillPct: totalAssigned ? taskPct : 0,
          done: totalAssigned > 0 && taskPct === 100,
          alert: false,
        },
        {
          num: '04',
          label: 'Review',
          value: String(pendingReviewTasks),
          fillPct: pendingReviewTasks === 0 ? 100 : Math.max(24, 100 - pendingReviewTasks * 20),
          done: pendingReviewTasks === 0,
          alert: pendingReviewTasks > 0,
        },
        {
          num: '05',
          label: 'Late',
          value: String(delayedTasks),
          fillPct: delayedTasks === 0 ? 100 : Math.max(24, 100 - delayedTasks * 25),
          done: delayedTasks === 0,
          alert: delayedTasks > 0,
        },
        {
          num: '06',
          label: 'Issues',
          value: String(openIssues),
          fillPct: openIssues === 0 ? 100 : Math.max(24, 100 - openIssues * 25),
          done: openIssues === 0,
          alert: openIssues > 0,
        },
      ];

      return {
        outlet,
        staffCount: oWorkers.length,
        presentCount,
        onLeaveCount,
        absentCount,
        lateCount,
        attendancePct,
        onTimePct,
        totalAssigned,
        doneTasks,
        taskPct,
        delayedTasks,
        redoTasks,
        overtimeMinutes,
        openIssues,
        pendingLeaves,
        managers: oManagers,
        score,
        milestones,
      };
    });
  }, [outlets, workers, managers, staffSops, completions, queries, leaves, primaryOutletId, todayLogsByUser, today]);

  const execKpis = useMemo(() => {
    const cards =
      selectedOutletId === 'all'
        ? outletScorecards
        : outletScorecards.filter((c) => c.outlet.id === selectedOutletId);

    const staffTotal = cards.reduce((s, c) => s + c.staffCount, 0);
    const presentTotal = cards.reduce((s, c) => s + c.presentCount, 0);
    const onLeaveTotal = cards.reduce((s, c) => s + (c.onLeaveCount || 0), 0);
    const absentTotal = cards.reduce((s, c) => s + (c.absentCount || 0), 0);
    const scheduledTotal = Math.max(0, staffTotal - onLeaveTotal);
    const lateTotal = cards.reduce((s, c) => s + c.lateCount, 0);
    const onTimeTotal = Math.max(0, presentTotal - lateTotal);
    const assignedTotal = cards.reduce((s, c) => s + c.totalAssigned, 0);
    const doneTotal = cards.reduce((s, c) => s + c.doneTasks, 0);
    const delayedTotal = cards.reduce((s, c) => s + c.delayedTasks, 0);
    const redoTotal = cards.reduce((s, c) => s + c.redoTasks, 0);
    const overtimeMins = cards.reduce((s, c) => s + c.overtimeMinutes, 0);
    const openIssues = cards.reduce((s, c) => s + c.openIssues, 0);
    const totalQueries = queries.length;
    const resolvedQueries = queries.filter((q) => q.status !== 'open').length;
    const resolvedPct = totalQueries ? Math.round((resolvedQueries / totalQueries) * 100) : 100;
    const pendingLeavesAll = leaves.filter((lv) => lv.status === 'pending').length;

    return {
      staffTotal,
      presentTotal,
      onLeaveTotal,
      absentTotal,
      lateTotal,
      attendancePct: scheduledTotal
        ? Math.round((presentTotal / scheduledTotal) * 100)
        : staffTotal > 0 && onLeaveTotal === staffTotal
        ? 100
        : 0,
      onTimePct: presentTotal ? Math.round((onTimeTotal / presentTotal) * 100) : 0,
      taskPct: assignedTotal ? Math.round((doneTotal / assignedTotal) * 100) : 0,
      doneTotal,
      assignedTotal,
      delayedTotal,
      redoTotal,
      overtimeMins,
      openIssues,
      resolvedPct,
      pendingLeavesAll,
    };
  }, [outletScorecards, selectedOutletId, leaves, queries]);

  // Manager checklists completion rate
  const managerReviewItems = useMemo(() => {
    const items = [];
    managerSops.forEach((sop) => {
      const dKey = dayKeyFor(sop.type);
      (sop.assigned_to || []).forEach((mgrId) => {
        const mgr = managers.find((m) => m.id === mgrId);
        if (!mgr) return;
        const c = completions.find((x) => x.sop_id === sop.id && x.worker_id === mgrId && x.day_key === dKey);
        if (!c?.completed_at) return;
        const rev = getCompletionReview(c);
        items.push({ sop, manager: mgr, completion: c, review: rev });
      });
    });
    return items.sort((a, b) => {
      const rank = (r) => (r?.status === 'approved' ? 2 : r?.status === 'rejected' ? 1 : 0);
      return rank(a.review) - rank(b.review);
    });
  }, [managerSops, managers, completions]);

  const managerTaskPct = useMemo(() => {
    let total = 0;
    let done = 0;
    managerSops.forEach((sop) => {
      const dKey = dayKeyFor(sop.type);
      (sop.assigned_to || []).forEach((mgrId) => {
        total += 1;
        const c = completions.find((x) => x.sop_id === sop.id && x.worker_id === mgrId && x.day_key === dKey);
        if (c?.completed_at) done += 1;
      });
    });
    return total ? Math.round((done / total) * 100) : 0;
  }, [managerSops, completions]);

  const pendingManagerReviews = managerReviewItems.filter(
    (i) => i.review?.status !== 'approved' && i.review?.status !== 'rejected'
  ).length;
  const managerLeaveRequests = useMemo(
    () => leaves.filter((lv) => managerIdSet.has(lv.worker_id)),
    [leaves, managerIdSet]
  );
  const pendingManagerLeaves = managerLeaveRequests.filter((lv) => lv.status === 'pending').length;

  const handleExportStats = (format) => {
    setShowExportMenu(false);
    try {
      const now = new Date();
      const reportData = buildMonthlyReportData({
        year: now.getFullYear(),
        month: now.getMonth(),
        workers: scopedWorkers,
        sops: scopedStaffSops,
        completions,
        attendanceLogs,
        queries,
        leaves,
        departmentFilter: 'All',
      });
      const opts = {
        orgName: restaurant?.name || 'Your Brand',
        outletName: selectedOutlet?.name || 'All Outlets',
      };
      if (format === 'excel') {
        exportReportExcel(reportData, opts);
        setExportNotice({ type: 'ok', text: `Excel exported · ${reportData.monthLabel}` });
      } else {
        exportReportPdf(reportData, opts);
        setExportNotice({ type: 'ok', text: `PDF exported · ${reportData.monthLabel}` });
      }
    } catch (err) {
      setExportNotice({ type: 'err', text: err?.message || 'Could not export report.' });
    }
  };

  // Hourly activity bars for the iconic Statistics Flame Orange vertical bar chart
  const hourlyBars = useMemo(() => {
    const buckets = [
      { label: '8 AM', hour: 8, count: 0 },
      { label: '10 AM', hour: 10, count: 0 },
      { label: '12 PM', hour: 12, count: 0 },
      { label: '2 PM', hour: 14, count: 0 },
      { label: '4 PM', hour: 16, count: 0 },
      { label: '6 PM', hour: 18, count: 0 },
    ];
    const allowedIds = new Set(scopedWorkers.map((w) => w.id));
    const bump = (iso) => {
      if (!iso) return;
      const h = new Date(iso).getHours();
      let best = buckets[0];
      let minDiff = Infinity;
      buckets.forEach((b) => {
        const diff = Math.abs(h - b.hour);
        if (diff < minDiff) {
          minDiff = diff;
          best = b;
        }
      });
      if (best) best.count += 1;
    };
    attendanceLogs.forEach((l) => {
      if (l.day_key === today && allowedIds.has(l.worker_id)) bump(l.checked_in_at);
    });
    completions.forEach((c) => {
      if (c.day_key === today && c.completed_at && allowedIds.has(c.worker_id)) bump(c.completed_at);
    });
    const maxCount = Math.max(1, ...buckets.map((b) => b.count));
    return buckets.map((b) => ({
      ...b,
      pct: b.count > 0 ? Math.max(22, Math.round((b.count / maxCount) * 100)) : 12,
      isPeak: b.count > 0 && b.count === maxCount,
    }));
  }, [attendanceLogs, completions, scopedWorkers, today]);

  const outletChartBars = useMemo(() => {
    const maxScore = Math.max(1, ...outletScorecards.map((c) => c.score));
    return outletScorecards.slice(0, 6).map((c) => ({
      label: c.outlet.name.split(' ')[0].slice(0, 7),
      count: c.score,
      unit: '%',
      pct: c.score > 0 ? Math.max(20, Math.round((c.score / maxScore) * 100)) : 12,
      isPeak: c.score > 0 && c.score === maxScore,
      outletId: c.outlet.id,
    }));
  }, [outletScorecards]);

  const activeBars = statsChartMode === 'hourly' ? hourlyBars : outletChartBars;

  // Smart improvement insights (styled as attractive Needs Attention cards)
  const smartInsights = useMemo(() => {
    const list = [];
    if (outletScorecards.length >= 2) {
      const sorted = [...outletScorecards].sort((a, b) => b.score - a.score);
      const low = sorted[sorted.length - 1];
      if (low && (low.delayedTasks > 0 || low.lateCount > 0 || low.taskPct < 60)) {
        list.push({
          tone: 'orange',
          iconKey: 'alert',
          title: low.outlet.name,
          detail: `${low.delayedTasks} delayed · ${low.lateCount} late check-ins`,
          badge: `${low.taskPct}%`,
          outletId: low.outlet.id,
        });
      }
    }
    if (execKpis.lateTotal > 0 && outletScorecards.length < 2) {
      list.push({
        tone: 'orange',
        iconKey: 'clock',
        title: 'Late check-ins',
        detail: `${execKpis.lateTotal} staff arrived past shift time`,
        badge: String(execKpis.lateTotal),
      });
    }
    if (pendingManagerReviews > 0) {
      list.push({
        tone: 'blue',
        iconKey: 'review',
        title: 'Manager checklists',
        detail: 'Submitted and waiting for your approval',
        badge: String(pendingManagerReviews),
        actionTab: 'tasks',
        actionSub: 'review',
      });
    }
    if (pendingManagerLeaves > 0) {
      list.push({
        tone: 'orange',
        iconKey: 'leave',
        title: 'Leave requests',
        detail: 'Manager leave waiting for review',
        badge: String(pendingManagerLeaves),
        openInbox: true,
      });
    }
    if (execKpis.overtimeMins > 0) {
      list.push({
        tone: 'light',
        iconKey: 'clock',
        title: 'Overtime today',
        detail: 'Total extra shift duration logged',
        badge: formatDurationMinutes(execKpis.overtimeMins),
      });
    }
    if (list.length === 0) {
      list.push({
        tone: 'blue',
        iconKey: 'ok',
        title: 'All outlets on track',
        detail: 'No overdue tasks, issues, or pending leave',
        badge: 'Good',
      });
    }
    return list;
  }, [outletScorecards, execKpis, pendingManagerReviews, pendingManagerLeaves]);

  // If owner drilled into a specific outlet, render full ManagerView with clean back bar
  if (drillOutletId) {
    return (
      <ManagerView
        ownerOutletOverride={drillOutletId}
        onBackToOwner={() => setDrillOutletId(null)}
      />
    );
  }

  // Manager modal handlers
  const openAddManager = () => {
    setEditingManager(null);
    setMgrName('');
    setMgrPhone('');
    setMgrPassword('');
    setMgrTitle('Outlet Manager');
    setMgrOutletIds(selectedOutletId !== 'all' ? [selectedOutletId] : outlets.map((o) => o.id));
    setMgrError('');
    setShowManagerModal(true);
  };

  const openEditManager = (mgr) => {
    setEditingManager(mgr);
    setMgrName(mgr.full_name || '');
    setMgrPhone(mgr.phone || '');
    setMgrPassword('');
    setMgrTitle(mgr.worker_role || 'Outlet Manager');
    setMgrOutletIds(getManagerOutletIds(mgr));
    setMgrError('');
    setShowManagerModal(true);
  };

  const handleSaveManager = async (e) => {
    e.preventDefault();
    setMgrBusy(true);
    setMgrError('');
    if (editingManager) {
      const { error } = await updateManagerProfile({
        managerId: editingManager.id,
        fullName: mgrName,
        title: mgrTitle,
        assignedOutletIds: mgrOutletIds,
      });
      setMgrBusy(false);
      if (error) {
        setMgrError(error.message || 'Could not update manager.');
        return;
      }
    } else {
      const { data: createdMgr, error } = await createManagerAccount({
        restaurantId: profile.restaurant_id,
        name: mgrName,
        phone: mgrPhone,
        password: mgrPassword,
        title: mgrTitle,
        assignedOutletIds: mgrOutletIds,
      });
      setMgrBusy(false);
      if (error) {
        setMgrError(error.message || 'Could not create manager account.');
        return;
      }
      if (createdMgr?.id) {
        setAllProfiles((prev) => [
          createdMgr,
          ...prev.filter((p) => p.id !== createdMgr.id),
        ]);
      }
    }
    setShowManagerModal(false);
    loadProfiles();
  };

  const handleRemoveManager = async (mgrId) => {
    await removeManagerProfile(mgrId);
    setConfirmRemoveMgrId(null);
    loadProfiles();
  };

  // Owner -> Manager Task modal handlers
  const openAddManagerTask = () => {
    setEditingTask(null);
    setTaskTitle('');
    setTaskType('recurring');
    setTaskDueTime('11:00');
    setTaskAssignedIds(managers.map((m) => m.id));
    setTaskSteps([{ id: uid(), text: '', requirePhoto: false }]);
    setTaskError('');
    setShowTaskModal(true);
  };

  const openEditManagerTask = (sop) => {
    setEditingTask(sop);
    setTaskTitle(sop.title || '');
    setTaskType(sop.type || 'recurring');
    setTaskDueTime(getSopDueTime(sop) || '');
    setTaskAssignedIds(sop.assigned_to || []);
    setTaskSteps(
      Array.isArray(sop.steps) && sop.steps.length > 0
        ? sop.steps.map((s) => ({ id: s.id || uid(), text: s.text || '', requirePhoto: Boolean(s.requirePhoto) }))
        : [{ id: uid(), text: '', requirePhoto: false }]
    );
    setTaskError('');
    setShowTaskModal(true);
  };

  const handleSaveManagerTask = async (e) => {
    e.preventDefault();
    const cleanTitle = taskTitle.trim();
    const cleanSteps = taskSteps
      .map((s) => ({
        id: s.id || uid(),
        text: s.text.trim(),
        requirePhoto: Boolean(s.requirePhoto),
        stepType: s.requirePhoto ? 'photo' : 'check',
      }))
      .filter((s) => s.text);

    if (!cleanTitle) {
      setTaskError('Enter a checklist title.');
      return;
    }
    if (cleanSteps.length === 0) {
      setTaskError('Add at least one step.');
      return;
    }
    if (taskAssignedIds.length === 0) {
      setTaskError('Assign this checklist to at least one manager.');
      return;
    }

    setTaskBusy(true);
    setTaskError('');

    const payload = {
      restaurant_id: profile.restaurant_id,
      title: cleanTitle,
      type: taskType,
      steps: cleanSteps,
      archived: false,
      due_time: taskDueTime || null,
    };

    let savedSopId = editingTask?.id || null;
    if (editingTask) {
      let { error } = await supabase.from('sops').update(payload).eq('id', editingTask.id);
      if (error && isMissingDueTimeColumnError(error)) {
        const { due_time: _dt, ...rest } = payload;
        const retry = await supabase.from('sops').update(rest).eq('id', editingTask.id);
        error = retry.error;
      }
      if (error) {
        setTaskBusy(false);
        setTaskError(error.message || 'Could not update checklist.');
        return;
      }
      await supabase.from('sop_assignments').delete().eq('sop_id', editingTask.id);
    } else {
      let { data, error } = await supabase.from('sops').insert(payload).select('id').single();
      if (error && isMissingDueTimeColumnError(error)) {
        const { due_time: _dt, ...rest } = payload;
        const retry = await supabase.from('sops').insert(rest).select('id').single();
        data = retry.data;
        error = retry.error;
      }
      if (error || !data?.id) {
        setTaskBusy(false);
        setTaskError(error?.message || 'Could not create checklist.');
        return;
      }
      savedSopId = data.id;
    }

    await supabase.from('sop_assignments').insert(
      taskAssignedIds.map((mId) => ({ sop_id: savedSopId, worker_id: mId }))
    );

    if (taskDueTime) saveSopDueTimeFallback(savedSopId, taskDueTime);
    saveSopMetaFallback(savedSopId, { target_role: 'manager' });
    await tagSopTargetRole(savedSopId, 'manager');

    setTaskBusy(false);
    setShowTaskModal(false);
    loadSops();
  };

  const handleArchiveManagerTask = async (sopId) => {
    await supabase.from('sops').update({ archived: true }).eq('id', sopId);
    loadSops();
  };

  const handleApproveManagerSub = async (item) => {
    setReviewBusy(true);
    await approveCompletion({ completion: item.completion, managerId: profile.id });
    setReviewBusy(false);
    setReviewingItem(null);
    loadCompletions();
  };

  const handleRedoManagerSub = async (item) => {
    const cleanReason = redoReason.trim() || 'Please verify and resubmit.';
    setReviewBusy(true);
    await rejectCompletion({
      completion: item.completion,
      sop: item.sop,
      managerId: profile.id,
      restaurantId: profile.restaurant_id,
      reason: cleanReason,
    });
    setReviewBusy(false);
    setRedoReason('');
    setReviewingItem(null);
    loadCompletions();
  };

  const handleApproveLeave = async (leave) => {
    setLeaveBusyId(leave.id);
    await approveLeaveRequest({ leave, managerId: profile.id, sops: managerSops });
    setLeaveBusyId(null);
    loadLeaves();
  };

  const handleRejectLeave = async (leave) => {
    setLeaveBusyId(leave.id);
    await rejectLeaveRequest({ leave, managerId: profile.id, reason: leaveRejectReason });
    setLeaveBusyId(null);
    setRejectingLeaveId(null);
    setLeaveRejectReason('');
    loadLeaves();
  };

  const brandName = restaurant?.name || 'Your Brand';
  const brandInitials = brandName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || 'OB';

  const progressBars = [
    {
      id: 'checkin',
      label: 'Check-in',
      pct: execKpis.attendancePct,
      tone: 'orange',
      icon: Smile,
      sub: `${execKpis.presentTotal}/${execKpis.staffTotal} in`,
      onClick: () => setTab('outlets'),
    },
    {
      id: 'tasks',
      label: 'Tasks done',
      pct: execKpis.taskPct,
      tone: 'blue',
      icon: Award,
      sub: `${execKpis.doneTotal}/${execKpis.assignedTotal} done`,
      onClick: () => setTab('stats'),
    },
    {
      id: 'ontime',
      label: 'On-time',
      pct: execKpis.onTimePct,
      tone: 'white',
      icon: ThumbsUp,
      sub: `${execKpis.lateTotal} late`,
      onClick: () => setTab('stats'),
    },
    ...(managerSops.length > 0
      ? [
          {
            id: 'mgr',
            label: 'Manager tasks',
            pct: managerTaskPct,
            tone: 'orange',
            icon: ClipboardCheck,
            sub: `${pendingManagerReviews} to review`,
            onClick: () => setTab('tasks'),
          },
        ]
      : []),
  ];

  // Deep report, logs, or inbox overlay inside Owner shell
  const renderOverlayPanel = () => {
    if (showInbox) {
      return (
        <div className="own-d-stack">
          <header className="own-d-page-head">
            <div className="own-d-page-title-wrap">
              <button
                type="button"
                className="own-d-circle-back"
                onClick={() => setShowInbox(false)}
                aria-label="Back to home"
              >
                <ChevronRight size={19} style={{ transform: 'rotate(180deg)' }} />
              </button>
              <h1 className="own-d-page-title">Inbox</h1>
            </div>
          </header>

          <section className="own-d-section">
            <div className="own-d-sec-head">
              <h2 className="own-d-sec-title">Leave requests</h2>
              <span className="own-d-see-all w-num">{pendingManagerLeaves} pending</span>
            </div>
            {managerLeaveRequests.length === 0 ? (
              <div className="own-d-empty">
                <strong>No manager leave requests</strong>
                <span>Leave requests submitted by managers appear here.</span>
              </div>
            ) : (
              <div className="own-d-list">
                {managerLeaveRequests.map((lv) => {
                  const mgr = managers.find((m) => m.id === lv.worker_id);
                  return (
                    <div key={lv.id} className="own-d-item-card">
                      <div className="own-d-item-main">
                        <div className="own-d-avatar-sm is-orange">
                          {(mgr?.full_name || 'M')[0].toUpperCase()}
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div className="own-d-item-title">{mgr?.full_name || 'Manager'}</div>
                          <div className="own-d-item-sub w-num">
                            {formatDateRangeShort(lv.start_date, lv.end_date)}
                          </div>
                          <div className="own-d-item-meta">{lv.reason}</div>
                        </div>
                        <span className={`own-d-status ${lv.status === 'approved' ? 'is-ok' : lv.status === 'rejected' ? 'is-bad' : ''}`}>
                          {lv.status}
                        </span>
                      </div>
                      {lv.status === 'pending' &&
                        (rejectingLeaveId === lv.id ? (
                          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                            <input
                              className="w-input"
                              placeholder="Reason for rejecting..."
                              value={leaveRejectReason}
                              onChange={(e) => setLeaveRejectReason(e.target.value)}
                            />
                            <button
                              type="button"
                              className="own-d-mini-btn is-danger"
                              disabled={leaveBusyId === lv.id}
                              onClick={() => handleRejectLeave(lv)}
                            >
                              Send
                            </button>
                          </div>
                        ) : (
                          <div className="own-d-item-actions">
                            <button
                              type="button"
                              className="own-cap-btn is-blue is-sm"
                              disabled={leaveBusyId === lv.id}
                              onClick={() => handleApproveLeave(lv)}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="own-d-mini-btn is-danger"
                              onClick={() => {
                                setRejectingLeaveId(lv.id);
                                setLeaveRejectReason('');
                              }}
                            >
                              Reject
                            </button>
                          </div>
                        ))}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      );
    }
    if (showLogs) {
      return (
        <div className="own-light-island">
          <StaffLogsPage
            onBack={() => setShowLogs(false)}
            workers={allProfiles.filter((p) => p.role !== 'owner')}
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
        </div>
      );
    }
    if (showDeepReport) {
      return (
        <div className="own-light-island">
          <ReportsPage
            onBack={() => setShowDeepReport(false)}
            restaurant={restaurant}
            outlet={selectedOutlet || outlets[0] || null}
            workers={scopedWorkers}
            allWorkers={workers}
            sops={scopedStaffSops}
            completions={completions}
            attendanceLogs={attendanceLogs}
            queries={queries}
            notices={notices}
            handovers={handovers}
            leaves={leaves}
          />
        </div>
      );
    }
    return null;
  };

  return (
    <div className="own-dark-app">
      <div className="own-dark-shell">
        {/* Desktop Sidebar */}
        <aside className="own-dark-sidebar" aria-label="Owner navigation">
          <div className="own-side-brand">{brandName}</div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const badge = item.id === 'tasks' ? pendingManagerReviews : 0;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`own-side-btn ${active ? 'active' : ''}`}
                onClick={() => {
                  setShowDeepReport(false);
                  setShowLogs(false);
                  setShowInbox(false);
                  setTab(item.id);
                }}
              >
                <Icon size={19} strokeWidth={active ? 2.4 : 2} />
                <span>{item.label}</span>
                {badge > 0 && <span className="own-badge-dot w-num">{badge}</span>}
              </button>
            );
          })}
          <div style={{ flex: 1 }} />
          <button type="button" className="own-side-btn is-signout" onClick={signOut}>
            <LogOut size={18} />
            <span>Sign out</span>
          </button>
        </aside>

        {/* Main Content Area */}
        <main className="own-dark-main">
          {renderOverlayPanel() || (
            <>
              {/* ==================== HOME / OVERVIEW TAB ==================== */}
              {tab === 'overview' && (
                <div className="own-d-stack">
                  {/* Profile / Brand Header */}
                  <header className="own-d-profile-head">
                    <div className="own-d-logo-tile" onClick={() => logoInputRef.current?.click()} role="button" tabIndex={0} title="Tap to set outlet logo">
                      {brandLogo ? (
                        <img src={brandLogo} alt={brandName} className="own-d-logo-img" />
                      ) : (
                        <span className="own-d-logo-initials">{brandInitials}</span>
                      )}
                      <input
                        ref={logoInputRef}
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={handleUploadBrandLogo}
                      />
                    </div>

                    <div className="own-d-brand-meta">
                      <div className="own-d-brand-top" style={{ alignItems: 'center' }}>
                        <h1 className="own-d-brand-name">{brandName}</h1>
                        <div className="own-d-head-icons">
                          <button
                            type="button"
                            className="own-d-icon-btn"
                            onClick={() => setShowBroadcastModal(true)}
                            aria-label="Broadcast notice"
                            title="Broadcast notice"
                          >
                            <Megaphone size={18} />
                          </button>
                          <button
                            type="button"
                            className="own-d-icon-btn own-inbox-top-btn"
                            onClick={() => setShowInbox(true)}
                            aria-label="Open Inbox"
                            title="Inbox & Leave Requests"
                          >
                            <Inbox size={18} />
                            {pendingManagerLeaves > 0 && (
                              <span className="own-top-badge w-num">{pendingManagerLeaves}</span>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </header>

                  {/* Iconic Split Hero Card: White (% Checked In) + Cobalt Blue (% Tasks Done) */}
                  <section className="own-split-hero" aria-label="Today's summary">
                    <button
                      type="button"
                      className="own-split-half is-white"
                      onClick={() => setTab('outlets')}
                    >
                      <span className="own-split-big w-num">{execKpis.attendancePct}%</span>
                      <span className="own-split-lbl">
                        Employees<br />Checked in
                      </span>
                    </button>
                    <button
                      type="button"
                      className="own-split-half is-blue"
                      onClick={() => setTab('stats')}
                    >
                      <span className="own-split-big w-num">{execKpis.taskPct}%</span>
                      <span className="own-split-lbl">
                        Tasks<br />Done
                      </span>
                    </button>
                  </section>

                  {/* Expandable Colored Outlet Cards ("Popular exercises" style) */}
                  <section className="own-d-section">
                    <div className="own-d-sec-head">
                      <h2 className="own-d-sec-title">Outlets</h2>
                      <button
                        type="button"
                        className="own-d-see-all"
                        onClick={() => {
                          setOutletsSubTab('outlets');
                          setTab('outlets');
                        }}
                      >
                        See all <ChevronRight size={15} />
                      </button>
                    </div>

                    <div className="own-d-outlet-stack">
                      {outletScorecards
                        .filter((c) => selectedOutletId === 'all' || c.outlet.id === selectedOutletId)
                        .map((card, idx) => {
                          const tone = CARD_TONES[idx % CARD_TONES.length];
                          const isExpanded = expandedOutletId === card.outlet.id;
                          return (
                            <div
                              key={card.outlet.id}
                              className={`own-d-outlet-card is-${tone} ${isExpanded ? 'expanded' : ''}`}
                              style={{ cursor: 'pointer' }}
                              role="button"
                              tabIndex={0}
                              onClick={() => setDrillOutletId(card.outlet.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setDrillOutletId(card.outlet.id);
                                }
                              }}
                              aria-label={`Open ${card.outlet.name}`}
                            >
                              <div className="own-d-outlet-top">
                                <div style={{ minWidth: 0 }}>
                                  <div className="own-d-outlet-title">{card.outlet.name}</div>
                                  {isExpanded && (
                                    <div className="own-d-outlet-desc w-num">
                                      {card.managers.length > 0
                                        ? `Mgr: ${card.managers.map((m) => m.full_name.split(' ')[0]).join(', ')}`
                                        : 'No manager assigned'}{' '}
                                      · {card.presentCount}/{card.staffCount} in · {card.taskPct}% tasks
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
                                    aria-label={isExpanded ? 'Collapse milestones' : 'Expand milestones'}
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
                  {/* Color-Filled Progress Bars (right below Outlets) */}
                  <section className="own-d-section">
                    <div className="own-d-sec-head">
                      <h2 className="own-d-sec-title">Progress</h2>
                      <button
                        type="button"
                        className="own-d-see-all"
                        onClick={() => setTab('stats')}
                      >
                        Stats <ChevronRight size={15} />
                      </button>
                    </div>

                    <div className="own-d-fillbars">
                      {progressBars.map((bar) => {
                        const Icon = bar.icon;
                        const fillWidth = Math.max(bar.pct, 34);
                        return (
                          <button
                            key={bar.id}
                            type="button"
                            className={`own-fillbar-card is-${bar.tone}`}
                            onClick={bar.onClick}
                          >
                            <div
                              className="own-fillbar-fill"
                              style={{ width: `${Math.min(100, fillWidth)}%` }}
                            />
                            <div className="own-fillbar-content">
                              <div className="own-fillbar-top">
                                <span className="own-fillbar-label">{bar.label}</span>
                                <span className="own-fillbar-sub w-num">{bar.sub}</span>
                              </div>
                              <div className="own-fillbar-bottom">
                                <span className="own-fillbar-icon">
                                  <Icon size={20} strokeWidth={2.2} />
                                </span>
                                <span className="own-fillbar-pct w-num">
                                  {bar.pct}
                                  <small>%</small>
                                </span>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                </div>
              )}

              {/* ==================== STATISTICS TAB (Orange Bar Chart + 3 Pills + 3-Col Summary) ==================== */}
              {tab === 'stats' && (
                <div className="own-d-stack">
                  <header className="own-d-page-head">
                    <div className="own-d-page-title-wrap">
                      <button
                        type="button"
                        className="own-d-circle-back"
                        onClick={() => setTab('overview')}
                        aria-label="Back to home"
                      >
                        <ChevronRight size={19} style={{ transform: 'rotate(180deg)' }} />
                      </button>
                      <h1 className="own-d-page-title">Statistics</h1>
                    </div>
                    <div className="own-d-head-icons" style={{ position: 'relative' }} ref={exportMenuRef}>
                      <button
                        type="button"
                        className="own-d-icon-btn"
                        onClick={() => setShowExportMenu((v) => !v)}
                        aria-label="Export report"
                        title="Export report"
                      >
                        <Download size={18} />
                      </button>
                      <button
                        type="button"
                        className="own-d-icon-btn"
                        onClick={() => setShowLogs(true)}
                        aria-label="Activity logs"
                        title="Activity logs"
                      >
                        <ScrollText size={18} />
                      </button>

                      {showExportMenu && (
                        <div className="own-d-dropdown" role="menu" aria-label="Export report options">
                          <button
                            type="button"
                            className="own-d-dd-item"
                            onClick={() => handleExportStats('excel')}
                          >
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                              <FileSpreadsheet size={15} color="#15803d" />
                              Export Excel
                            </span>
                          </button>
                          <button
                            type="button"
                            className="own-d-dd-item"
                            onClick={() => handleExportStats('pdf')}
                          >
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                              <FileText size={15} color="#f1522a" />
                              Export PDF
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  </header>

                  {exportNotice && (
                    <div
                      className={`own-d-insight-row is-${exportNotice.type === 'err' ? 'orange' : 'blue'}`}
                      style={{ padding: '10px 14px', cursor: 'default' }}
                    >
                      {exportNotice.type === 'err' ? <AlertTriangle size={15} /> : <Check size={15} strokeWidth={3} />}
                      <span>{exportNotice.text}</span>
                    </div>
                  )}

                  {/* Hero Flame Orange Bar Chart Card */}
                  <section className="own-stats-orange-card">
                    <div className="own-stats-head">
                      <h2 className="own-stats-title">
                        {statsChartMode === 'hourly' ? 'Activity by hour' : 'Outlet scores'}
                      </h2>
                      <button
                        type="button"
                        className="own-stats-mode-btn"
                        onClick={() =>
                          setStatsChartMode((m) => (m === 'hourly' ? 'outlets' : 'hourly'))
                        }
                      >
                        {statsChartMode === 'hourly' ? 'Today' : 'Outlets'} <ChevronDown size={13} />
                      </button>
                    </div>

                    <div className="own-stats-bars-grid">
                      {activeBars.map((bar, i) => (
                        <button
                          key={i}
                          type="button"
                          className="own-stats-bar-col"
                          onClick={() => {
                            if (bar.outletId) setDrillOutletId(bar.outletId);
                          }}
                        >
                          <div className="own-stats-bar-track">
                            <div
                              className={`own-stats-bar-fill ${bar.isPeak ? 'is-peak' : ''}`}
                              style={{ height: `${bar.pct}%` }}
                            >
                              <span className="own-stats-bar-val w-num">
                                {bar.count}
                                {bar.unit || ''}
                              </span>
                            </div>
                          </div>
                          <span className="own-stats-bar-lbl w-num">{bar.label}</span>
                        </button>
                      ))}
                    </div>
                  </section>

                  {/* 2 Capsule Action Buttons (Broadcast moved to Home header) */}
                  <div className="own-stats-pills is-two">
                    <button
                      type="button"
                      className="own-cap-btn is-dark"
                      onClick={() => setShowDeepReport(true)}
                    >
                      Report
                    </button>
                    <button
                      type="button"
                      className="own-cap-btn is-blue"
                      onClick={() => setTab('tasks')}
                    >
                      Manager tasks
                    </button>
                  </div>

                  {/* Off-White 3-Column KPI Footer Card */}
                  <section className="own-stats-white-card w-num">
                    <div className="own-sw-col">
                      <strong>{execKpis.presentTotal}</strong>
                      <span>checked in</span>
                    </div>
                    <div className="own-sw-col">
                      <strong>{execKpis.onTimePct}%</strong>
                      <span>On-time</span>
                    </div>
                    <div className="own-sw-col">
                      <strong>{execKpis.taskPct}%</strong>
                      <span>Achieved</span>
                    </div>
                  </section>

                  {/* Needs attention — bold tri-color Owner cards */}
                  <section className="own-d-section">
                    <div className="own-d-sec-head">
                      <h2 className="own-d-sec-title">Needs attention</h2>
                    </div>
                    <div className="own-attn-grid">
                      {smartInsights.map((ins, i) => {
                        const IconComp =
                          ins.iconKey === 'clock'
                            ? Clock
                            : ins.iconKey === 'review'
                            ? ClipboardCheck
                            : ins.iconKey === 'leave'
                            ? MessageSquare
                            : ins.iconKey === 'ok'
                            ? ShieldCheck
                            : AlertTriangle;
                        const clickable = Boolean(ins.outletId || ins.actionTab || ins.openInbox);
                        return (
                          <button
                            key={i}
                            type="button"
                            className={`own-attn-card is-${ins.tone}`}
                            style={{ cursor: clickable ? 'pointer' : 'default' }}
                            onClick={() => {
                              if (ins.outletId) setDrillOutletId(ins.outletId);
                              else if (ins.openInbox) setShowInbox(true);
                              else if (ins.actionTab) {
                                setTab(ins.actionTab);
                                if (ins.actionSub) setTasksSubTab(ins.actionSub);
                              }
                            }}
                          >
                            <span className="own-attn-icon">
                              <IconComp size={19} strokeWidth={2.3} />
                            </span>
                            <span className="own-attn-body">
                              <strong className="own-attn-title">{ins.title}</strong>
                              <span className="own-attn-sub">{ins.detail}</span>
                            </span>
                            <span className="own-attn-right">
                              <span className="own-attn-val w-num">{ins.badge}</span>
                              {clickable && <ChevronRight size={16} />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                </div>
              )}

              {/* ==================== OUTLETS & MANAGERS TAB ==================== */}
              {tab === 'outlets' && (
                <div className="own-d-stack">
                  <header className="own-d-page-head">
                    <h1 className="own-d-page-title">Outlets &amp; Team</h1>
                  </header>

                  <div className="own-d-subtabs">
                    <button
                      type="button"
                      className={`own-d-subtab ${outletsSubTab === 'managers' ? 'active' : ''}`}
                      onClick={() => setOutletsSubTab('managers')}
                    >
                      Managers ({managers.length})
                    </button>
                    <button
                      type="button"
                      className={`own-d-subtab ${outletsSubTab === 'outlets' ? 'active' : ''}`}
                      onClick={() => setOutletsSubTab('outlets')}
                    >
                      Outlets ({outlets.length})
                    </button>
                    <button
                      type="button"
                      className={`own-d-subtab ${outletsSubTab === 'broadcast' ? 'active' : ''}`}
                      onClick={() => setOutletsSubTab('broadcast')}
                    >
                      Notice
                    </button>
                  </div>

                  {outletsSubTab === 'managers' && (
                    <div className="own-d-stack">
                      <div className="own-d-sec-head">
                        <h2 className="own-d-sec-title">Managers</h2>
                        <button type="button" className="own-cap-btn is-orange is-sm" onClick={openAddManager}>
                          <Plus size={14} /> Add manager
                        </button>
                      </div>

                      {managers.length === 0 ? (
                        <div className="own-d-empty">
                          <strong>No managers yet</strong>
                          <span>Add managers anytime and assign them to specific outlets.</span>
                        </div>
                      ) : (
                        <div className="own-d-list">
                          {managers.map((mgr) => {
                            const assignedIds = getManagerOutletIds(mgr);
                            const assignedNames =
                              assignedIds.length === 0
                                ? 'All outlets'
                                : assignedIds
                                    .map((id) => outlets.find((o) => o.id === id)?.name)
                                    .filter(Boolean)
                                    .join(', ') || 'All outlets';
                            const logToday = todayLogsByUser.get(mgr.id);
                            const statusText = logToday?.checked_out_at
                              ? 'Out'
                              : logToday
                              ? 'In'
                              : 'Offline';
                            return (
                              <div key={mgr.id} className="own-d-item-card">
                                <div className="own-d-item-main">
                                  <div className="own-d-avatar-sm">{(mgr.full_name || 'M')[0].toUpperCase()}</div>
                                  <div style={{ minWidth: 0, flex: 1 }}>
                                    <div className="own-d-item-title">{mgr.full_name}</div>
                                    <div className="own-d-item-sub">
                                      {mgr.worker_role || 'Outlet Manager'} · {mgr.phone}
                                    </div>
                                    <div className="own-d-item-meta">{assignedNames}</div>
                                  </div>
                                  <span className={`own-d-status ${logToday && !logToday.checked_out_at ? 'is-ok' : ''}`}>
                                    {statusText}
                                  </span>
                                </div>
                                <div className="own-d-item-actions">
                                  <button type="button" className="own-d-mini-btn" onClick={() => openEditManager(mgr)}>
                                    <Edit3 size={13} /> Edit outlets
                                  </button>
                                  {confirmRemoveMgrId === mgr.id ? (
                                    <button
                                      type="button"
                                      className="own-d-mini-btn is-danger"
                                      onClick={() => handleRemoveManager(mgr.id)}
                                    >
                                      Confirm remove
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      className="own-d-mini-btn is-muted"
                                      onClick={() => setConfirmRemoveMgrId(mgr.id)}
                                    >
                                      <Trash2 size={13} /> Remove
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {outletsSubTab === 'outlets' && (
                    <div className="own-d-stack">
                      <div className="own-d-sec-head">
                        <h2 className="own-d-sec-title">All outlets</h2>
                        <button
                          type="button"
                          className="own-cap-btn is-blue is-sm"
                          onClick={() => setShowOutletsModal(true)}
                        >
                          <Plus size={14} /> Manage outlets
                        </button>
                      </div>
                      <div className="own-d-list">
                        {outletScorecards.map((card, i) => (
                          <div key={card.outlet.id} className="own-d-item-card">
                            <div className="own-d-item-main">
                              <div className={`own-d-avatar-sm is-${CARD_TONES[i % 3]}`}>
                                {card.outlet.name[0]?.toUpperCase()}
                              </div>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div className="own-d-item-title">{card.outlet.name}</div>
                                <div className="own-d-item-sub w-num">
                                  {card.presentCount}/{card.staffCount} in · {card.taskPct}% tasks
                                </div>
                              </div>
                              <button
                                type="button"
                                className="own-d-mini-btn"
                                onClick={() => setDrillOutletId(card.outlet.id)}
                              >
                                Open <ArrowUpRight size={13} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {outletsSubTab === 'broadcast' && (
                    <div className="own-light-island">
                      <NoticesSection
                        notices={notices}
                        acks={noticeAcks}
                        workers={allProfiles.filter((p) => p.role !== 'owner')}
                        restaurantId={profile.restaurant_id}
                        managerId={profile.id}
                        onChange={loadNotices}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* ==================== MANAGER TASKS & LEAVE TAB (last tab with Logout) ==================== */}
              {tab === 'tasks' && (
                <div className="own-d-stack">
                  <header className="own-d-page-head">
                    <h1 className="own-d-page-title">Manager Tasks</h1>
                    <button
                      type="button"
                      className="own-d-icon-btn is-danger-icon"
                      onClick={signOut}
                      aria-label="Sign out"
                      title="Sign out"
                    >
                      <LogOut size={18} />
                    </button>
                  </header>

                  <div className="own-d-subtabs">
                    <button
                      type="button"
                      className={`own-d-subtab ${tasksSubTab === 'checklists' ? 'active' : ''}`}
                      onClick={() => setTasksSubTab('checklists')}
                    >
                      Tasks ({managerSops.length})
                    </button>
                    <button
                      type="button"
                      className={`own-d-subtab ${tasksSubTab === 'review' ? 'active' : ''}`}
                      onClick={() => setTasksSubTab('review')}
                    >
                      Review ({pendingManagerReviews})
                    </button>
                  </div>

                  {tasksSubTab === 'checklists' && (
                    <div className="own-d-stack">
                      <div className="own-d-sec-head">
                        <h2 className="own-d-sec-title">Assigned checklists</h2>
                        <button type="button" className="own-cap-btn is-orange is-sm" onClick={openAddManagerTask}>
                          <Plus size={14} /> New task
                        </button>
                      </div>

                      {managerSops.length === 0 ? (
                        <div className="own-d-empty">
                          <strong>No manager tasks yet</strong>
                          <span>Assign cash audits, stock checks, or closing sign-offs to managers.</span>
                        </div>
                      ) : (
                        <div className="own-d-list">
                          {managerSops.map((sop) => {
                            const due = getSopDueTime(sop);
                            const assigneeNames = (sop.assigned_to || [])
                              .map((id) => managers.find((m) => m.id === id)?.full_name?.split(' ')[0])
                              .filter(Boolean)
                              .join(', ');
                            return (
                              <div key={sop.id} className="own-d-item-card">
                                <div className="own-d-item-main">
                                  <div style={{ minWidth: 0, flex: 1 }}>
                                    <div className="own-d-item-title">{sop.title}</div>
                                    <div className="own-d-item-sub w-num">
                                      {sop.type === 'onetime' ? 'One-time' : 'Daily'}
                                      {due ? ` · Due ${formatDueTime(due)}` : ''}
                                      {' · '}
                                      {(sop.steps || []).length} steps
                                    </div>
                                    <div className="own-d-item-meta">{assigneeNames || 'Unassigned'}</div>
                                  </div>
                                  <div style={{ display: 'flex', gap: 6 }}>
                                    <button type="button" className="own-d-mini-btn" onClick={() => openEditManagerTask(sop)}>
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      className="own-d-mini-btn is-muted"
                                      onClick={() => handleArchiveManagerTask(sop.id)}
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {tasksSubTab === 'review' && (
                    <div className="own-d-stack">
                      {managerReviewItems.length === 0 ? (
                        <div className="own-d-empty">
                          <strong>Nothing to review</strong>
                          <span>Manager checklist submissions appear here.</span>
                        </div>
                      ) : (
                        <div className="own-d-list">
                          {managerReviewItems.map((item) => {
                            const st = item.review?.status || 'pending';
                            return (
                              <div key={item.completion.id} className="own-d-item-card">
                                <div className="own-d-item-main">
                                  <div style={{ minWidth: 0, flex: 1 }}>
                                    <div className="own-d-item-title">{item.sop.title}</div>
                                    <div className="own-d-item-sub w-num">
                                      {item.manager.full_name} ·{' '}
                                      {new Date(item.completion.completed_at).toLocaleTimeString([], {
                                        hour: 'numeric',
                                        minute: '2-digit',
                                      })}
                                    </div>
                                  </div>
                                  <span className={`own-d-status ${st === 'approved' ? 'is-ok' : st === 'rejected' ? 'is-bad' : ''}`}>
                                    {st}
                                  </span>
                                </div>
                                {st !== 'approved' && (
                                  <div className="own-d-item-actions">
                                    <button
                                      type="button"
                                      className="own-cap-btn is-blue is-sm"
                                      disabled={reviewBusy}
                                      onClick={() => handleApproveManagerSub(item)}
                                    >
                                      <ShieldCheck size={14} /> Approve
                                    </button>
                                    <button
                                      type="button"
                                      className="own-d-mini-btn is-danger"
                                      onClick={() => {
                                        setReviewingItem(item);
                                        setRedoReason('');
                                      }}
                                    >
                                      <XCircle size={13} /> Send redo
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                </div>
              )}
            </>
          )}
        </main>

        {/* Bottom Floating Navigation Bar */}
        <nav className="own-dark-bottom-nav" aria-label="Owner bottom navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            const badge = item.id === 'tasks' ? pendingManagerReviews : 0;
            return (
              <button
                key={item.id}
                type="button"
                className={`own-dnav-btn ${active ? 'active' : ''}`}
                onClick={() => {
                  setShowDeepReport(false);
                  setShowLogs(false);
                  setShowInbox(false);
                  setTab(item.id);
                }}
              >
                <Icon size={21} strokeWidth={active ? 2.5 : 2} />
                <span>{item.label}</span>
                {badge > 0 && <span className="own-dnav-badge w-num">{badge}</span>}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Manage Outlets Modal */}
      <OutletsModal
        open={showOutletsModal}
        onClose={() => setShowOutletsModal(false)}
        outlets={outlets}
        activeOutletId={selectedOutletId}
        onSelectOutlet={(id) => setSelectedOutletId(id)}
        restaurantId={profile.restaurant_id}
        onChanged={loadOutlets}
      />

      {/* Quick Broadcast Modal */}
      {showBroadcastModal && (
        <div className="w-modal-backdrop" onClick={() => setShowBroadcastModal(false)}>
          <div className="w-modal-sheet" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="w-modal-head">
              <h2 className="w-modal-title">Broadcast to all outlets</h2>
              <button type="button" className="w-icon-btn" onClick={() => setShowBroadcastModal(false)}>
                <X size={20} />
              </button>
            </div>
            <NoticesSection
              notices={notices}
              acks={noticeAcks}
              workers={allProfiles.filter((p) => p.role !== 'owner')}
              restaurantId={profile.restaurant_id}
              managerId={profile.id}
              onChange={() => {
                loadNotices();
                setShowBroadcastModal(false);
              }}
            />
          </div>
        </div>
      )}

      {/* Add / Edit Manager Modal */}
      {showManagerModal && (
        <div className="w-modal-backdrop" onClick={() => setShowManagerModal(false)}>
          <form
            className="w-modal-sheet"
            style={{ maxWidth: 460 }}
            onSubmit={handleSaveManager}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-modal-head">
              <div>
                <h2 className="w-modal-title">{editingManager ? 'Edit manager' : 'Add manager'}</h2>
                <div className="w-modal-sub">Assign one or more outlets to control access</div>
              </div>
              <button type="button" className="w-icon-btn" onClick={() => setShowManagerModal(false)}>
                <X size={20} />
              </button>
            </div>

            <label className="w-label" htmlFor="own-mgr-name">Full name</label>
            <input
              id="own-mgr-name"
              className="w-input"
              value={mgrName}
              onChange={(e) => setMgrName(e.target.value)}
              placeholder="e.g. Kiran Rao"
            />

            {!editingManager && (
              <>
                <div style={{ height: 10 }} />
                <div className="m-grid-2">
                  <div>
                    <label className="w-label" htmlFor="own-mgr-phone">Phone</label>
                    <input
                      id="own-mgr-phone"
                      className="w-input w-num"
                      value={mgrPhone}
                      onChange={(e) => setMgrPhone(e.target.value)}
                      placeholder="9876543210"
                    />
                  </div>
                  <div>
                    <label className="w-label" htmlFor="own-mgr-pass">Password</label>
                    <input
                      id="own-mgr-pass"
                      type="password"
                      className="w-input"
                      value={mgrPassword}
                      onChange={(e) => setMgrPassword(e.target.value)}
                      placeholder="Min 6 chars"
                    />
                  </div>
                </div>
              </>
            )}

            <div style={{ height: 10 }} />
            <label className="w-label" htmlFor="own-mgr-title">Title</label>
            <input
              id="own-mgr-title"
              className="w-input"
              value={mgrTitle}
              onChange={(e) => setMgrTitle(e.target.value)}
              placeholder="Outlet Manager"
            />

            <div style={{ height: 12 }} />
            <div className="w-label" style={{ marginBottom: 6 }}>
              Assigned outlets (leave empty for all)
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {outlets.map((o) => {
                const active = mgrOutletIds.includes(o.id);
                return (
                  <button
                    key={o.id}
                    type="button"
                    className={`m-chip-btn ${active ? 'active' : ''}`}
                    onClick={() =>
                      setMgrOutletIds((prev) =>
                        prev.includes(o.id) ? prev.filter((id) => id !== o.id) : [...prev, o.id]
                      )
                    }
                  >
                    {active ? '✓ ' : ''}
                    {o.name}
                  </button>
                );
              })}
            </div>

            {mgrError && (
              <div style={{ color: 'var(--w-red)', fontSize: 13, fontWeight: 700, marginTop: 10 }}>
                {mgrError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
              <button type="button" className="w-btn w-btn-subtle w-btn-sm" onClick={() => setShowManagerModal(false)}>
                Cancel
              </button>
              <button type="submit" className="w-btn w-btn-primary w-btn-sm" disabled={mgrBusy}>
                {mgrBusy ? 'Saving...' : editingManager ? 'Save changes' : 'Create manager'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create / Edit Manager Task Modal */}
      {showTaskModal && (
        <div className="w-modal-backdrop" onClick={() => setShowTaskModal(false)}>
          <form
            className="w-modal-sheet"
            style={{ maxWidth: 480 }}
            onSubmit={handleSaveManagerTask}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-modal-head">
              <div>
                <h2 className="w-modal-title">{editingTask ? 'Edit manager task' : 'New manager task'}</h2>
                <div className="w-modal-sub">Assigned managers complete and submit to you</div>
              </div>
              <button type="button" className="w-icon-btn" onClick={() => setShowTaskModal(false)}>
                <X size={20} />
              </button>
            </div>

            <label className="w-label" htmlFor="own-task-title">Checklist title</label>
            <input
              id="own-task-title"
              className="w-input"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="e.g. Closing cash verification"
            />

            <div style={{ height: 10 }} />
            <div className="m-grid-2">
              <div>
                <label className="w-label" htmlFor="own-task-type">Schedule</label>
                <select
                  id="own-task-type"
                  className="w-input"
                  value={taskType}
                  onChange={(e) => setTaskType(e.target.value)}
                >
                  <option value="recurring">Daily</option>
                  <option value="onetime">One-time</option>
                </select>
              </div>
              <div>
                <label className="w-label" htmlFor="own-task-due">Due time</label>
                <input
                  id="own-task-due"
                  type="time"
                  className="w-input w-num"
                  value={taskDueTime}
                  onChange={(e) => setTaskDueTime(e.target.value)}
                />
              </div>
            </div>

            <div style={{ height: 12 }} />
            <div className="w-label" style={{ marginBottom: 6 }}>Assign managers</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {managers.length === 0 ? (
                <span style={{ fontSize: 13, color: 'var(--w-muted)', fontWeight: 600 }}>
                  Add a manager in the Outlets tab first.
                </span>
              ) : (
                managers.map((m) => {
                  const active = taskAssignedIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className={`m-chip-btn ${active ? 'active' : ''}`}
                      onClick={() =>
                        setTaskAssignedIds((prev) =>
                          prev.includes(m.id) ? prev.filter((id) => id !== m.id) : [...prev, m.id]
                        )
                      }
                    >
                      {active ? '✓ ' : ''}
                      {m.full_name}
                    </button>
                  );
                })
              )}
            </div>

            <div style={{ height: 12 }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span className="w-label" style={{ margin: 0 }}>Steps</span>
              <button
                type="button"
                className="own-d-see-all"
                style={{ color: '#141414' }}
                onClick={() => setTaskSteps((prev) => [...prev, { id: uid(), text: '', requirePhoto: false }])}
              >
                + Add step
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {taskSteps.map((step, idx) => (
                <div key={step.id} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input
                    className="w-input"
                    value={step.text}
                    onChange={(e) =>
                      setTaskSteps((prev) =>
                        prev.map((s) => (s.id === step.id ? { ...s, text: e.target.value } : s))
                      )
                    }
                    placeholder={`Step ${idx + 1}`}
                  />
                  <button
                    type="button"
                    className={`m-chip-btn ${step.requirePhoto ? 'active' : ''}`}
                    onClick={() =>
                      setTaskSteps((prev) =>
                        prev.map((s) => (s.id === step.id ? { ...s, requirePhoto: !s.requirePhoto } : s))
                      )
                    }
                    title="Require photo proof"
                  >
                    Photo
                  </button>
                  {taskSteps.length > 1 && (
                    <button
                      type="button"
                      className="w-icon-btn"
                      onClick={() => setTaskSteps((prev) => prev.filter((s) => s.id !== step.id))}
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {taskError && (
              <div style={{ color: 'var(--w-red)', fontSize: 13, fontWeight: 700, marginTop: 10 }}>
                {taskError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
              <button type="button" className="w-btn w-btn-subtle w-btn-sm" onClick={() => setShowTaskModal(false)}>
                Cancel
              </button>
              <button type="submit" className="w-btn w-btn-primary w-btn-sm" disabled={taskBusy}>
                {taskBusy ? 'Saving...' : editingTask ? 'Save task' : 'Create task'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Send Redo Reason Modal */}
      {reviewingItem && (
        <div className="w-modal-backdrop" onClick={() => setReviewingItem(null)}>
          <div className="w-modal-sheet" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="w-modal-head">
              <div>
                <h2 className="w-modal-title">Send for redo</h2>
                <div className="w-modal-sub">{reviewingItem.sop.title}</div>
              </div>
              <button type="button" className="w-icon-btn" onClick={() => setReviewingItem(null)}>
                <X size={20} />
              </button>
            </div>
            <label className="w-label" htmlFor="own-redo-reason">What needs fixing?</label>
            <textarea
              id="own-redo-reason"
              className="w-textarea"
              rows={2}
              value={redoReason}
              onChange={(e) => setRedoReason(e.target.value)}
              placeholder="e.g. Recount cash drawer and attach clearer photo."
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
              <button type="button" className="w-btn w-btn-subtle w-btn-sm" onClick={() => setReviewingItem(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="w-btn w-btn-danger w-btn-sm"
                disabled={reviewBusy}
                onClick={() => handleRedoManagerSub(reviewingItem)}
              >
                Send redo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
