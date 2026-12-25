import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  LayoutDashboard,
  Building2,
  ClipboardCheck,
  BarChart3,
  LogOut,
  ChevronDown,
  ChevronRight,
  Check,
  Plus,
  X,
  AlertTriangle,
  TrendingUp,
  Clock,
  Users,
  Megaphone,
  CalendarOff,
  Trash2,
  ShieldCheck,
  XCircle,
  Edit3,
  ScrollText,
} from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { supabase } from '../lib/supabase.js';
import { todayKey, dayKeyFor, uid } from '../lib/api.js';
import { getTimeGreeting } from '../lib/workerStats.js';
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
  LEAVES_CHANGED_EVENT,
} from '../lib/leaves.js';
import { isTaskOverdue, getSopDueTime, formatDueTime, saveSopDueTimeFallback, isMissingDueTimeColumnError } from '../lib/dueTime.js';
import {
  getCompletionReview,
  approveCompletion,
  rejectCompletion,
  REVIEW_CHANGED_EVENT,
} from '../lib/reviews.js';
import { applyThemeColor, TAB_THEME_COLORS } from '../lib/themeColor.js';
import { saveSopMetaFallback } from '../lib/sopEngine.js';
import { getWorkerShift, evaluateShiftAttendance } from '../lib/shifts.js';
import ManagerView from './ManagerView.jsx';
import OutletsModal from '../components/OutletsModal.jsx';
import { NoticesSection } from '../components/ManagerNotices.jsx';
import ReportsPage from '../components/ReportsPage.jsx';
import StaffLogsPage from '../components/StaffLogsPage.jsx';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'outlets', label: 'Outlets', icon: Building2 },
  { id: 'tasks', label: 'Tasks', icon: ClipboardCheck },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
];

export default function OwnerView() {
  const { profile, signOut } = useAuth();
  const [tab, setTab] = useState('overview');
  const [outletsSubTab, setOutletsSubTab] = useState('managers'); // 'managers' | 'outlets' | 'broadcast'
  const [tasksSubTab, setTasksSubTab] = useState('checklists'); // 'checklists' | 'review' | 'leave'
  const [showLogs, setShowLogs] = useState(false);

  const [restaurant, setRestaurant] = useState(null);
  const [outlets, setOutlets] = useState([]);
  const [selectedOutletId, setSelectedOutletId] = useState('all');
  const [showOutletMenu, setShowOutletMenu] = useState(false);
  const [drillOutletId, setDrillOutletId] = useState(null); // When set, renders ManagerView scoped to outlet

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

  const outletMenuRef = useRef(null);
  const today = todayKey();

  useEffect(() => {
    const themeKey = tab === 'overview' ? 'today' : tab === 'outlets' ? 'team' : tab === 'tasks' ? 'sops' : 'today';
    applyThemeColor(TAB_THEME_COLORS[themeKey] || TAB_THEME_COLORS.today);
  }, [tab]);

  useEffect(() => {
    if (!showOutletMenu) return undefined;
    const onPointerDown = (e) => {
      if (outletMenuRef.current && !outletMenuRef.current.contains(e.target)) {
        setShowOutletMenu(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
    };
  }, [showOutletMenu]);

  const loadRestaurant = useCallback(async () => {
    const { data } = await supabase
      .from('restaurants')
      .select('*')
      .eq('id', profile.restaurant_id)
      .single();
    if (data) setRestaurant(data);
  }, [profile.restaurant_id]);

  const loadOutlets = useCallback(async () => {
    const { data } = await listOutlets(profile.restaurant_id, restaurant?.name || 'Main Outlet');
    setOutlets(data || []);
  }, [profile.restaurant_id, restaurant?.name]);

  const loadProfiles = useCallback(async () => {
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('restaurant_id', profile.restaurant_id)
      .order('created_at', { ascending: false });
    setAllProfiles(data || []);
  }, [profile.restaurant_id]);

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
    if (restaurant?.name) loadOutlets();
    else loadOutlets();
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

  // Scoped workers/sops when user picks an outlet in top dropdown (for Reports/Overview)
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

  // Compute per-outlet scorecard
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
        }
      });

      let totalAssigned = 0;
      let doneTasks = 0;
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
          } else if (isTaskOverdue(sop, c)) {
            delayedTasks += 1;
          }
        });
      });

      const openIssues = queries.filter((q) => {
        if (q.status !== 'open') return false;
        return oWorkerIds.has(q.worker_id);
      }).length;

      const pendingLeaves = leaves.filter((lv) => lv.status === 'pending' && oWorkerIds.has(lv.worker_id)).length;

      const attendancePct = oWorkers.length ? Math.round((presentCount / oWorkers.length) * 100) : 0;
      const onTimePct = presentCount ? Math.round((onTimeCount / presentCount) * 100) : 100;
      const taskPct = totalAssigned ? Math.round((doneTasks / totalAssigned) * 100) : 0;
      const score = Math.round(attendancePct * 0.35 + taskPct * 0.45 + onTimePct * 0.2);

      return {
        outlet,
        staffCount: oWorkers.length,
        presentCount,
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
      };
    });
  }, [outlets, workers, managers, staffSops, completions, queries, leaves, primaryOutletId, todayLogsByUser, today]);

  // Executive KPIs across selectedOutletId (or all)
  const execKpis = useMemo(() => {
    const cards =
      selectedOutletId === 'all'
        ? outletScorecards
        : outletScorecards.filter((c) => c.outlet.id === selectedOutletId);

    const staffTotal = cards.reduce((s, c) => s + c.staffCount, 0);
    const presentTotal = cards.reduce((s, c) => s + c.presentCount, 0);
    const lateTotal = cards.reduce((s, c) => s + c.lateCount, 0);
    const onTimeTotal = Math.max(0, presentTotal - lateTotal);
    const assignedTotal = cards.reduce((s, c) => s + c.totalAssigned, 0);
    const doneTotal = cards.reduce((s, c) => s + c.doneTasks, 0);
    const delayedTotal = cards.reduce((s, c) => s + c.delayedTasks, 0);
    const redoTotal = cards.reduce((s, c) => s + c.redoTasks, 0);
    const overtimeMins = cards.reduce((s, c) => s + c.overtimeMinutes, 0);
    const openIssues = cards.reduce((s, c) => s + c.openIssues, 0);
    const pendingLeavesAll = leaves.filter((lv) => lv.status === 'pending').length;

    return {
      staffTotal,
      presentTotal,
      lateTotal,
      attendancePct: staffTotal ? Math.round((presentTotal / staffTotal) * 100) : 0,
      onTimePct: presentTotal ? Math.round((onTimeTotal / presentTotal) * 100) : 0,
      taskPct: assignedTotal ? Math.round((doneTotal / assignedTotal) * 100) : 0,
      doneTotal,
      assignedTotal,
      delayedTotal,
      redoTotal,
      overtimeMins,
      openIssues,
      pendingLeavesAll,
    };
  }, [outletScorecards, selectedOutletId, leaves]);

  // Manager task review queue (submissions from managers)
  const managerReviewItems = useMemo(() => {
    const items = [];
    managerSops.forEach((sop) => {
      const dKey = dayKeyFor(sop.type);
      const assignees = sop.assigned_to || [];
      assignees.forEach((mgrId) => {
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

  const pendingManagerReviews = managerReviewItems.filter((i) => !i.review?.status || i.review.status === 'pending').length;
  const managerLeaveRequests = useMemo(
    () => leaves.filter((lv) => managerIdSet.has(lv.worker_id)),
    [leaves, managerIdSet]
  );
  const pendingManagerLeaves = managerLeaveRequests.filter((lv) => lv.status === 'pending').length;

  // Smart executive insights
  const smartInsights = useMemo(() => {
    const list = [];
    if (outletScorecards.length >= 2) {
      const sorted = [...outletScorecards].sort((a, b) => b.score - a.score);
      const top = sorted[0];
      const low = sorted[sorted.length - 1];
      if (top && top.staffCount > 0) {
        list.push({
          tone: 'green',
          icon: TrendingUp,
          text: `${top.outlet.name} leads today — ${top.attendancePct}% attendance, ${top.taskPct}% tasks done.`,
          outletId: top.outlet.id,
        });
      }
      if (low && low.outlet.id !== top.outlet.id && (low.delayedTasks > 0 || low.lateCount > 0 || low.taskPct < 60)) {
        list.push({
          tone: 'amber',
          icon: AlertTriangle,
          text: `${low.outlet.name} needs attention — ${low.delayedTasks} delayed, ${low.lateCount} late check-in${low.lateCount === 1 ? '' : 's'}.`,
          outletId: low.outlet.id,
        });
      }
    }
    if (execKpis.lateTotal > 0 && outletScorecards.length < 2) {
      list.push({
        tone: 'amber',
        icon: Clock,
        text: `${execKpis.lateTotal} late check-in${execKpis.lateTotal === 1 ? '' : 's'} today across your team.`,
      });
    }
    if (pendingManagerReviews > 0) {
      list.push({
        tone: 'blue',
        icon: ClipboardCheck,
        text: `${pendingManagerReviews} manager checklist${pendingManagerReviews === 1 ? '' : 's'} waiting for your approval.`,
        actionTab: 'tasks',
        actionSub: 'review',
      });
    }
    if (pendingManagerLeaves > 0) {
      list.push({
        tone: 'amber',
        icon: CalendarOff,
        text: `${pendingManagerLeaves} manager leave request${pendingManagerLeaves === 1 ? '' : 's'} awaiting decision.`,
        actionTab: 'tasks',
        actionSub: 'leave',
      });
    }
    if (execKpis.pendingLeavesAll - pendingManagerLeaves > 0) {
      const staffLeaves = execKpis.pendingLeavesAll - pendingManagerLeaves;
      list.push({
        tone: 'neutral',
        icon: Users,
        text: `${staffLeaves} staff leave request${staffLeaves === 1 ? '' : 's'} pending inside outlets.`,
      });
    }
    if (list.length === 0) {
      list.push({
        tone: 'green',
        icon: Check,
        text: 'All outlets are running smoothly with no escalations right now.',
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
      const { error } = await createManagerAccount({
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
      .map((s) => ({ id: s.id || uid(), text: s.text.trim(), requirePhoto: Boolean(s.requirePhoto), stepType: s.requirePhoto ? 'photo' : 'check' }))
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
    await approveCompletion({
      completion: item.completion,
      managerId: profile.id,
    });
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
    await approveLeaveRequest({
      leave,
      managerId: profile.id,
      sops: managerSops,
    });
    setLeaveBusyId(null);
    loadLeaves();
  };

  const handleRejectLeave = async (leave) => {
    setLeaveBusyId(leave.id);
    await rejectLeaveRequest({
      leave,
      managerId: profile.id,
      reason: leaveRejectReason,
    });
    setLeaveBusyId(null);
    setRejectingLeaveId(null);
    setLeaveRejectReason('');
    loadLeaves();
  };

  const greeting = getTimeGreeting();
  const firstName = (profile?.full_name || 'Owner').split(' ')[0];

  return (
    <div className="w-app w-theme-today own-app">
      <div className="w-shell is-manager">
        {/* Desktop Floating Rail */}
        <aside className="w-sidebar is-manager" aria-label="Owner navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const badge = item.id === 'tasks' ? pendingManagerReviews + pendingManagerLeaves : 0;
            return (
              <button
                key={item.id}
                type="button"
                className={`w-side-btn ${tab === item.id ? 'active' : ''}`}
                onClick={() => {
                  setShowLogs(false);
                  setTab(item.id);
                }}
              >
                <span className="w-side-btn-inner">
                  <Icon size={20} strokeWidth={tab === item.id ? 2.4 : 2} />
                  <span>{item.label}</span>
                </span>
                {badge > 0 && <span className="w-side-badge w-num">{badge}</span>}
              </button>
            );
          })}
        </aside>

        <div style={{ flex: 1, minWidth: 0 }}>
          {/* Minimal Executive Top Bar */}
          <header className="w-topbar m-topbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <span className="w-brand">{restaurant?.name || 'Owner'}</span>
              <span className="own-role-tag">Owner</span>

              <div className="m-outlet-menu-wrap" ref={outletMenuRef}>
                <button
                  type="button"
                  className="m-chip-btn own-outlet-btn"
                  onClick={() => setShowOutletMenu((v) => !v)}
                  aria-haspopup="menu"
                  aria-expanded={showOutletMenu}
                >
                  <Building2 size={13} />
                  <span className="own-outlet-btn-label">
                    {selectedOutletId === 'all' ? 'All outlets' : selectedOutlet?.name || 'Outlet'}
                  </span>
                  <ChevronDown size={13} />
                </button>

                {showOutletMenu && (
                  <div className="m-outlet-dropdown" role="menu">
                    <button
                      type="button"
                      className={`m-outlet-option ${selectedOutletId === 'all' ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedOutletId('all');
                        setShowOutletMenu(false);
                      }}
                    >
                      <span>All outlets ({outlets.length})</span>
                      {selectedOutletId === 'all' && <Check size={15} strokeWidth={2.6} />}
                    </button>
                    {outlets.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        className={`m-outlet-option ${selectedOutletId === o.id ? 'active' : ''}`}
                        onClick={() => {
                          setSelectedOutletId(o.id);
                          setShowOutletMenu(false);
                        }}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {o.name}
                        </span>
                        {selectedOutletId === o.id && <Check size={15} strokeWidth={2.6} />}
                      </button>
                    ))}
                    <div className="m-outlet-divider" />
                    <button
                      type="button"
                      className="m-outlet-option is-manage"
                      onClick={() => {
                        setShowOutletMenu(false);
                        setShowOutletsModal(true);
                      }}
                    >
                      <span>Manage outlets</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              className="w-attendance-strip w-signout-icon-btn"
              onClick={signOut}
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut size={19} color="var(--w-red)" />
            </button>
          </header>

          <main className="w-main m-main own-main">
            {/* ==================== OVERVIEW TAB ==================== */}
            {tab === 'overview' && (
              <div className="own-stack">
                <section className="own-hero">
                  <div>
                    <h1 className="own-hero-title">
                      {greeting}, {firstName}
                    </h1>
                    <p className="own-hero-sub w-num">
                      {selectedOutletId === 'all'
                        ? `${outlets.length} ${outlets.length === 1 ? 'outlet' : 'outlets'} · ${workers.length} staff · ${managers.length} ${managers.length === 1 ? 'manager' : 'managers'}`
                        : `${selectedOutlet?.name || 'Outlet'} live snapshot`}
                    </p>
                  </div>
                  <div className="own-hero-actions">
                    <button
                      type="button"
                      className="own-action-btn"
                      onClick={() => setShowBroadcastModal(true)}
                    >
                      <Megaphone size={15} />
                      <span>Broadcast</span>
                    </button>
                    <button
                      type="button"
                      className="own-action-btn is-primary"
                      onClick={() => setTab('reports')}
                    >
                      <BarChart3 size={15} />
                      <span>Reports</span>
                    </button>
                  </div>
                </section>

                {/* Minimal 2x2 Executive KPI Grid */}
                <section className="own-kpi-grid" aria-label="Key metrics">
                  <div className="own-kpi-card">
                    <span className="own-kpi-label">Attendance</span>
                    <strong className="own-kpi-value w-num">{execKpis.attendancePct}%</strong>
                    <span className="own-kpi-sub w-num">
                      {execKpis.presentTotal}/{execKpis.staffTotal} checked in
                    </span>
                  </div>
                  <div className="own-kpi-card">
                    <span className="own-kpi-label">On-time</span>
                    <strong className="own-kpi-value w-num">{execKpis.onTimePct}%</strong>
                    <span className="own-kpi-sub w-num">
                      {execKpis.lateTotal} late today
                    </span>
                  </div>
                  <div className="own-kpi-card">
                    <span className="own-kpi-label">Tasks done</span>
                    <strong className="own-kpi-value w-num">{execKpis.taskPct}%</strong>
                    <span className="own-kpi-sub w-num">
                      {execKpis.doneTotal}/{execKpis.assignedTotal} completed
                    </span>
                  </div>
                  <div className="own-kpi-card">
                    <span className="own-kpi-label">Delayed &amp; redo</span>
                    <strong
                      className={`own-kpi-value w-num ${
                        execKpis.delayedTotal + execKpis.redoTotal > 0 ? 'is-alert' : ''
                      }`}
                    >
                      {execKpis.delayedTotal + execKpis.redoTotal}
                    </strong>
                    <span className="own-kpi-sub w-num">
                      {execKpis.openIssues} open {execKpis.openIssues === 1 ? 'issue' : 'issues'}
                    </span>
                  </div>
                </section>

                {/* Compact secondary metrics strip */}
                <div className="own-meta-strip w-num">
                  <span>Overtime today: <strong>{formatDurationMinutes(execKpis.overtimeMins)}</strong></span>
                  <span className="own-dot">·</span>
                  <span>Pending leaves: <strong>{execKpis.pendingLeavesAll}</strong></span>
                  <span className="own-dot">·</span>
                  <span>Manager reviews: <strong>{pendingManagerReviews}</strong></span>
                </div>

                {/* Smart Actionable Insights */}
                <section className="own-section">
                  <h2 className="own-section-title">Insights</h2>
                  <div className="own-insights-list">
                    {smartInsights.map((ins, i) => {
                      const Icon = ins.icon;
                      return (
                        <button
                          key={i}
                          type="button"
                          className={`own-insight-row is-${ins.tone}`}
                          onClick={() => {
                            if (ins.outletId) setDrillOutletId(ins.outletId);
                            else if (ins.actionTab) {
                              setTab(ins.actionTab);
                              if (ins.actionSub) setTasksSubTab(ins.actionSub);
                            }
                          }}
                        >
                          <Icon size={16} className="own-insight-icon" />
                          <span className="own-insight-text">{ins.text}</span>
                          {(ins.outletId || ins.actionTab) && <ChevronRight size={15} opacity={0.5} />}
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Outlets Scorecard */}
                <section className="own-section">
                  <div className="own-section-head">
                    <h2 className="own-section-title">Outlets scorecard</h2>
                    <button
                      type="button"
                      className="own-text-btn"
                      onClick={() => {
                        setOutletsSubTab('outlets');
                        setTab('outlets');
                      }}
                    >
                      Manage
                    </button>
                  </div>

                  <div className="own-scorecard-list">
                    {outletScorecards
                      .filter((c) => selectedOutletId === 'all' || c.outlet.id === selectedOutletId)
                      .map((card) => {
                        const alerts = card.delayedTasks + card.redoTasks + card.openIssues;
                        return (
                          <button
                            key={card.outlet.id}
                            type="button"
                            className="own-outlet-card"
                            onClick={() => setDrillOutletId(card.outlet.id)}
                          >
                            <div className="own-outlet-card-top">
                              <div style={{ minWidth: 0, textAlign: 'left' }}>
                                <div className="own-outlet-name">{card.outlet.name}</div>
                                <div className="own-outlet-meta w-num">
                                  {card.managers.length > 0
                                    ? card.managers.map((m) => m.full_name.split(' ')[0]).join(', ')
                                    : 'No manager assigned'}
                                  {' · '}
                                  {card.presentCount}/{card.staffCount} staff in
                                </div>
                              </div>
                              <div className="own-outlet-right">
                                {alerts > 0 && (
                                  <span className="own-alert-num w-num">{alerts} alert{alerts === 1 ? '' : 's'}</span>
                                )}
                                <ChevronRight size={18} color="var(--w-muted)" />
                              </div>
                            </div>

                            <div className="own-progress-pair">
                              <div className="own-bar-group">
                                <div className="own-bar-labels w-num">
                                  <span>Attendance</span>
                                  <strong>{card.attendancePct}%</strong>
                                </div>
                                <div className="own-bar-track">
                                  <div className="own-bar-fill" style={{ width: `${card.attendancePct}%` }} />
                                </div>
                              </div>
                              <div className="own-bar-group">
                                <div className="own-bar-labels w-num">
                                  <span>Tasks</span>
                                  <strong>{card.taskPct}%</strong>
                                </div>
                                <div className="own-bar-track">
                                  <div className="own-bar-fill is-green" style={{ width: `${card.taskPct}%` }} />
                                </div>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                  </div>
                </section>
              </div>
            )}

            {/* ==================== OUTLETS & MANAGERS TAB ==================== */}
            {tab === 'outlets' && (
              <div className="own-stack">
                <div className="own-subtabs">
                  <button
                    type="button"
                    className={`own-subtab ${outletsSubTab === 'managers' ? 'active' : ''}`}
                    onClick={() => setOutletsSubTab('managers')}
                  >
                    Managers ({managers.length})
                  </button>
                  <button
                    type="button"
                    className={`own-subtab ${outletsSubTab === 'outlets' ? 'active' : ''}`}
                    onClick={() => setOutletsSubTab('outlets')}
                  >
                    Outlets ({outlets.length})
                  </button>
                  <button
                    type="button"
                    className={`own-subtab ${outletsSubTab === 'broadcast' ? 'active' : ''}`}
                    onClick={() => setOutletsSubTab('broadcast')}
                  >
                    Broadcast
                  </button>
                </div>

                {outletsSubTab === 'managers' && (
                  <div className="own-stack">
                    <div className="own-section-head">
                      <h2 className="own-section-title">Managers</h2>
                      <button type="button" className="own-action-btn is-primary" onClick={openAddManager}>
                        <Plus size={15} />
                        <span>Add manager</span>
                      </button>
                    </div>

                    {managers.length === 0 ? (
                      <div className="own-empty-card">
                        <div className="own-empty-title">No managers yet</div>
                        <div className="own-empty-sub">Add one or more managers and assign each to specific outlets.</div>
                      </div>
                    ) : (
                      <div className="own-list">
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
                            ? 'Checked out'
                            : logToday
                            ? 'Checked in'
                            : 'Offline';
                          const statusClass = logToday?.checked_out_at
                            ? 'is-neutral'
                            : logToday
                            ? 'is-green'
                            : 'is-muted';

                          return (
                            <div key={mgr.id} className="own-item-card">
                              <div className="own-item-main">
                                <div className="own-avatar">{(mgr.full_name || 'M')[0].toUpperCase()}</div>
                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <div className="own-item-title">{mgr.full_name}</div>
                                  <div className="own-item-sub">
                                    {mgr.worker_role || 'Outlet Manager'} · {mgr.phone}
                                  </div>
                                  <div className="own-item-meta">{assignedNames}</div>
                                </div>
                                <span className={`own-status-text ${statusClass}`}>{statusText}</span>
                              </div>
                              <div className="own-item-actions">
                                <button type="button" className="own-mini-btn" onClick={() => openEditManager(mgr)}>
                                  <Edit3 size={14} />
                                  <span>Edit outlets</span>
                                </button>
                                {confirmRemoveMgrId === mgr.id ? (
                                  <button
                                    type="button"
                                    className="own-mini-btn is-danger"
                                    onClick={() => handleRemoveManager(mgr.id)}
                                  >
                                    Confirm remove
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="own-mini-btn is-muted"
                                    onClick={() => setConfirmRemoveMgrId(mgr.id)}
                                  >
                                    <Trash2 size={14} />
                                    <span>Remove</span>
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
                  <div className="own-stack">
                    <div className="own-section-head">
                      <h2 className="own-section-title">All outlets</h2>
                      <button
                        type="button"
                        className="own-action-btn is-primary"
                        onClick={() => setShowOutletsModal(true)}
                      >
                        <Plus size={15} />
                        <span>Manage outlets</span>
                      </button>
                    </div>
                    <div className="own-list">
                      {outletScorecards.map((card) => (
                        <div key={card.outlet.id} className="own-item-card">
                          <div className="own-item-main">
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div className="own-item-title">{card.outlet.name}</div>
                              <div className="own-item-sub">
                                {card.outlet.address || 'No address added'} · {card.outlet.radius_meters || 150}m radius
                              </div>
                              <div className="own-item-meta w-num">
                                {card.staffCount} staff · {card.managers.length} manager{card.managers.length === 1 ? '' : 's'}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="own-action-btn"
                              onClick={() => setDrillOutletId(card.outlet.id)}
                            >
                              <span>Open outlet</span>
                              <ChevronRight size={15} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {outletsSubTab === 'broadcast' && (
                  <NoticesSection
                    notices={notices}
                    acks={noticeAcks}
                    workers={allProfiles.filter((p) => p.role !== 'owner')}
                    restaurantId={profile.restaurant_id}
                    managerId={profile.id}
                    onChange={loadNotices}
                  />
                )}
              </div>
            )}

            {/* ==================== MANAGER TASKS & LEAVE TAB ==================== */}
            {tab === 'tasks' && (
              <div className="own-stack">
                <div className="own-subtabs">
                  <button
                    type="button"
                    className={`own-subtab ${tasksSubTab === 'checklists' ? 'active' : ''}`}
                    onClick={() => setTasksSubTab('checklists')}
                  >
                    Checklists ({managerSops.length})
                  </button>
                  <button
                    type="button"
                    className={`own-subtab ${tasksSubTab === 'review' ? 'active' : ''}`}
                    onClick={() => setTasksSubTab('review')}
                  >
                    Review ({pendingManagerReviews})
                  </button>
                  <button
                    type="button"
                    className={`own-subtab ${tasksSubTab === 'leave' ? 'active' : ''}`}
                    onClick={() => setTasksSubTab('leave')}
                  >
                    Leave ({pendingManagerLeaves})
                  </button>
                </div>

                {tasksSubTab === 'checklists' && (
                  <div className="own-stack">
                    <div className="own-section-head">
                      <h2 className="own-section-title">Manager checklists</h2>
                      <button
                        type="button"
                        className="own-action-btn is-primary"
                        onClick={openAddManagerTask}
                      >
                        <Plus size={15} />
                        <span>New task</span>
                      </button>
                    </div>

                    {managerSops.length === 0 ? (
                      <div className="own-empty-card">
                        <div className="own-empty-title">No manager tasks yet</div>
                        <div className="own-empty-sub">
                          Create cash audits, stock checks, or closing sign-offs for your managers.
                        </div>
                      </div>
                    ) : (
                      <div className="own-list">
                        {managerSops.map((sop) => {
                          const due = getSopDueTime(sop);
                          const assigneeNames = (sop.assigned_to || [])
                            .map((id) => managers.find((m) => m.id === id)?.full_name?.split(' ')[0])
                            .filter(Boolean)
                            .join(', ');
                          return (
                            <div key={sop.id} className="own-item-card">
                              <div className="own-item-main">
                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <div className="own-item-title">{sop.title}</div>
                                  <div className="own-item-sub w-num">
                                    {sop.type === 'onetime' ? 'One-time' : 'Daily'}
                                    {due ? ` · Due ${formatDueTime(due)}` : ''}
                                    {' · '}
                                    {(sop.steps || []).length} steps
                                  </div>
                                  <div className="own-item-meta">
                                    {assigneeNames || 'Unassigned'}
                                  </div>
                                </div>
                                <div style={{ display: 'flex', gap: 6 }}>
                                  <button type="button" className="own-mini-btn" onClick={() => openEditManagerTask(sop)}>
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    className="own-mini-btn is-muted"
                                    onClick={() => handleArchiveManagerTask(sop.id)}
                                  >
                                    <Trash2 size={14} />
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
                  <div className="own-stack">
                    <h2 className="own-section-title">Submitted by managers</h2>
                    {managerReviewItems.length === 0 ? (
                      <div className="own-empty-card">
                        <div className="own-empty-title">Nothing to review</div>
                        <div className="own-empty-sub">Manager checklist submissions will show up here.</div>
                      </div>
                    ) : (
                      <div className="own-list">
                        {managerReviewItems.map((item) => {
                          const st = item.review?.status || 'pending';
                          return (
                            <div key={item.completion.id} className="own-item-card">
                              <div className="own-item-main">
                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <div className="own-item-title">{item.sop.title}</div>
                                  <div className="own-item-sub">
                                    {item.manager.full_name} ·{' '}
                                    {new Date(item.completion.completed_at).toLocaleTimeString([], {
                                      hour: 'numeric',
                                      minute: '2-digit',
                                    })}
                                  </div>
                                </div>
                                <span
                                  className={`own-status-text ${
                                    st === 'approved' ? 'is-green' : st === 'rejected' ? 'is-red' : 'is-amber'
                                  }`}
                                >
                                  {st === 'approved' ? 'Approved' : st === 'rejected' ? 'Redo' : 'Pending'}
                                </span>
                              </div>
                              {st !== 'approved' && (
                                <div className="own-item-actions">
                                  <button
                                    type="button"
                                    className="own-action-btn is-primary"
                                    disabled={reviewBusy}
                                    onClick={() => handleApproveManagerSub(item)}
                                  >
                                    <ShieldCheck size={14} />
                                    <span>Approve</span>
                                  </button>
                                  <button
                                    type="button"
                                    className="own-mini-btn is-danger"
                                    onClick={() => {
                                      setReviewingItem(item);
                                      setRedoReason('');
                                    }}
                                  >
                                    <XCircle size={14} />
                                    <span>Send redo</span>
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

                {tasksSubTab === 'leave' && (
                  <div className="own-stack">
                    <h2 className="own-section-title">Manager leave requests</h2>
                    {managerLeaveRequests.length === 0 ? (
                      <div className="own-empty-card">
                        <div className="own-empty-title">No manager leave requests</div>
                        <div className="own-empty-sub">Manager leave applications route here for owner approval.</div>
                      </div>
                    ) : (
                      <div className="own-list">
                        {managerLeaveRequests.map((lv) => {
                          const mgr = managers.find((m) => m.id === lv.worker_id);
                          return (
                            <div key={lv.id} className="own-item-card">
                              <div className="own-item-main">
                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <div className="own-item-title">{mgr?.full_name || 'Manager'}</div>
                                  <div className="own-item-sub w-num">
                                    {formatDateRangeShort(lv.start_date, lv.end_date)}
                                  </div>
                                  <div className="own-item-meta">{lv.reason}</div>
                                  {lv.status === 'rejected' && lv.manager_reason && (
                                    <div className="m-leave-reject-note">Reason: {lv.manager_reason}</div>
                                  )}
                                </div>
                                <span
                                  className={`own-status-text ${
                                    lv.status === 'approved' ? 'is-green' : lv.status === 'rejected' ? 'is-red' : 'is-amber'
                                  }`}
                                >
                                  {lv.status}
                                </span>
                              </div>
                              {lv.status === 'pending' && (
                                rejectingLeaveId === lv.id ? (
                                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                                    <input
                                      className="w-input"
                                      placeholder="Reason for rejecting..."
                                      value={leaveRejectReason}
                                      onChange={(e) => setLeaveRejectReason(e.target.value)}
                                    />
                                    <button
                                      type="button"
                                      className="own-mini-btn is-danger"
                                      disabled={leaveBusyId === lv.id}
                                      onClick={() => handleRejectLeave(lv)}
                                    >
                                      Send
                                    </button>
                                  </div>
                                ) : (
                                  <div className="own-item-actions">
                                    <button
                                      type="button"
                                      className="own-action-btn is-primary"
                                      disabled={leaveBusyId === lv.id}
                                      onClick={() => handleApproveLeave(lv)}
                                    >
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      className="own-mini-btn is-danger"
                                      onClick={() => {
                                        setRejectingLeaveId(lv.id);
                                        setLeaveRejectReason('');
                                      }}
                                    >
                                      Reject
                                    </button>
                                  </div>
                                )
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

            {/* ==================== REPORTS & LOGS TAB ==================== */}
            {tab === 'reports' && (
              showLogs ? (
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
                />
              ) : (
                <div className="own-stack">
                  <div className="own-section-head">
                    <span className="own-outlet-meta">
                      {selectedOutletId === 'all' ? 'Combined across all outlets' : `Filtered: ${selectedOutlet?.name || ''}`}
                    </span>
                    <button
                      type="button"
                      className="own-action-btn"
                      onClick={() => setShowLogs(true)}
                    >
                      <ScrollText size={15} />
                      <span>Activity logs</span>
                    </button>
                  </div>
                  <ReportsPage
                    onBack={() => setTab('overview')}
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
              )
            )}
          </main>
        </div>

        {/* Bottom Navigation */}
        <nav className="w-bottom-nav is-manager" aria-label="Owner bottom navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            const badge = item.id === 'tasks' ? pendingManagerReviews + pendingManagerLeaves : 0;
            return (
              <button
                key={item.id}
                type="button"
                className={`w-nav-item ${active ? 'active' : ''}`}
                onClick={() => {
                  setShowLogs(false);
                  setTab(item.id);
                }}
              >
                <Icon size={23} strokeWidth={active ? 2.5 : 2} />
                <span>{item.label}</span>
                {badge > 0 && <span className="m-nav-badge w-num">{badge}</span>}
                <span className="w-nav-indicator" aria-hidden="true" />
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
            <div className="own-section-head" style={{ marginBottom: 6 }}>
              <span className="w-label" style={{ margin: 0 }}>Steps</span>
              <button
                type="button"
                className="own-text-btn"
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
