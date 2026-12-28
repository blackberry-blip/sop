import { useState, useMemo, useRef, useEffect } from 'react';
import {
  Plus,
  Trash2,
  X,
  Check,
  Edit3,
  QrCode,
  Search,
  SlidersHorizontal,
  UtensilsCrossed,
  AlertTriangle,
  Clock,
  LogOut,
  UserX,
  CalendarClock,
  Timer,
  History,
  ArrowRightLeft,
  CalendarOff,
  Briefcase,
  Archive,
  ArchiveRestore,
  KeyRound,
  Copy,
  RefreshCw,
} from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import { createWorker, generateTempPassword, resetWorkerPassword, todayKey } from '../lib/api.js';
import {
  isWorkerArchived,
  getWorkerArchivedAt,
  setWorkerArchived,
  clearWorkerArchiveFallback,
  WORKER_ARCHIVE_EVENT,
} from '../lib/workerArchive.js';
import {
  DEFAULT_DEPARTMENTS,
  getWorkerDepartment,
  getDepartmentColor,
  saveWorkerDepartmentFallback,
  deleteWorkerDepartmentFallback,
  addCustomDepartment,
  getKnownDepartments,
} from '../lib/departments.js';
import { getEntityOutletId, saveEntityOutletFallback } from '../lib/outlets.js';
import {
  getWorkerWorkHours,
  saveWorkerWorkHoursFallback,
  deleteWorkerWorkHoursFallback,
  isMissingWorkHoursColumnError,
  evaluateEarlyCheckOut,
} from '../lib/attendance.js';
import {
  getWorkerLunchSchedule,
  getTodayLunchReturn,
  evaluateLunchStatus,
  saveWorkerLunchSchedule,
  deleteWorkerLunchScheduleFallback,
  normalizeLunchSchedule,
  addMinutesToHHMM,
  computeLunchDurationMinutes,
  formatLunchWindowLabel,
  formatCountdownClock,
  LUNCH_CHANGED_EVENT,
} from '../lib/lunchBreak.js';
import {
  getOpenToWorkStatus,
  hasVerifiedWorkPassport,
  OPEN_TO_WORK_EVENT,
} from '../lib/workPassport.js';
import VerifiedBadge from './VerifiedBadge.jsx';
import {
  getWorkerShift,
  saveWorkerShift,
  deleteWorkerShiftFallback,
  normalizeShiftSchedule,
  formatShiftLabel,
  evaluateShiftAttendance,
  SHIFT_CHANGED_EVENT,
} from '../lib/shifts.js';
import { formatDueTime } from '../lib/dueTime.js';
import {
  getWorkerCanHandover,
  saveWorkerCanHandover,
  deleteWorkerHandoverFallback,
  listTaskHandovers,
  createTaskHandover,
  isHandoverActiveOnDate,
  HANDOVERS_CHANGED_EVENT,
} from '../lib/handovers.js';
import { isWorkerOnApprovedLeave } from '../lib/leaves.js';
import InAppSelect from './InAppSelect.jsx';
import StaffDetailsModal from './StaffDetailsModal.jsx';

const EMPTY_SHIFT_FIELDS = {
  startTime: '',
  endTime: '',
};

const EMPTY_LUNCH_FIELDS = {
  enabled: false,
  mode: 'range', // 'range' | 'duration'
  startTime: '13:00',
  endTime: '13:45',
  durationMinutes: '45',
};

const STATUS_FILTER_OPTIONS = [
  { id: 'all', label: 'All staff' },
  { id: 'present', label: 'Present today' },
  { id: 'on_duty', label: 'On duty' },
  { id: 'lunch', label: 'On lunch / break' },
  { id: 'lunch_overdue', label: 'Lunch late' },
  { id: 'overtime', label: 'Overtime' },
  { id: 'checked_out', label: 'Checked out' },
  { id: 'on_leave', label: 'On leave' },
  { id: 'scheduled', label: 'Not due yet' },
  { id: 'absent', label: 'Absent' },
];

const STATUS_PRIORITY = {
  absent: 0,
  lunch_overdue: 1,
  lunch: 2,
  on_duty: 3,
  checked_out: 4,
  on_leave: 5,
  scheduled: 6,
};

function getOriginFromEvent(e) {
  const rect = e?.currentTarget?.getBoundingClientRect?.();
  if (!rect) return null;
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function formatShortTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

export default function WorkersManager({
  workers,
  sops = [],
  completions = [],
  attendanceLogs = [],
  leaves = [],
  handovers: handoversProp = null,
  restaurantId,
  managerId,
  outlets = [],
  activeOutletId = 'all',
  onOpenAttendanceQr,
  onOpenLogs,
  onChange,
}) {
  const [selectedDept, setSelectedDept] = useState('All');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [groupByMode, setGroupByMode] = useState('department'); // 'department' | 'status'
  const [deptTick, setDeptTick] = useState(0);
  const [lunchTick, setLunchTick] = useState(0);
  const [shiftTick, setShiftTick] = useState(0);
  const [archiveTick, setArchiveTick] = useState(0);
  const [archiveTab, setArchiveTab] = useState('active'); // 'active' | 'archived'
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [showAdd, setShowAdd] = useState(false);
  const [addOrigin, setAddOrigin] = useState(null);
  const [addClosing, setAddClosing] = useState(false);

  const [viewingWorker, setViewingWorker] = useState(null);
  const [viewOrigin, setViewOrigin] = useState(null);
  const [viewClosing, setViewClosing] = useState(false);

  const [editingWorker, setEditingWorker] = useState(null);
  const [editOrigin, setEditOrigin] = useState(null);
  const [editClosing, setEditClosing] = useState(false);

  const [handoverWorker, setHandoverWorker] = useState(null);
  const [handoverTargets, setHandoverTargets] = useState([]);
  const [handoverBusy, setHandoverBusy] = useState(false);
  const [handoverErr, setHandoverErr] = useState('');
  const [handoverTick, setHandoverTick] = useState(0);
  const [liveHandovers, setLiveHandovers] = useState([]);

  const [form, setForm] = useState({
    name: '',
    phone: '',
    password: '',
    workerRole: '',
    department: 'Kitchen',
    outletId: '',
    workHours: '',
    canHandover: false,
    shift: { ...EMPTY_SHIFT_FIELDS },
    lunch: { ...EMPTY_LUNCH_FIELDS },
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const addTimerRef = useRef(null);
  const viewTimerRef = useRef(null);
  const editTimerRef = useRef(null);
  const filterWrapRef = useRef(null);

  useEffect(() => {
    return () => {
      if (addTimerRef.current) window.clearTimeout(addTimerRef.current);
      if (viewTimerRef.current) window.clearTimeout(viewTimerRef.current);
      if (editTimerRef.current) window.clearTimeout(editTimerRef.current);
    };
  }, []);

  // Listen for lunch & shift updates across tabs
  useEffect(() => {
    const onLunch = () => {
      setLunchTick((t) => t + 1);
      setNowTick(Date.now());
    };
    const onShift = () => {
      setShiftTick((t) => t + 1);
      setNowTick(Date.now());
    };
    const onHandover = () => setHandoverTick((t) => t + 1);
    const onOpenToWork = () => setNowTick(Date.now());
    const onArchive = () => setArchiveTick((t) => t + 1);
    const onStorage = (e) => {
      const k = e?.key;
      if (k === 'sop_fast_staff_lunch_v1' || k === 'sop_fast_lunch_returns_v1') {
        onLunch();
      } else if (k === 'sop_fast_staff_shift_v1') {
        onShift();
      } else if (k === 'sop_fast_open_to_work_v1') {
        onOpenToWork();
      }
    };
    window.addEventListener(LUNCH_CHANGED_EVENT, onLunch);
    window.addEventListener(SHIFT_CHANGED_EVENT, onShift);
    window.addEventListener(HANDOVERS_CHANGED_EVENT, onHandover);
    window.addEventListener(OPEN_TO_WORK_EVENT, onOpenToWork);
    window.addEventListener(WORKER_ARCHIVE_EVENT, onArchive);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(LUNCH_CHANGED_EVENT, onLunch);
      window.removeEventListener(SHIFT_CHANGED_EVENT, onShift);
      window.removeEventListener(HANDOVERS_CHANGED_EVENT, onHandover);
      window.removeEventListener(OPEN_TO_WORK_EVENT, onOpenToWork);
      window.removeEventListener(WORKER_ARCHIVE_EVENT, onArchive);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Close filter popover when clicking outside or pressing Escape
  useEffect(() => {
    if (!showFilters) return;
    const onDocClick = (e) => {
      if (filterWrapRef.current && !filterWrapRef.current.contains(e.target)) {
        setShowFilters(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setShowFilters(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [showFilters]);

  useEffect(() => {
    let active = true;
    const effectiveRestaurantId = restaurantId || workers[0]?.restaurant_id || '';
    if (!effectiveRestaurantId) {
      setLiveHandovers([]);
      return undefined;
    }
    listTaskHandovers({ restaurantId: effectiveRestaurantId }).then(({ data }) => {
      if (active) setLiveHandovers(Array.isArray(data) ? data : []);
    });
    return () => {
      active = false;
    };
  }, [restaurantId, workers, handoverTick]);

  const effectiveHandovers = useMemo(() => {
    const byId = new Map();
    if (Array.isArray(handoversProp)) {
      handoversProp.forEach((h) => {
        if (h?.id && h.status !== 'cancelled') byId.set(h.id, h);
      });
    }
    liveHandovers.forEach((h) => {
      if (h?.id && h.status !== 'cancelled') byId.set(h.id, h);
    });
    return Array.from(byId.values());
  }, [handoversProp, liveHandovers]);

  const todayStr = todayKey();
  const checkedInTodayMap = useMemo(() => {
    const map = new Map();
    attendanceLogs.forEach((l) => {
      if (l.day_key === todayStr && l.worker_id && !map.has(l.worker_id)) {
        map.set(l.worker_id, l);
      }
    });
    return map;
  }, [attendanceLogs, todayStr]);

  // Partition active vs archived workers so archived staff preserve history
  // without polluting today's active team counts or attendance metrics.
  const activeWorkers = useMemo(
    () => workers.filter((w) => !isWorkerArchived(w)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workers, archiveTick]
  );
  const archivedWorkers = useMemo(
    () => workers.filter((w) => isWorkerArchived(w)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workers, archiveTick]
  );

  // Compute live operational status for every active team member
  const workerRecords = useMemo(() => {
    return activeWorkers.map((w) => {
      const dept = getWorkerDepartment(w);
      const todayLog = checkedInTodayMap.get(w.id) || null;
      const lunchSchedule = getWorkerLunchSchedule(w);
      const lunchReturnedAt = getTodayLunchReturn(w.id, todayStr, todayLog);
      const lunchStatus = evaluateLunchStatus(lunchSchedule, nowTick, lunchReturnedAt);
      const isCheckedIn = Boolean(todayLog && !todayLog.checked_out_at);
      const isCheckedOut = Boolean(todayLog && todayLog.checked_out_at);
      const isOnLunch =
        isCheckedIn &&
        !lunchReturnedAt &&
        (lunchStatus.phase === 'active' || lunchStatus.phase === 'warning');
      const isLunchOverdue =
        isCheckedIn &&
        !lunchReturnedAt &&
        lunchStatus.phase === 'overdue';

      const shift = getWorkerShift(w);
      const workHours = getWorkerWorkHours(w);
      const shiftEval = evaluateShiftAttendance({
        log: todayLog,
        shift,
        workHours,
        dayKey: todayStr,
        nowMs: nowTick,
      });

      const approvedLeaveToday = isWorkerOnApprovedLeave(leaves, w.id, todayStr);
      let liveStatus = shiftEval.status; // 'scheduled' | 'absent' | 'on_duty' | 'checked_out'
      if (isCheckedOut) liveStatus = 'checked_out';
      else if (isLunchOverdue) liveStatus = 'lunch_overdue';
      else if (isOnLunch) liveStatus = 'lunch';
      else if (isCheckedIn) liveStatus = 'on_duty';
      else if (approvedLeaveToday) liveStatus = 'on_leave';

      const earlyOut = isCheckedOut ? evaluateEarlyCheckOut(todayLog, workHours) : null;

      return {
        worker: w,
        dept,
        deptColor: getDepartmentColor(dept),
        todayLog,
        approvedLeaveToday,
        shift,
        shiftEval,
        isOvertime: shiftEval.isOvertime,
        isLateCheckIn: shiftEval.isLateCheckIn,
        lunchSchedule,
        lunchReturnedAt,
        lunchStatus,
        liveStatus,
        isPresentToday: Boolean(todayLog) || isOnLunch || isLunchOverdue,
        earlyOut,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkers, checkedInTodayMap, leaves, todayStr, nowTick, lunchTick, shiftTick]);

  const presentWorkerIds = useMemo(() => {
    const ids = new Set();
    workerRecords.forEach((r) => {
      const isPresentNow =
        (r.liveStatus === 'on_duty' || r.liveStatus === 'lunch' || r.liveStatus === 'lunch_overdue') &&
        !r.approvedLeaveToday &&
        !r.todayLog?.checked_out_at;
      if (isPresentNow) ids.add(r.worker.id);
    });
    return ids;
  }, [workerRecords]);

  const workerNameById = useMemo(() => {
    const map = new Map();
    workers.forEach((w) => map.set(w.id, String(w.full_name || '').trim()));
    return map;
  }, [workers]);

  const outgoingHandoverByWorker = useMemo(() => {
    const map = new Map();
    effectiveHandovers.forEach((h) => {
      if (!isHandoverActiveOnDate(h, todayStr)) return;
      if (!h.from_worker_id) return;
      if (!map.has(h.from_worker_id)) {
        map.set(h.from_worker_id, { sopIds: new Set(), toIds: new Set(), count: 0 });
      }
      const entry = map.get(h.from_worker_id);
      if (h.sop_id) entry.sopIds.add(h.sop_id);
      if (h.to_worker_id) entry.toIds.add(h.to_worker_id);
      entry.count += 1;
    });
    return map;
  }, [effectiveHandovers, todayStr]);

  const anyOnLunch = useMemo(
    () => workerRecords.some((r) => r.liveStatus === 'lunch' || r.liveStatus === 'lunch_overdue'),
    [workerRecords]
  );

  // Tick every 1s when someone is on lunch so timers stay live, otherwise every 20s
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), anyOnLunch ? 1000 : 20000);
    return () => window.clearInterval(id);
  }, [anyOnLunch]);

  const statusCounts = useMemo(() => {
    const counts = {
      all: workerRecords.length,
      present: 0,
      on_duty: 0,
      lunch: 0,
      lunch_overdue: 0,
      overtime: 0,
      checked_out: 0,
      on_leave: 0,
      scheduled: 0,
      absent: 0,
    };
    workerRecords.forEach((r) => {
      if (counts[r.liveStatus] !== undefined) counts[r.liveStatus] += 1;
      if (r.liveStatus === 'on_duty' || r.liveStatus === 'lunch' || r.liveStatus === 'lunch_overdue') {
        counts.present += 1;
      }
      if (r.isOvertime) counts.overtime += 1;
    });
    return counts;
  }, [workerRecords]);

  const knownDepartments = useMemo(() => {
    const set = new Set([...DEFAULT_DEPARTMENTS, ...getKnownDepartments(sops)]);
    workers.forEach((w) => set.add(getWorkerDepartment(w)));
    return Array.from(set);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workers, sops, deptTick]);

  const handleAddCustomDept = (deptName) => {
    const clean = String(deptName || '').trim();
    if (!clean) return;
    addCustomDepartment(clean);
    setDeptTick((t) => t + 1);
  };

  const activeDepartments = useMemo(() => {
    const counts = new Map();
    workerRecords.forEach((r) => {
      counts.set(r.dept, (counts.get(r.dept) || 0) + 1);
    });
    return Array.from(counts.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [workerRecords]);

  const matchesStatus = (rec, filter) => {
    if (filter === 'all') return true;
    if (filter === 'present') {
      return rec.liveStatus === 'on_duty' || rec.liveStatus === 'lunch' || rec.liveStatus === 'lunch_overdue';
    }
    if (filter === 'lunch') {
      return rec.liveStatus === 'lunch' || rec.liveStatus === 'lunch_overdue';
    }
    if (filter === 'overtime') {
      return Boolean(rec.isOvertime);
    }
    return rec.liveStatus === filter;
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredRecords = useMemo(() => {
    return workerRecords
      .filter((r) => {
        if (selectedDept !== 'All' && r.dept !== selectedDept) return false;
        if (!matchesStatus(r, statusFilter)) return false;
        if (normalizedQuery) {
          const hay = [
            r.worker.full_name,
            r.worker.phone,
            r.worker.worker_role,
            r.dept,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(normalizedQuery)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const pa = STATUS_PRIORITY[a.liveStatus] ?? 9;
        const pb = STATUS_PRIORITY[b.liveStatus] ?? 9;
        if (pa !== pb) return pa - pb;
        return String(a.worker.full_name || '').localeCompare(String(b.worker.full_name || ''));
      });
  }, [workerRecords, selectedDept, statusFilter, normalizedQuery]);

  const groupedSections = useMemo(() => {
    if (groupByMode === 'status') {
      const buckets = [
        { key: 'absent', label: 'Absent today' },
        { key: 'lunch_overdue', label: 'Lunch overdue' },
        { key: 'lunch', label: 'On lunch / Break' },
        { key: 'on_duty', label: 'On duty' },
        { key: 'checked_out', label: 'Checked out' },
        { key: 'on_leave', label: 'On approved leave' },
        { key: 'scheduled', label: 'Not due yet' },
      ];
      return buckets
        .map((b) => [b.label, filteredRecords.filter((r) => r.liveStatus === b.key)])
        .filter(([, list]) => list.length > 0);
    }
    const map = new Map();
    filteredRecords.forEach((r) => {
      if (!map.has(r.dept)) map.set(r.dept, []);
      map.get(r.dept).push(r);
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filteredRecords, groupByMode]);

  const activeFilterCount =
    (selectedDept !== 'All' ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0) +
    (groupByMode !== 'department' ? 1 : 0);

  const hasAnyActiveFilter =
    selectedDept !== 'All' || statusFilter !== 'all' || Boolean(normalizedQuery);

  const clearAllFilters = () => {
    setSelectedDept('All');
    setStatusFilter('all');
    setSearchQuery('');
    setGroupByMode('department');
  };

  const openAdd = (e) => {
    if (addTimerRef.current) window.clearTimeout(addTimerRef.current);
    setError('');
    setForm({
      name: '',
      phone: '',
      password: '',
      workerRole: '',
      department: selectedDept !== 'All' ? selectedDept : 'Kitchen',
      outletId: activeOutletId !== 'all' ? activeOutletId : outlets[0]?.id || '',
      workHours: '',
      canHandover: false,
      shift: { ...EMPTY_SHIFT_FIELDS },
      lunch: { ...EMPTY_LUNCH_FIELDS },
    });
    setAddOrigin(getOriginFromEvent(e));
    setAddClosing(false);
    setShowAdd(true);
  };

  const closeAdd = () => {
    if (addTimerRef.current) window.clearTimeout(addTimerRef.current);
    setAddClosing(true);
    addTimerRef.current = window.setTimeout(() => {
      setShowAdd(false);
      setAddClosing(false);
      setError('');
      addTimerRef.current = null;
    }, 220);
  };

  const openView = (worker, e) => {
    if (viewTimerRef.current) window.clearTimeout(viewTimerRef.current);
    setViewOrigin(getOriginFromEvent(e));
    setViewClosing(false);
    setViewingWorker(worker);
  };

  const closeView = () => {
    if (viewTimerRef.current) window.clearTimeout(viewTimerRef.current);
    setViewClosing(true);
    viewTimerRef.current = window.setTimeout(() => {
      setViewingWorker(null);
      setViewClosing(false);
      viewTimerRef.current = null;
    }, 220);
  };

  const openEdit = (worker, e) => {
    if (editTimerRef.current) window.clearTimeout(editTimerRef.current);
    setError('');
    setEditOrigin(e ? getOriginFromEvent(e) : viewOrigin);
    setEditClosing(false);
    const existingHours = getWorkerWorkHours(worker);
    const existingShift = getWorkerShift(worker);
    const existingLunch = getWorkerLunchSchedule(worker);
    setEditingWorker({
      id: worker.id,
      full_name: worker.full_name || '',
      phone: worker.phone || '',
      worker_role: worker.worker_role || '',
      department: getWorkerDepartment(worker),
      outlet_id: getEntityOutletId('worker', worker, outlets[0]?.id || ''),
      work_hours: existingHours ? String(existingHours) : '',
      can_handover: getWorkerCanHandover(worker),
      archived: isWorkerArchived(worker),
      shift: existingShift
        ? {
            startTime: existingShift.startTime || '',
            endTime: existingShift.endTime || '',
          }
        : { ...EMPTY_SHIFT_FIELDS },
      lunch: existingLunch
        ? {
            enabled: true,
            mode: 'range',
            startTime: existingLunch.startTime,
            endTime: existingLunch.endTime,
            durationMinutes: String(existingLunch.durationMinutes),
          }
        : { ...EMPTY_LUNCH_FIELDS },
    });
  };

  const closeEdit = () => {
    if (editTimerRef.current) window.clearTimeout(editTimerRef.current);
    setEditClosing(true);
    editTimerRef.current = window.setTimeout(() => {
      setEditingWorker(null);
      setEditClosing(false);
      setError('');
      editTimerRef.current = null;
    }, 220);
  };

  const add = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.phone.trim() || !form.password) {
      setError('Name, phone, and password are required.');
      return;
    }
    if (form.password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    const normalizedShift = normalizeShiftSchedule(form.shift);
    const hasShiftInput = Boolean(form.shift?.startTime || form.shift?.endTime);
    if (hasShiftInput && !normalizedShift) {
      setError('Enter valid check-in and check-out times.');
      return;
    }
    const normalizedLunch = normalizeLunchSchedule(form.lunch);
    if (form.lunch?.enabled && !normalizedLunch) {
      setError('Enter a valid lunch break time (1 to 240 minutes).');
      return;
    }
    setBusy(true);
    setError('');
    const cleanPhone = form.phone.trim();
    const createRes = await createWorker({
      name: form.name.trim(),
      phone: cleanPhone,
      password: form.password,
      workerRole: form.workerRole.trim(),
    });
    setBusy(false);
    if (createRes?.error) {
      setError(createRes.error.message || 'Could not add staff member.');
      return;
    }
    const newId = createRes?.workerId || createRes?.data?.workerId;
    if (newId && form.department) {
      addCustomDepartment(form.department);
      saveWorkerDepartmentFallback(newId, form.department);
    }
    if (newId && form.outletId) {
      saveEntityOutletFallback('worker', newId, form.outletId);
    }
    const parsedHours = Number(form.workHours);
    if (newId && form.workHours !== '' && Number.isFinite(parsedHours) && parsedHours > 0) {
      saveWorkerWorkHoursFallback(newId, parsedHours);
      await supabase.from('profiles').update({ work_hours: parsedHours }).eq('id', newId);
    }
    if (newId && normalizedShift) {
      await saveWorkerShift(newId, normalizedShift);
    }
    if (newId && normalizedLunch) {
      await saveWorkerLunchSchedule(newId, normalizedLunch);
    }
    if (newId) {
      await saveWorkerCanHandover(newId, Boolean(form.canHandover));
    }
    closeAdd();
    onChange();
  };

  const saveEdit = async (updated) => {
    if (!updated.full_name.trim() || !updated.phone.trim()) {
      setError('Name and phone are required.');
      return;
    }
    const rawHours = String(updated.work_hours ?? '').trim();
    const parsedHours = rawHours === '' ? null : Number(rawHours);
    if (parsedHours !== null && (!Number.isFinite(parsedHours) || parsedHours <= 0 || parsedHours > 24)) {
      setError('Work hours must be between 0.5 and 24.');
      return;
    }
    setBusy(true);
    setError('');
    const basePayload = {
      full_name: updated.full_name.trim(),
      phone: updated.phone.trim(),
      worker_role: updated.worker_role.trim() || null,
    };
    let { error: updErr } = await supabase
      .from('profiles')
      .update({ ...basePayload, work_hours: parsedHours })
      .eq('id', updated.id);
    if (updErr && isMissingWorkHoursColumnError(updErr)) {
      ({ error: updErr } = await supabase
        .from('profiles')
        .update(basePayload)
        .eq('id', updated.id));
    }
    setBusy(false);
    if (updErr) {
      setError(updErr.message || 'Could not update staff details.');
      return;
    }
    const normalizedShift = normalizeShiftSchedule(updated.shift);
    const hasShiftInput = Boolean(updated.shift?.startTime || updated.shift?.endTime);
    if (hasShiftInput && !normalizedShift) {
      setError('Enter valid check-in and check-out times.');
      return;
    }
    const normalizedLunch = normalizeLunchSchedule(updated.lunch);
    if (updated.lunch?.enabled && !normalizedLunch) {
      setError('Enter a valid lunch break time (1 to 240 minutes).');
      return;
    }
    const dept = (updated.department || 'General').trim() || 'General';
    addCustomDepartment(dept);
    saveWorkerDepartmentFallback(updated.id, dept);
    saveEntityOutletFallback('worker', updated.id, updated.outlet_id || null);
    saveWorkerWorkHoursFallback(updated.id, parsedHours);
    await saveWorkerShift(updated.id, normalizedShift);
    await saveWorkerLunchSchedule(updated.id, normalizedLunch);
    await saveWorkerCanHandover(updated.id, Boolean(updated.can_handover));
    closeEdit();
    onChange();
  };

  const archive = async (id) => {
    setBusy(true);
    setError('');
    const { error: arcErr } = await setWorkerArchived(id, true);
    setBusy(false);
    if (arcErr) {
      setError(arcErr.message || 'Could not archive staff member.');
      return;
    }
    setArchiveTick((t) => t + 1);
    closeEdit();
    onChange();
  };

  const restore = async (id) => {
    setBusy(true);
    setError('');
    const { error: resErr } = await setWorkerArchived(id, false);
    setBusy(false);
    if (resErr) {
      setError(resErr.message || 'Could not restore staff member.');
      return;
    }
    setArchiveTick((t) => t + 1);
    closeEdit();
    onChange();
  };

  const remove = async (id) => {
    setBusy(true);
    setError('');
    const { error: delErr } = await supabase.from('profiles').delete().eq('id', id);
    setBusy(false);
    if (delErr) {
      setError(delErr.message || 'Could not remove staff member.');
      return;
    }
    clearWorkerArchiveFallback(id);
    deleteWorkerDepartmentFallback(id);
    deleteWorkerWorkHoursFallback(id);
    deleteWorkerShiftFallback(id);
    deleteWorkerLunchScheduleFallback(id);
    deleteWorkerHandoverFallback(id);
    saveEntityOutletFallback('worker', id, null);
    setArchiveTick((t) => t + 1);
    closeEdit();
    onChange();
  };

  const handleManagerHandover = async () => {
    if (!handoverWorker) return;
    const validTargets = handoverTargets.filter(
      (id) => id !== handoverWorker.id && presentWorkerIds.has(id)
    );
    if (validTargets.length === 0) {
      setHandoverErr('Select at least one present staff member who is checked in today.');
      return;
    }
    const assignedSops = sops.filter((s) => (s.assigned_to || []).includes(handoverWorker.id));
    if (assignedSops.length === 0) {
      setHandoverErr('This staff member has no assigned tasks today.');
      return;
    }
    const existingInfo = outgoingHandoverByWorker.get(handoverWorker.id);
    const uncoveredSops = assignedSops.filter((s) => !existingInfo?.sopIds?.has(s.id));
    const sopsToHandOver = uncoveredSops.length > 0 ? uncoveredSops : assignedSops;

    setHandoverBusy(true);
    setHandoverErr('');
    const restId = restaurantId || handoverWorker.restaurant_id;
    const createdRows = [];
    for (let i = 0; i < sopsToHandOver.length; i += 1) {
      const targetId = validTargets[i % validTargets.length];
      const { data, error: hoErr } = await createTaskHandover({
        restaurantId: restId,
        sopId: sopsToHandOver[i].id,
        fromWorkerId: handoverWorker.id,
        toWorkerId: targetId,
        startDate: todayStr,
        endDate: todayStr,
        reason: `Absent cover assigned by manager`,
        source: 'manager',
        createdBy: managerId || null,
      });
      if (hoErr) {
        setHandoverBusy(false);
        setHandoverErr(hoErr.message || 'Could not hand over tasks.');
        return;
      }
      if (data) createdRows.push(data);
    }
    if (createdRows.length > 0) {
      setLiveHandovers((prev) => {
        const seen = new Set(createdRows.map((r) => r.id));
        return [...createdRows, ...prev.filter((r) => !seen.has(r.id))];
      });
    }
    setHandoverTick((t) => t + 1);
    setHandoverBusy(false);
    setHandoverWorker(null);
    setHandoverTargets([]);
  };

  return (
    <div>
      {/* Right-aligned Logs button + QR icon button + Add staff button */}
      <div className="m-team-top-actions">
        {onOpenLogs && (
          <button
            type="button"
            className="w-btn w-btn-subtle w-btn-sm"
            onClick={onOpenLogs}
            aria-label="Activity logs"
            title="Activity logs"
          >
            <History size={16} />
            <span>Logs</span>
          </button>
        )}
        {onOpenAttendanceQr && (
          <button
            type="button"
            className="w-btn w-btn-subtle w-btn-sm m-qr-icon-btn"
            onClick={onOpenAttendanceQr}
            aria-label="Attendance QR"
            title="Attendance QR"
          >
            <QrCode size={18} />
          </button>
        )}
        <button type="button" className="w-btn w-btn-primary w-btn-sm" onClick={openAdd}>
          <Plus size={16} />
          <span>Add staff</span>
        </button>
      </div>

      {/* Active / Archived Switcher (shown whenever archived staff exist) */}
      {(archivedWorkers.length > 0 || archiveTab === 'archived') && (
        <div
          className="w-lunch-mode-toggle"
          role="tablist"
          aria-label="Staff archive filter"
          style={{ marginBottom: 12, maxWidth: 320 }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={archiveTab === 'active'}
            className={`w-lunch-mode-btn w-num ${archiveTab === 'active' ? 'active' : ''}`}
            onClick={() => setArchiveTab('active')}
          >
            Active ({activeWorkers.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={archiveTab === 'archived'}
            className={`w-lunch-mode-btn w-num ${archiveTab === 'archived' ? 'active' : ''}`}
            onClick={() => setArchiveTab('archived')}
          >
            Archived ({archivedWorkers.length})
          </button>
        </div>
      )}

      {/* Live Team Summary Strip (tap any card to filter) */}
      {archiveTab === 'active' && activeWorkers.length > 0 && (
        <div className="m-team-summary-strip" role="group" aria-label="Team attendance summary">
          <button
            type="button"
            className={`m-team-sum-card ${statusFilter === 'all' ? 'active' : ''}`}
            onClick={() => setStatusFilter('all')}
          >
            <strong className="w-num">{statusCounts.all}</strong>
            <span>Total</span>
          </button>
          <button
            type="button"
            className={`m-team-sum-card is-present ${statusFilter === 'present' ? 'active' : ''}`}
            onClick={() => setStatusFilter((f) => (f === 'present' ? 'all' : 'present'))}
          >
            <strong className="w-num">{statusCounts.present}</strong>
            <span>Present</span>
          </button>
          <button
            type="button"
            className={`m-team-sum-card is-leave ${statusFilter === 'on_leave' ? 'active' : ''}`}
            onClick={() => setStatusFilter((f) => (f === 'on_leave' ? 'all' : 'on_leave'))}
          >
            <strong className="w-num">{statusCounts.on_leave}</strong>
            <span>On leave</span>
          </button>
          <button
            type="button"
            className={`m-team-sum-card is-absent ${statusFilter === 'absent' ? 'active' : ''}`}
            onClick={() => setStatusFilter((f) => (f === 'absent' ? 'all' : 'absent'))}
          >
            <strong className="w-num">{statusCounts.absent}</strong>
            <span>Absent</span>
          </button>
        </div>
      )}

      {/* Search Bar + Filter Icon Popover */}
      {archiveTab === 'active' && activeWorkers.length > 0 && (
        <div className="m-team-controls" ref={filterWrapRef}>
          <div className="m-team-search-wrap">
            <Search size={17} className="m-team-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="m-team-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search staff by name, phone, or role..."
              aria-label="Search staff"
            />
            {searchQuery && (
              <button
                type="button"
                className="m-team-search-clear"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <button
            type="button"
            className={`m-team-filter-btn ${activeFilterCount > 0 || showFilters ? 'active' : ''}`}
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            aria-haspopup="true"
            aria-label="Filter team by status and department"
          >
            <SlidersHorizontal size={17} />
            <span>Filter</span>
            {activeFilterCount > 0 && (
              <span className="m-team-filter-badge w-num">{activeFilterCount}</span>
            )}
          </button>

          {showFilters && (
            <div className="m-team-filter-popover" role="dialog" aria-label="Team filters">
              <div className="m-filter-pop-head">
                <span>Filter &amp; organize</span>
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    className="m-filter-reset-btn"
                    onClick={() => {
                      setSelectedDept('All');
                      setStatusFilter('all');
                      setGroupByMode('department');
                    }}
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="m-filter-section">
                <div className="m-filter-section-label">Attendance &amp; break status</div>
                <div className="m-filter-chip-grid">
                  {STATUS_FILTER_OPTIONS.map((opt) => {
                    const count =
                      opt.id === 'lunch'
                        ? statusCounts.lunch + statusCounts.lunch_overdue
                        : statusCounts[opt.id] ?? 0;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        className={`m-chip-btn w-num ${statusFilter === opt.id ? 'active' : ''}`}
                        onClick={() => setStatusFilter(opt.id)}
                      >
                        {opt.label} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="m-filter-section">
                <div className="m-filter-section-label">Department</div>
                <div className="m-filter-chip-grid">
                  <button
                    type="button"
                    className={`m-chip-btn w-num ${selectedDept === 'All' ? 'active' : ''}`}
                    onClick={() => setSelectedDept('All')}
                  >
                    All ({activeWorkers.length})
                  </button>
                  {activeDepartments.map((d) => (
                    <button
                      key={d.name}
                      type="button"
                      className={`m-chip-btn w-num ${selectedDept === d.name ? 'active' : ''}`}
                      onClick={() => setSelectedDept(d.name)}
                    >
                      {d.name} ({d.count})
                    </button>
                  ))}
                </div>
              </div>

              <div className="m-filter-section">
                <div className="m-filter-section-label">Group list by</div>
                <div className="w-lunch-mode-toggle">
                  <button
                    type="button"
                    className={`w-lunch-mode-btn ${groupByMode === 'department' ? 'active' : ''}`}
                    onClick={() => setGroupByMode('department')}
                  >
                    Department
                  </button>
                  <button
                    type="button"
                    className={`w-lunch-mode-btn ${groupByMode === 'status' ? 'active' : ''}`}
                    onClick={() => setGroupByMode('status')}
                  >
                    Live status
                  </button>
                </div>
              </div>

              <button
                type="button"
                className="w-btn w-btn-primary w-btn-sm w-btn-full"
                style={{ marginTop: 12 }}
                onClick={() => setShowFilters(false)}
              >
                Show {filteredRecords.length} {filteredRecords.length === 1 ? 'member' : 'members'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Active Filter Tags */}
      {archiveTab === 'active' && (selectedDept !== 'All' || statusFilter !== 'all') && (
        <div className="m-active-filters" aria-label="Active filters">
          {statusFilter !== 'all' && (
            <button
              type="button"
              className="m-active-filter-tag"
              onClick={() => setStatusFilter('all')}
            >
              <span>
                {STATUS_FILTER_OPTIONS.find((o) => o.id === statusFilter)?.label || statusFilter}
              </span>
              <X size={13} />
            </button>
          )}
          {selectedDept !== 'All' && (
            <button
              type="button"
              className="m-active-filter-tag"
              onClick={() => setSelectedDept('All')}
            >
              <span>Dept: {selectedDept}</span>
              <X size={13} />
            </button>
          )}
          <button type="button" className="m-active-filter-clear" onClick={clearAllFilters}>
            Clear all
          </button>
        </div>
      )}

      {archiveTab === 'archived' ? (
        archivedWorkers.length === 0 ? (
          <div className="w-card" style={{ textAlign: 'center', padding: '44px 20px' }}>
            <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>No archived staff</div>
            <div style={{ fontSize: 15, color: 'var(--w-muted)', fontWeight: 600 }}>
              Archived staff keep all completion &amp; attendance history and can be restored anytime.
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {archivedWorkers.map((w) => {
              const archivedAt = getWorkerArchivedAt(w);
              const dateLabel = archivedAt
                ? new Date(archivedAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
                : '';
              return (
                <div
                  key={w.id}
                  className="w-card"
                  style={{
                    padding: '14px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ minWidth: 0, flex: '1 1 180px' }}>
                    <div style={{ fontSize: 15.5, fontWeight: 800, color: 'var(--w-ink)' }}>
                      {w.full_name}
                    </div>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--w-muted)', marginTop: 2 }}>
                      {w.worker_role || getWorkerDepartment(w)} · {w.phone}
                      {dateLabel ? ` · Archived ${dateLabel}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="w-btn w-btn-subtle w-btn-sm"
                      disabled={busy}
                      onClick={(e) => openEdit(w, e)}
                    >
                      <Edit3 size={14} />
                      <span>Manage</span>
                    </button>
                    <button
                      type="button"
                      className="w-btn w-btn-primary w-btn-sm"
                      disabled={busy}
                      onClick={() => restore(w.id)}
                    >
                      <ArchiveRestore size={14} />
                      <span>Restore</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : activeWorkers.length === 0 ? (
        <div className="w-card" style={{ textAlign: 'center', padding: '44px 20px' }}>
          <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>No active staff yet</div>
          <div style={{ fontSize: 15, color: 'var(--w-muted)', fontWeight: 600 }}>
            Tap Add staff to create their login credentials.
          </div>
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="w-card" style={{ textAlign: 'center', padding: '38px 20px' }}>
          <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 4 }}>No matching staff</div>
          <div style={{ fontSize: 14, color: 'var(--w-muted)', fontWeight: 600, marginBottom: 14 }}>
            Try adjusting your search or filter selections.
          </div>
          {hasAnyActiveFilter && (
            <button type="button" className="w-btn w-btn-subtle w-btn-sm" onClick={clearAllFilters}>
              Clear filters
            </button>
          )}
        </div>
      ) : (
        groupedSections.map(([sectionTitle, records]) => {
          const sectionColor =
            groupByMode === 'department' ? getDepartmentColor(sectionTitle) : null;
          return (
            <div key={sectionTitle}>
              <div className="m-dept-heading w-num">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  {sectionColor && (
                    <span
                      className="m-dept-heading-dot"
                      style={{ background: sectionColor.accent }}
                      aria-hidden="true"
                    />
                  )}
                  <span>{sectionTitle}</span>
                </span>
                <span>
                  {records.length} {records.length === 1 ? 'member' : 'members'}
                </span>
              </div>
              <div className="m-team-grid">
                {records.map(({ worker: w, dept, deptColor, todayLog, approvedLeaveToday, shift, shiftEval, isOvertime, isLateCheckIn, lunchStatus, liveStatus, earlyOut }) => {
                  const statusBadge =
                    liveStatus === 'lunch_overdue'
                      ? {
                          cls: 'is-lunch-late',
                          icon: AlertTriangle,
                          label: `Lunch late +${formatCountdownClock(lunchStatus.overdueMs)}`,
                        }
                      : liveStatus === 'lunch'
                      ? {
                          cls: 'is-lunch',
                          icon: UtensilsCrossed,
                          label: `On lunch · ${formatCountdownClock(lunchStatus.remainingMs)}`,
                        }
                      : liveStatus === 'on_duty'
                      ? {
                          cls: 'is-duty',
                          icon: Clock,
                          label: `On duty · ${formatShortTime(todayLog?.checked_in_at)}`,
                        }
                      : liveStatus === 'checked_out'
                      ? {
                          cls: 'is-out',
                          icon: LogOut,
                          label: `Out ${formatShortTime(todayLog?.checked_out_at)}`,
                        }
                      : liveStatus === 'on_leave'
                      ? {
                          cls: 'is-on-leave',
                          icon: CalendarOff,
                          label: 'On leave',
                        }
                      : liveStatus === 'scheduled'
                      ? {
                          cls: 'is-scheduled',
                          icon: CalendarClock,
                          label: `Starts ${formatDueTime(shift?.startTime)}`,
                        }
                      : {
                          cls: 'is-absent',
                          icon: UserX,
                          label: 'Absent',
                        };
                  const BadgeIcon = statusBadge.icon;
                  const earlyLabel = shiftEval?.isEarlyCheckOut
                    ? shiftEval.earlyCheckOutLabel
                    : earlyOut?.isEarly
                    ? earlyOut.earlyLabel
                    : '';
                  let localStaffPhoto = '';
                  try {
                    localStaffPhoto = localStorage.getItem(`sop_fast_staff_photo_${w.id}`) || '';
                  } catch {
                    localStaffPhoto = '';
                  }
                  const photoUrl = w.avatar_url || w.photo_url || localStaffPhoto;
                  const assignedSopsForWorker = sops.filter((s) => (s.assigned_to || []).includes(w.id));
                  const hasAssignedSops = assignedSopsForWorker.length > 0;
                  const outgoingInfo = outgoingHandoverByWorker.get(w.id) || null;
                  const coveredCount = outgoingInfo
                    ? assignedSopsForWorker.filter((s) => outgoingInfo.sopIds.has(s.id)).length
                    : 0;
                  const isHandedOverToday = Boolean(outgoingInfo && outgoingInfo.count > 0);
                  const isFullyHandedOver =
                    isHandedOverToday &&
                    (assignedSopsForWorker.length === 0 || coveredCount >= assignedSopsForWorker.length);
                  const handoverRecipientNames = outgoingInfo
                    ? Array.from(outgoingInfo.toIds)
                        .map((id) => workerNameById.get(id)?.split(/\s+/)[0] || '')
                        .filter(Boolean)
                    : [];
                  const canHandoverToday =
                    (liveStatus === 'absent' || liveStatus === 'on_leave') &&
                    hasAssignedSops &&
                    !isHandedOverToday;
                  const initials = String(w.full_name || 'E')
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((p) => p[0] || '')
                    .join('')
                    .toUpperCase();

                  const shortStatus =
                    liveStatus === 'lunch_overdue'
                      ? `Lunch +${formatCountdownClock(lunchStatus.overdueMs)}`
                      : liveStatus === 'lunch'
                      ? `Lunch ${formatCountdownClock(lunchStatus.remainingMs)}`
                      : liveStatus === 'on_duty'
                      ? `In ${formatShortTime(todayLog?.checked_in_at)}`
                      : liveStatus === 'checked_out'
                      ? `Out ${formatShortTime(todayLog?.checked_out_at)}`
                      : liveStatus === 'on_leave'
                      ? 'On leave'
                      : liveStatus === 'scheduled'
                      ? `Starts ${formatDueTime(shift?.startTime)}`
                      : 'Absent';

                  return (
                    <div
                      key={w.id}
                      className={`m-team-grid-card ${
                        liveStatus === 'absent'
                          ? 'is-absent'
                          : liveStatus === 'on_leave'
                          ? 'is-leave'
                          : liveStatus === 'lunch_overdue'
                          ? 'is-alert'
                          : liveStatus === 'checked_out'
                          ? 'is-checked-out'
                          : ''
                      }`}
                      style={{
                        '--dept-accent': deptColor.accent,
                        '--dept-bg': deptColor.bg,
                        '--dept-border': deptColor.border,
                        '--dept-text': deptColor.text,
                        '--dept-soft': deptColor.soft,
                      }}
                      role="button"
                      tabIndex={0}
                      onClick={(e) => openView(w, e)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openView(w, e);
                        }
                      }}
                    >
                      {/* Corner edit button */}
                      <button
                        type="button"
                        className="m-team-card-edit-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEdit(w, e);
                        }}
                        aria-label={`Edit ${w.full_name}`}
                        title="Edit staff"
                      >
                        <Edit3 size={12} strokeWidth={2.5} />
                      </button>

                      {/* Small circular profile photo */}
                      <div className="m-team-card-avatar-wrap">
                        <div className="m-team-card-avatar">
                          {photoUrl ? (
                            <img
                              src={photoUrl}
                              alt={w.full_name}
                              className="m-team-card-avatar-img"
                              loading="lazy"
                            />
                          ) : (
                            <span aria-hidden="true">{initials || 'E'}</span>
                          )}
                        </div>
                        <span
                          className={`m-team-card-dot is-${liveStatus}`}
                          title={statusBadge.label}
                          aria-hidden="true"
                        >
                          {liveStatus === 'lunch' ? (
                            <UtensilsCrossed size={9} strokeWidth={3} />
                          ) : liveStatus === 'lunch_overdue' ? (
                            <AlertTriangle size={9} strokeWidth={3} />
                          ) : liveStatus === 'on_leave' ? (
                            <CalendarOff size={9} strokeWidth={2.8} />
                          ) : liveStatus === 'absent' ? (
                            <UserX size={9} strokeWidth={2.8} />
                          ) : liveStatus === 'scheduled' ? (
                            <CalendarClock size={9} strokeWidth={2.8} />
                          ) : (
                            <Check size={9} strokeWidth={3.5} />
                          )}
                        </span>
                      </div>

                      {/* Compact details below the photo */}
                      <div className="m-team-card-body">
                        <div className="m-team-card-name wp-team-name-row" title={w.full_name}>
                          <span className="wp-team-name-text">{w.full_name}</span>
                          {hasVerifiedWorkPassport({
                            workerId: w.id,
                            attendanceLogs,
                            completions,
                          }) && <VerifiedBadge size={14} />}
                        </div>
                        <div className="m-team-card-sub" title={`${dept}${w.worker_role ? ` · ${w.worker_role}` : ''}`}>
                          {w.worker_role || dept}
                        </div>

                        <div className="m-team-card-tags">
                          <span className={`m-team-pill w-num is-${liveStatus}`}>
                            <BadgeIcon size={10} strokeWidth={2.7} />
                            <span>{shortStatus}</span>
                          </span>
                          {isLateCheckIn && shiftEval?.lateCheckInLabel && (
                            <span className="m-team-pill w-num is-flag">
                              Late
                            </span>
                          )}
                          {earlyLabel && (
                            <span className="m-team-pill w-num is-flag">
                              Early
                            </span>
                          )}
                          {isOvertime && shiftEval?.overtimeLabel && (
                            <span className="m-team-pill w-num is-ot-pill">
                              OT
                            </span>
                          )}
                        </div>

                        {isHandedOverToday && (
                          <button
                            type="button"
                            className={`m-team-card-handed-badge ${isFullyHandedOver ? '' : 'is-partial'}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setHandoverWorker(w);
                              setHandoverTargets([]);
                              setHandoverErr('');
                            }}
                            title={
                              handoverRecipientNames.length > 0
                                ? `Handed over to ${handoverRecipientNames.join(', ')}`
                                : 'Tasks handed over today'
                            }
                            aria-label={
                              handoverRecipientNames.length > 0
                                ? `${w.full_name}'s tasks handed over to ${handoverRecipientNames.join(', ')}`
                                : `${w.full_name}'s tasks handed over`
                            }
                          >
                            <Check size={11} strokeWidth={3} />
                            <span>
                              {isFullyHandedOver
                                ? handoverRecipientNames.length === 1
                                  ? `Handed → ${handoverRecipientNames[0]}`
                                  : 'Handed over'
                                : `Handed ${coveredCount}/${assignedSopsForWorker.length}`}
                            </span>
                          </button>
                        )}

                        {canHandoverToday && (
                          <button
                            type="button"
                            className="m-team-card-handover-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              setHandoverWorker(w);
                              setHandoverTargets([]);
                              setHandoverErr('');
                            }}
                            aria-label={`Hand over tasks from ${w.full_name}`}
                          >
                            <ArrowRightLeft size={11} />
                            <span>Cover</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })
      )}

      {/* Staff Details, Attendance & Work Rating Modal */}
      {viewingWorker && (
        <StaffDetailsModal
          worker={viewingWorker}
          sops={sops}
          completions={completions}
          attendanceLogs={attendanceLogs}
          leaves={leaves}
          outletName={
            outlets.length > 1
              ? outlets.find((o) => o.id === getEntityOutletId('worker', viewingWorker, outlets[0]?.id || ''))?.name || ''
              : ''
          }
          origin={viewOrigin}
          closing={viewClosing}
          onEdit={() => {
            const target = viewingWorker;
            setViewingWorker(null);
            setViewClosing(false);
            openEdit(target, null);
          }}
          onClose={closeView}
        />
      )}

      {/* Add Staff Modal */}
      {showAdd && (
        <AddStaffModal
          form={form}
          setForm={setForm}
          departments={knownDepartments}
          onAddCustomDept={handleAddCustomDept}
          outlets={outlets}
          origin={addOrigin}
          closing={addClosing}
          busy={busy}
          error={error}
          onSubmit={add}
          onClose={closeAdd}
        />
      )}

      {/* Edit Staff Modal (Delete button lives inside here) */}
      {editingWorker && (
        <EditStaffModal
          worker={editingWorker}
          setWorker={setEditingWorker}
          departments={knownDepartments}
          onAddCustomDept={handleAddCustomDept}
          outlets={outlets}
          origin={editOrigin}
          closing={editClosing}
          busy={busy}
          error={error}
          onSave={saveEdit}
          onArchive={archive}
          onRestore={restore}
          onDelete={remove}
          onClose={closeEdit}
        />
      )}

      {/* Manager Handover Modal for Absent / On-leave Staff */}
      {handoverWorker && (
        <div
          className="w-modal-backdrop"
          onClick={() => setHandoverWorker(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Hand over tasks"
        >
          <div className="w-modal-sheet" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="w-modal-head">
              <div>
                <h2 className="w-modal-title">Hand over tasks</h2>
                <div className="w-modal-sub">Cover {handoverWorker.full_name}&apos;s tasks for today</div>
              </div>
              <button type="button" className="w-icon-btn" onClick={() => setHandoverWorker(null)} aria-label="Close">
                <X size={22} />
              </button>
            </div>

            <div className="w-label" style={{ marginBottom: 8 }}>Select present colleague(s)</div>
            {(() => {
              const eligibleColleagues = workers.filter(
                (ow) => ow.id !== handoverWorker.id && presentWorkerIds.has(ow.id)
              );
              const excludedCount = workers.filter(
                (ow) => ow.id !== handoverWorker.id && !presentWorkerIds.has(ow.id)
              ).length;
              return (
                <>
                  {eligibleColleagues.length === 0 ? (
                    <div
                      style={{
                        padding: '12px 14px',
                        borderRadius: 14,
                        background: '#fef2f2',
                        border: '1px solid #fecaca',
                        color: '#991b1b',
                        fontSize: 13,
                        fontWeight: 700,
                      }}
                    >
                      No present staff available right now. Tasks can only be handed over to staff who are checked in today.
                    </div>
                  ) : (
                    <>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {eligibleColleagues.map((ow) => {
                          const active = handoverTargets.includes(ow.id);
                          return (
                            <button
                              key={ow.id}
                              type="button"
                              className={`m-chip-btn ${active ? 'active' : ''}`}
                              onClick={() =>
                                setHandoverTargets((prev) =>
                                  prev.includes(ow.id)
                                    ? prev.filter((id) => id !== ow.id)
                                    : [...prev, ow.id]
                                )
                              }
                            >
                              {active ? '✓ ' : ''}
                              {ow.full_name}
                            </button>
                          );
                        })}
                      </div>
                      {excludedCount > 0 && (
                        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--w-muted)', marginTop: 8 }}>
                          Absent, on-leave, and unchecked-in staff are hidden.
                        </div>
                      )}
                    </>
                  )}

                  {handoverErr && (
                    <div style={{ color: 'var(--w-red)', fontSize: 13, fontWeight: 700, marginTop: 10 }}>
                      {handoverErr}
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 8, marginTop: 18, justifyContent: 'flex-end' }}>
                    <button type="button" className="w-btn w-btn-subtle w-btn-sm" onClick={() => setHandoverWorker(null)}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="w-btn w-btn-primary w-btn-sm"
                      disabled={handoverBusy || eligibleColleagues.length === 0}
                      onClick={handleManagerHandover}
                    >
                      <ArrowRightLeft size={15} />
                      <span>{handoverBusy ? 'Assigning...' : 'Hand over today'}</span>
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}

function AddStaffModal({ form, setForm, departments, onAddCustomDept, outlets = [], origin, closing, busy, error, onSubmit, onClose }) {
  const deptOptions = Array.from(new Set([...departments, form.department].filter(Boolean)));
  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const sheetStyle = {
    '--pop-dx': `${origin ? Math.round(origin.x - vw / 2) : 0}px`,
    '--pop-dy': `${origin ? Math.round(origin.y - vh / 2) : 40}px`,
  };

  return (
    <div
      className={`w-modal-backdrop ${closing ? 'closing' : ''}`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Add staff member"
    >
      <form
        className={`w-modal-sheet ${closing ? 'closing' : ''}`}
        style={sheetStyle}
        onSubmit={onSubmit}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-modal-head">
          <div>
            <h2 className="w-modal-title">Add staff</h2>
            <div className="w-modal-sub">Create a phone login for your team member</div>
          </div>
          <button type="button" className="w-icon-btn" onClick={onClose} aria-label="Close">
            <X size={22} />
          </button>
        </div>

        <label className="w-label" htmlFor="add-name">Full name</label>
        <input
          id="add-name"
          className="w-input"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder="e.g. Priya Sharma"
        />

        <div style={{ height: 12 }} />
        <div className="m-grid-2">
          <div>
            <label className="w-label" htmlFor="add-phone">Phone (login ID)</label>
            <input
              id="add-phone"
              className="w-input"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="9876543210"
            />
          </div>
          <div>
            <label className="w-label" htmlFor="add-password">Password (min 6)</label>
            <input
              id="add-password"
              type="password"
              className="w-input"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="••••••"
            />
          </div>
        </div>

        <div style={{ height: 12 }} />
        <div className="m-grid-2">
          <div>
            <label className="w-label" htmlFor="add-dept">Department</label>
            <InAppSelect
              id="add-dept"
              ariaLabel="Department"
              value={form.department}
              options={deptOptions}
              onChange={(dept) => setForm({ ...form, department: dept })}
              allowCustom
              customLabel="Add your own"
              customPlaceholder="Department name"
              onAddCustom={onAddCustomDept}
            />
          </div>
          <div>
            <label className="w-label" htmlFor="add-role">Role (optional)</label>
            <input
              id="add-role"
              className="w-input"
              value={form.workerRole}
              onChange={(e) => setForm({ ...form, workerRole: e.target.value })}
              placeholder="e.g. Line cook"
            />
          </div>
        </div>

        <div style={{ height: 12 }} />
        <div className={outlets.length > 1 ? 'm-grid-2' : undefined}>
          <div>
            <label className="w-label" htmlFor="add-work-hours">Work hours / shift (optional)</label>
            <input
              id="add-work-hours"
              type="number"
              min="0.5"
              max="24"
              step="0.5"
              inputMode="decimal"
              className="w-input w-num"
              value={form.workHours}
              onChange={(e) => setForm({ ...form, workHours: e.target.value })}
              placeholder="e.g. 8"
            />
          </div>
          {outlets.length > 1 && (
            <div>
              <label className="w-label" htmlFor="add-outlet">Outlet</label>
              <select
                id="add-outlet"
                className="m-select"
                value={form.outletId || ''}
                onChange={(e) => setForm({ ...form, outletId: e.target.value })}
              >
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div style={{ height: 12 }} />
        <ShiftScheduleFields
          idPrefix="add"
          value={form.shift || EMPTY_SHIFT_FIELDS}
          onChange={(shift) => setForm({ ...form, shift })}
        />

        <div style={{ height: 12 }} />
        <LunchBreakFields
          idPrefix="add"
          value={form.lunch || EMPTY_LUNCH_FIELDS}
          onChange={(lunch) => setForm({ ...form, lunch })}
        />

        <div style={{ height: 12 }} />
        <div className="w-lunch-editor">
          <div className="w-lunch-editor-top">
            <div>
              <div className="w-label" style={{ marginBottom: 1 }}>Allow task handover</div>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--w-muted)' }}>
                Lets this staff member hand over their assigned tasks to a teammate
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(form.canHandover)}
              className={`w-lunch-toggle ${form.canHandover ? 'is-on' : ''}`}
              onClick={() => setForm({ ...form, canHandover: !form.canHandover })}
            >
              <span className="w-lunch-toggle-knob" />
            </button>
          </div>
        </div>

        {error && (
          <div style={{ color: 'var(--w-red)', fontSize: 13.5, fontWeight: 700, marginTop: 10 }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, marginTop: 20, justifyContent: 'flex-end' }}>
          <button type="button" className="w-btn w-btn-subtle" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="w-btn w-btn-primary" disabled={busy}>
            <Check size={16} />
            <span>{busy ? 'Creating...' : 'Add staff'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

function EditStaffModal({
  worker,
  setWorker,
  departments,
  onAddCustomDept,
  outlets = [],
  origin,
  closing,
  busy,
  error,
  onSave,
  onArchive,
  onRestore,
  onDelete,
  onClose,
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [tempPassword, setTempPassword] = useState(() => generateTempPassword(8));
  const [resetBusy, setResetBusy] = useState(false);
  const [resetMsg, setResetMsg] = useState('');
  const [resetErr, setResetErr] = useState('');
  const [resetDonePass, setResetDonePass] = useState('');
  const [copiedPass, setCopiedPass] = useState(false);

  const handleResetPassword = async () => {
    const clean = String(tempPassword || '').trim();
    if (clean.length < 6) {
      setResetErr('Temporary password must be at least 6 characters.');
      return;
    }
    setResetBusy(true);
    setResetErr('');
    setResetMsg('');
    const { error: rErr } = await resetWorkerPassword({
      workerId: worker.id,
      newPassword: clean,
    });
    setResetBusy(false);
    if (rErr) {
      setResetErr(rErr.message || 'Could not reset password.');
      return;
    }
    setResetDonePass(clean);
    setResetMsg(`Temporary password set for ${worker.full_name}. Share it with them so they can sign in.`);
  };

  const handleCopyTempPassword = async () => {
    const text = resetDonePass || tempPassword;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPass(true);
      window.setTimeout(() => setCopiedPass(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const sheetStyle = {
    '--pop-dx': `${origin ? Math.round(origin.x - vw / 2) : 0}px`,
    '--pop-dy': `${origin ? Math.round(origin.y - vh / 2) : 40}px`,
  };

  const deptOptions = Array.from(new Set([...departments, worker.department].filter(Boolean)));

  return (
    <div
      className={`w-modal-backdrop ${closing ? 'closing' : ''}`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Edit staff member"
    >
      <form
        className={`w-modal-sheet ${closing ? 'closing' : ''}`}
        style={sheetStyle}
        onSubmit={(e) => {
          e.preventDefault();
          onSave(worker);
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-modal-head">
          <div>
            <h2 className="w-modal-title">Edit staff</h2>
            <div className="w-modal-sub">Update details, department, or remove access</div>
          </div>
          <button type="button" className="w-icon-btn" onClick={onClose} aria-label="Close">
            <X size={22} />
          </button>
        </div>

        <label className="w-label" htmlFor="edit-name">Full name</label>
        <input
          id="edit-name"
          className="w-input"
          value={worker.full_name}
          onChange={(e) => setWorker({ ...worker, full_name: e.target.value })}
        />

        <div style={{ height: 12 }} />
        <label className="w-label" htmlFor="edit-phone">Phone (login ID)</label>
        <input
          id="edit-phone"
          className="w-input"
          value={worker.phone}
          onChange={(e) => setWorker({ ...worker, phone: e.target.value })}
        />

        <div style={{ height: 12 }} />
        <div className="m-grid-2">
          <div>
            <label className="w-label" htmlFor="edit-dept">Department</label>
            <InAppSelect
              id="edit-dept"
              ariaLabel="Department"
              value={worker.department}
              options={deptOptions}
              onChange={(dept) => setWorker({ ...worker, department: dept })}
              allowCustom
              customLabel="Add your own"
              customPlaceholder="Department name"
              onAddCustom={onAddCustomDept}
            />
          </div>
          <div>
            <label className="w-label" htmlFor="edit-role">Role (optional)</label>
            <input
              id="edit-role"
              className="w-input"
              value={worker.worker_role}
              onChange={(e) => setWorker({ ...worker, worker_role: e.target.value })}
              placeholder="e.g. Line cook"
            />
          </div>
        </div>

        <div style={{ height: 12 }} />
        <div className={outlets.length > 1 ? 'm-grid-2' : undefined}>
          <div>
            <label className="w-label" htmlFor="edit-work-hours">Work hours / shift (optional)</label>
            <input
              id="edit-work-hours"
              type="number"
              min="0.5"
              max="24"
              step="0.5"
              inputMode="decimal"
              className="w-input w-num"
              value={worker.work_hours ?? ''}
              onChange={(e) => setWorker({ ...worker, work_hours: e.target.value })}
              placeholder="e.g. 8"
            />
          </div>
          {outlets.length > 1 && (
            <div>
              <label className="w-label" htmlFor="edit-outlet">Outlet</label>
              <select
                id="edit-outlet"
                className="m-select"
                value={worker.outlet_id || ''}
                onChange={(e) => setWorker({ ...worker, outlet_id: e.target.value })}
              >
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div style={{ height: 12 }} />
        <ShiftScheduleFields
          idPrefix="edit"
          value={worker.shift || EMPTY_SHIFT_FIELDS}
          onChange={(shift) => setWorker({ ...worker, shift })}
        />

        <div style={{ height: 12 }} />
        <LunchBreakFields
          idPrefix="edit"
          value={worker.lunch || EMPTY_LUNCH_FIELDS}
          onChange={(lunch) => setWorker({ ...worker, lunch })}
        />

        <div style={{ height: 12 }} />
        <div className="w-lunch-editor">
          <div className="w-lunch-editor-top">
            <div>
              <div className="w-label" style={{ marginBottom: 1 }}>Allow task handover</div>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--w-muted)' }}>
                Lets this staff member hand over their assigned tasks to a teammate
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(worker.can_handover)}
              className={`w-lunch-toggle ${worker.can_handover ? 'is-on' : ''}`}
              onClick={() => setWorker({ ...worker, can_handover: !worker.can_handover })}
            >
              <span className="w-lunch-toggle-knob" />
            </button>
          </div>
        </div>

        <div style={{ height: 12 }} />
        <div className="w-lunch-editor">
          <div className="w-lunch-editor-top">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <KeyRound size={15} />
              <div>
                <div className="w-label" style={{ marginBottom: 1 }}>Reset password</div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--w-muted)' }}>
                  Set a temporary password if {worker.full_name || 'this staff member'} forgot theirs
                </div>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <input
              type="text"
              className="w-input w-num"
              style={{ flex: '1 1 140px', minHeight: 40, fontFamily: 'monospace', fontWeight: 800, letterSpacing: '0.04em' }}
              value={tempPassword}
              onChange={(e) => {
                setTempPassword(e.target.value);
                setResetMsg('');
                setResetErr('');
              }}
              placeholder="Temp password (min 6)"
              aria-label="Temporary password"
            />
            <button
              type="button"
              className="w-btn w-btn-subtle w-btn-sm"
              onClick={() => {
                setTempPassword(generateTempPassword(8));
                setResetMsg('');
                setResetErr('');
                setResetDonePass('');
              }}
              title="Generate random password"
            >
              <RefreshCw size={14} />
              <span>Generate</span>
            </button>
            <button
              type="button"
              className="w-btn w-btn-primary w-btn-sm"
              disabled={resetBusy || worker.archived}
              onClick={handleResetPassword}
            >
              <KeyRound size={14} />
              <span>{resetBusy ? 'Resetting...' : 'Reset'}</span>
            </button>
          </div>
          {resetErr && (
            <div style={{ color: 'var(--w-red)', fontSize: 12.5, fontWeight: 700, marginTop: 8 }}>
              {resetErr}
            </div>
          )}
          {resetMsg && (
            <div
              style={{
                marginTop: 8,
                padding: '9px 11px',
                borderRadius: 10,
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                color: '#065f46',
                fontSize: 12.5,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <span>{resetMsg}</span>
              <button
                type="button"
                className="w-btn w-btn-subtle w-btn-sm"
                style={{ padding: '4px 9px', minHeight: 30, flexShrink: 0 }}
                onClick={handleCopyTempPassword}
              >
                {copiedPass ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedPass ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          )}
        </div>

        {error && (
          <div style={{ color: 'var(--w-red)', fontSize: 13.5, fontWeight: 700, marginTop: 10 }}>
            {error}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginTop: 22,
            paddingTop: 14,
            borderTop: '1px solid rgba(15, 28, 24, 0.08)',
          }}
        >
          {worker.archived ? (
            <div className="m-confirm-bar" style={{ flexWrap: 'wrap' }}>
              <button
                type="button"
                className="w-btn w-btn-primary w-btn-sm"
                disabled={busy}
                onClick={() => onRestore(worker.id)}
              >
                <ArchiveRestore size={15} />
                <span>Restore access</span>
              </button>
              {confirmDelete ? (
                <>
                  <button
                    type="button"
                    className="w-btn w-btn-danger w-btn-sm"
                    disabled={busy}
                    onClick={() => onDelete(worker.id)}
                  >
                    Delete forever
                  </button>
                  <button
                    type="button"
                    className="w-btn w-btn-subtle w-btn-sm"
                    disabled={busy}
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="w-btn w-btn-danger w-btn-sm"
                  disabled={busy}
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 size={15} />
                  <span>Delete permanently</span>
                </button>
              )}
            </div>
          ) : confirmArchive ? (
            <div className="m-confirm-bar">
              <button
                type="button"
                className="w-btn w-btn-danger w-btn-sm"
                disabled={busy}
                onClick={() => onArchive(worker.id)}
              >
                Confirm archive
              </button>
              <button
                type="button"
                className="w-btn w-btn-subtle w-btn-sm"
                disabled={busy}
                onClick={() => setConfirmArchive(false)}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="w-btn w-btn-subtle w-btn-sm"
              style={{ color: 'var(--w-red)' }}
              disabled={busy}
              onClick={() => setConfirmArchive(true)}
              title="Blocks sign-in while preserving completion and attendance history"
            >
              <Archive size={15} />
              <span>Archive staff</span>
            </button>
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="w-btn w-btn-subtle w-btn-sm" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="w-btn w-btn-primary w-btn-sm" disabled={busy}>
              <Check size={15} />
              <span>{busy ? 'Saving...' : 'Save changes'}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

function ShiftScheduleFields({ idPrefix, value, onChange }) {
  const safe = value || EMPTY_SHIFT_FIELDS;
  const preview = normalizeShiftSchedule(safe);
  const label = preview ? formatShiftLabel(preview) : '';
  const hasAny = Boolean(safe.startTime || safe.endTime);
  const durHours =
    preview?.durationMinutes ? (preview.durationMinutes / 60).toFixed(preview.durationMinutes % 60 === 0 ? 0 : 1) : '';

  return (
    <div className="w-lunch-editor">
      <div className="w-lunch-editor-top">
        <div>
          <div className="w-label" style={{ marginBottom: 1 }}>Shift check-in &amp; check-out</div>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--w-muted)' }}>
            Tracks late arrival, overtime past check-out &amp; prevents early absent flags
          </div>
        </div>
        {hasAny && (
          <button
            type="button"
            className="m-filter-reset-btn"
            onClick={() => onChange({ ...EMPTY_SHIFT_FIELDS })}
          >
            Clear
          </button>
        )}
      </div>

      <div className="m-grid-2" style={{ marginTop: 10 }}>
        <div>
          <label className="w-label" htmlFor={`${idPrefix}-shift-start`}>Check-in time</label>
          <input
            id={`${idPrefix}-shift-start`}
            type="time"
            className="w-input w-num"
            value={safe.startTime || ''}
            onChange={(e) => onChange({ ...safe, startTime: e.target.value })}
          />
        </div>
        <div>
          <label className="w-label" htmlFor={`${idPrefix}-shift-end`}>Check-out time</label>
          <input
            id={`${idPrefix}-shift-end`}
            type="time"
            className="w-input w-num"
            value={safe.endTime || ''}
            onChange={(e) => onChange({ ...safe, endTime: e.target.value })}
          />
        </div>
      </div>

      {label && (
        <div className="w-lunch-preview w-num" style={{ marginTop: 10 }}>
          {label}{durHours ? ` · ${durHours}h shift` : ''}
        </div>
      )}
    </div>
  );
}

function LunchBreakFields({ idPrefix, value, onChange }) {
  const safe = value || EMPTY_LUNCH_FIELDS;
  const preview = normalizeLunchSchedule(safe);

  const setMode = (mode) => {
    if (mode === 'duration') {
      const dur = computeLunchDurationMinutes(safe.startTime, safe.endTime) || Number(safe.durationMinutes) || 45;
      onChange({ ...safe, mode, durationMinutes: String(dur) });
    } else {
      const end = addMinutesToHHMM(safe.startTime, Number(safe.durationMinutes) || 45) || safe.endTime || '13:45';
      onChange({ ...safe, mode, endTime: end });
    }
  };

  const handleStartChange = (startTime) => {
    if (safe.mode === 'duration') {
      const endTime = addMinutesToHHMM(startTime, Number(safe.durationMinutes) || 45);
      onChange({ ...safe, startTime, endTime: endTime || safe.endTime });
    } else {
      const dur = computeLunchDurationMinutes(startTime, safe.endTime);
      onChange({ ...safe, startTime, durationMinutes: dur ? String(dur) : safe.durationMinutes });
    }
  };

  const handleEndChange = (endTime) => {
    const dur = computeLunchDurationMinutes(safe.startTime, endTime);
    onChange({ ...safe, endTime, durationMinutes: dur ? String(dur) : safe.durationMinutes });
  };

  const handleDurationChange = (durationMinutes) => {
    const num = Number(durationMinutes);
    const endTime = Number.isFinite(num) && num > 0 ? addMinutesToHHMM(safe.startTime, num) : safe.endTime;
    onChange({ ...safe, durationMinutes, endTime: endTime || safe.endTime });
  };

  return (
    <div className="w-lunch-editor">
      <div className="w-lunch-editor-top">
        <div>
          <div className="w-label" style={{ marginBottom: 1 }}>Lunch break (optional)</div>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--w-muted)' }}>
            Starts a live countdown & requires outlet QR scan to return
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(safe.enabled)}
          className={`w-lunch-toggle ${safe.enabled ? 'is-on' : ''}`}
          onClick={() => onChange({ ...safe, enabled: !safe.enabled })}
        >
          <span className="w-lunch-toggle-knob" />
        </button>
      </div>

      {safe.enabled && (
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="w-lunch-mode-toggle" role="group" aria-label="Lunch schedule input mode">
            <button
              type="button"
              className={`w-lunch-mode-btn ${safe.mode !== 'duration' ? 'active' : ''}`}
              onClick={() => setMode('range')}
            >
              From – To
            </button>
            <button
              type="button"
              className={`w-lunch-mode-btn ${safe.mode === 'duration' ? 'active' : ''}`}
              onClick={() => setMode('duration')}
            >
              Start + Minutes
            </button>
          </div>

          <div className="m-grid-2">
            <div>
              <label className="w-label" htmlFor={`${idPrefix}-lunch-start`}>Start time</label>
              <input
                id={`${idPrefix}-lunch-start`}
                type="time"
                className="w-input w-num"
                value={safe.startTime || '13:00'}
                onChange={(e) => handleStartChange(e.target.value)}
              />
            </div>

            {safe.mode === 'duration' ? (
              <div>
                <label className="w-label" htmlFor={`${idPrefix}-lunch-duration`}>Minutes</label>
                <input
                  id={`${idPrefix}-lunch-duration`}
                  type="number"
                  min="1"
                  max="240"
                  step="1"
                  inputMode="numeric"
                  className="w-input w-num"
                  value={safe.durationMinutes ?? '45'}
                  onChange={(e) => handleDurationChange(e.target.value)}
                  placeholder="45"
                />
              </div>
            ) : (
              <div>
                <label className="w-label" htmlFor={`${idPrefix}-lunch-end`}>End time</label>
                <input
                  id={`${idPrefix}-lunch-end`}
                  type="time"
                  className="w-input w-num"
                  value={safe.endTime || '13:45'}
                  onChange={(e) => handleEndChange(e.target.value)}
                />
              </div>
            )}
          </div>

          {preview && (
            <div className="w-lunch-preview w-num">
              {formatLunchWindowLabel(preview)} · {preview.durationMinutes} min daily
            </div>
          )}
        </div>
      )}
    </div>
  );
}
