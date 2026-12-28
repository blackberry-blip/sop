import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getWorkerDepartment, getSopDepartment } from './departments.js';
import { getWorkerWorkHours, formatDurationMinutes } from './attendance.js';
import { getWorkerShift, formatShiftLabel, evaluateShiftAttendance } from './shifts.js';
import { getWorkerLunchSchedule, getTodayLunchReturn, evaluateLunchStatus } from './lunchBreak.js';
import { getSopDueTime, formatDueTime } from './dueTime.js';
import { getCompletionReview } from './reviews.js';
import { isWorkerOnApprovedLeave } from './leaves.js';
import { formatDateRangeShort } from './handovers.js';
import { isRecipeSop } from './recipes.js';
import { getSopMeta, isSopScheduledForDate, formatScheduleSummary } from './sopEngine.js';

const ON_TIME_GRACE_MINUTES = 5;

const toDayKey = (y, m, d) =>
  `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

const formatTime = (iso) => {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '—';
  }
};

const formatDateShort = (dayKey) => {
  if (!dayKey || dayKey === 'once') return 'One-time';
  const [y, m, d] = String(dayKey).split('-').map(Number);
  if (!y || !m || !d) return String(dayKey);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
};

function getDueMsForDay(dayKey, dueTime) {
  if (!dayKey || dayKey === 'once' || !dueTime) return null;
  const [y, m, d] = String(dayKey).split('-').map(Number);
  const [hh, mm] = String(dueTime).split(':').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d) || !Number.isFinite(hh) || !Number.isFinite(mm)) {
    return null;
  }
  return new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
}

function getDateKeyFromIso(iso) {
  if (!iso) return null;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  return toDayKey(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

export function buildMonthlyReportData({
  year,
  month, // 0-indexed
  workers = [],
  sops = [],
  completions = [],
  attendanceLogs = [],
  queries = [],
  leaves = [],
  departmentFilter = 'All',
  nowMs = Date.now(),
  graceMinutes = ON_TIME_GRACE_MINUTES,
}) {
  const now = new Date(nowMs);
  const todayStr = toDayKey(now.getFullYear(), now.getMonth(), now.getDate());
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth();
  const isFutureMonth =
    year > now.getFullYear() || (year === now.getFullYear() && month > now.getMonth());
  const elapsedDaysCount = isFutureMonth ? 0 : isCurrentMonth ? now.getDate() : daysInMonth;
  const monthLabel = new Date(year, month, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  const scopedWorkers =
    departmentFilter === 'All'
      ? workers
      : workers.filter((w) => getWorkerDepartment(w) === departmentFilter);
  const scopedWorkerIds = new Set(scopedWorkers.map((w) => w.id));

  const scopedSops = sops.filter(
    (s) =>
      !isRecipeSop(s) &&
      (departmentFilter === 'All' || getSopDepartment(s) === departmentFilter)
  );
  const scopedSopIds = new Set(scopedSops.map((s) => s.id));
  const monthStartKey = `${monthPrefix}01`;
  const monthEndKey = `${monthPrefix}${String(daysInMonth).padStart(2, '0')}`;

  const monthLogs = attendanceLogs.filter(
    (l) =>
      l?.day_key?.startsWith(monthPrefix) &&
      (!l.worker_id || scopedWorkerIds.has(l.worker_id))
  );

  // Build lookup: workerId|dayKey -> attendance log
  const logMap = new Map();
  monthLogs.forEach((l) => {
    const k = `${l.worker_id}|${l.day_key}`;
    if (!logMap.has(k)) logMap.set(k, l);
  });

  // Build lookup of completions inside this month (excluding recipes / out-of-scope SOPs)
  const monthCompletions = completions.filter((c) => {
    if (!c?.worker_id || !scopedWorkerIds.has(c.worker_id)) return false;
    if (c.sop_id && !scopedSopIds.has(c.sop_id)) return false;
    if (c.day_key?.startsWith(monthPrefix)) return true;
    if (c.day_key === 'once') {
      const refIso = c.completed_at || c.updated_at || c.created_at;
      if (!refIso) return false;
      const dt = new Date(refIso);
      return dt.getFullYear() === year && dt.getMonth() === month;
    }
    return false;
  });

  // Track daily attendance logs & overtime shifts
  const attendanceLogRows = [];
  const overtimeShiftRows = [];

  // Per-staff accumulator
  const staffMap = new Map();
  scopedWorkers.forEach((w) => {
    const shift = getWorkerShift(w);
    const workHours = getWorkerWorkHours(w);
    const lunch = getWorkerLunchSchedule(w);
    staffMap.set(w.id, {
      id: w.id,
      name: w.full_name || 'Staff member',
      phone: w.phone || '',
      role: w.worker_role || 'Staff',
      department: getWorkerDepartment(w),
      shift,
      shiftLabel: formatShiftLabel(shift) || (workHours ? `${workHours}h shift` : 'Flexible'),
      workHours,
      presentDays: 0,
      absentDays: 0,
      leaveDays: 0,
      scheduledDays: 0,
      lateCheckInDays: 0,
      lateCheckInMinutes: 0,
      earlyCheckOutDays: 0,
      earlyCheckOutMinutes: 0,
      overtimeDays: 0,
      overtimeMinutes: 0,
      totalWorkedMinutes: 0,
      lunchLateDays: 0,
      tasksAssigned: 0,
      tasksCompleted: 0,
      tasksDueCompleted: 0,
      tasksNoDueTime: 0,
      tasksOnTime: 0,
      tasksLate: 0,
      tasksRejected: 0,
      tasksApproved: 0,
      lunch,
    });
  });

  const workerJoinKeyMap = new Map();
  scopedWorkers.forEach((w) => {
    workerJoinKeyMap.set(w.id, getDateKeyFromIso(w.created_at));
  });

  // Walk each elapsed day in the month per staff member
  for (let d = 1; d <= elapsedDaysCount; d += 1) {
    const dayKey = toDayKey(year, month, d);
    const isToday = dayKey === todayStr;
    const isPastDay = dayKey < todayStr;

    scopedWorkers.forEach((w) => {
      const entry = staffMap.get(w.id);
      const joinIso = w.created_at ? new Date(w.created_at) : null;
      const joinKey =
        joinIso && !Number.isNaN(joinIso.getTime())
          ? toDayKey(joinIso.getFullYear(), joinIso.getMonth(), joinIso.getDate())
          : null;
      const log = logMap.get(`${w.id}|${dayKey}`) || null;

      // Skip days before the staff member joined (unless they have a log)
      if (!log && joinKey && dayKey < joinKey) return;

      const evalRes = evaluateShiftAttendance({
        log,
        shift: entry.shift,
        workHours: entry.workHours,
        dayKey,
        nowMs: isToday ? nowMs : new Date(year, month, d, 23, 59, 59).getTime(),
      });

      if (log) {
        entry.presentDays += 1;
        entry.totalWorkedMinutes += evalRes.workedMinutes;
        if (evalRes.isLateCheckIn) {
          entry.lateCheckInDays += 1;
          entry.lateCheckInMinutes += evalRes.lateCheckInMinutes;
        }
        if (evalRes.isEarlyCheckOut) {
          entry.earlyCheckOutDays += 1;
          entry.earlyCheckOutMinutes += evalRes.earlyCheckOutMinutes;
        }
        if (evalRes.isOvertime) {
          entry.overtimeDays += 1;
          entry.overtimeMinutes += evalRes.overtimeMinutes;
          overtimeShiftRows.push({
            id: `${w.id}:${dayKey}`,
            dayKey,
            dateLabel: formatDateShort(dayKey),
            workerId: w.id,
            workerName: entry.name,
            department: entry.department,
            shiftLabel: entry.shiftLabel,
            checkIn: formatTime(log.checked_in_at),
            checkOut: log.checked_out_at ? formatTime(log.checked_out_at) : 'Still in',
            workedMinutes: evalRes.workedMinutes,
            workedLabel: evalRes.workedLabel,
            overtimeMinutes: evalRes.overtimeMinutes,
            overtimeLabel: evalRes.overtimeLabel,
          });
        }

        // Check lunch break return timeliness
        let lunchStatusLabel = '—';
        if (entry.lunch) {
          const retAt = getTodayLunchReturn(w.id, dayKey, log);
          const lEval = evaluateLunchStatus(
            entry.lunch,
            isToday ? nowMs : new Date(year, month, d, 23, 59, 59).getTime(),
            retAt
          );
          if (retAt) {
            lunchStatusLabel = `Returned ${formatTime(retAt)}`;
          } else if (lEval.phase === 'overdue') {
            entry.lunchLateDays += 1;
            lunchStatusLabel = 'Lunch late / unreturned';
          }
        }

        attendanceLogRows.push({
          id: log.id || `${w.id}:${dayKey}`,
          dayKey,
          dateLabel: formatDateShort(dayKey),
          workerName: entry.name,
          department: entry.department,
          shiftLabel: entry.shiftLabel,
          checkIn: formatTime(log.checked_in_at),
          checkOut: log.checked_out_at ? formatTime(log.checked_out_at) : 'On duty',
          punctuality: evalRes.isLateCheckIn ? `Late (+${evalRes.lateCheckInLabel})` : 'On time',
          isLate: evalRes.isLateCheckIn,
          workedLabel: evalRes.workedLabel,
          workedMinutes: evalRes.workedMinutes,
          overtimeLabel: evalRes.isOvertime ? `+${evalRes.overtimeLabel}` : '—',
          overtimeMinutes: evalRes.overtimeMinutes,
          earlyOutLabel: evalRes.isEarlyCheckOut ? `-${evalRes.earlyCheckOutLabel}` : '—',
          lunchStatusLabel,
        });
      } else if (isWorkerOnApprovedLeave(leaves, w.id, dayKey)) {
        entry.leaveDays += 1;
      } else if (isToday && evalRes.status === 'scheduled') {
        entry.scheduledDays += 1;
      } else if (isPastDay || isToday) {
        entry.absentDays += 1;
      }
    });
  }

  // Sort logs newest first
  attendanceLogRows.sort((a, b) => b.dayKey.localeCompare(a.dayKey) || a.workerName.localeCompare(b.workerName));
  overtimeShiftRows.sort((a, b) => b.dayKey.localeCompare(a.dayKey) || b.overtimeMinutes - a.overtimeMinutes);

  // Build SOP monthly report & completion activity rows
  const sopReportRows = [];
  const sopActivityRows = [];

  scopedSops.forEach((sop) => {
    const meta = getSopMeta(sop);
    const trigger = meta.schedule_trigger || (sop.type === 'onetime' ? 'once' : 'daily');
    const isOneTime = sop.type === 'onetime' || trigger === 'once' || trigger === 'manual';
    const isAnyOne = meta.completion_mode === 'any_one';
    const sopCreatedKey = getDateKeyFromIso(sop.created_at);
    const dept = getSopDepartment(sop);
    const dueTime = getSopDueTime(sop);
    const hasDueTime = Boolean(dueTime);
    const assignedWorkerIds = (sop.assigned_to || []).filter((id) => scopedWorkerIds.has(id));
    const relatedCompletions = monthCompletions.filter((c) => c.sop_id === sop.id);
    const scheduleLabel = isOneTime
      ? 'One-time'
      : formatScheduleSummary(meta) || 'Daily';

    // Count expected occurrences accurately using SOP schedule, creation date, worker join date, and approved leaves.
    let expectedCount = 0;
    if (elapsedDaysCount > 0 && assignedWorkerIds.length > 0) {
      if (isOneTime) {
        const existedInMonth = !sopCreatedKey || sopCreatedKey <= monthEndKey;
        const completedWorkerIds = new Set(
          relatedCompletions.filter((c) => c.completed_at).map((c) => c.worker_id)
        );
        const activeAssignees = assignedWorkerIds.filter((wid) => {
          const joinKey = workerJoinKeyMap.get(wid);
          return (!joinKey || joinKey <= monthEndKey) || completedWorkerIds.has(wid);
        });
        if (existedInMonth && activeAssignees.length > 0) {
          if (isAnyOne) {
            expectedCount = 1;
          } else {
            expectedCount = activeAssignees.length;
            activeAssignees.forEach((wid) => {
              const worker = staffMap.get(wid);
              if (worker) worker.tasksAssigned += 1;
            });
          }
        }
      } else {
        for (let d = 1; d <= elapsedDaysCount; d += 1) {
          const dayKey = toDayKey(year, month, d);
          if (sopCreatedKey && dayKey < sopCreatedKey) continue;
          if (!isSopScheduledForDate(sop, dayKey)) continue;
          const activeOnDay = assignedWorkerIds.filter((wid) => {
            const joinKey = workerJoinKeyMap.get(wid);
            if (joinKey && dayKey < joinKey) return false;
            if (isWorkerOnApprovedLeave(leaves, wid, dayKey)) return false;
            return true;
          });
          if (activeOnDay.length === 0) continue;
          if (isAnyOne) {
            expectedCount += 1;
          } else {
            expectedCount += activeOnDay.length;
            activeOnDay.forEach((wid) => {
              const worker = staffMap.get(wid);
              if (worker) worker.tasksAssigned += 1;
            });
          }
        }
      }
    }

    let completedCount = 0;
    let dueCompletedCount = 0;
    let noDueTimeCount = 0;
    let onTimeCount = 0;
    let lateCount = 0;
    let approvedCount = 0;
    let rejectedCount = 0;
    let photoProofCount = 0;

    const photoStepIds = new Set(
      (sop.steps || []).filter((s) => s.requirePhoto).map((s) => s.id)
    );

    relatedCompletions.forEach((c) => {
      const worker = staffMap.get(c.worker_id);
      if (!worker) return;
      const rev = getCompletionReview(c);
      const isDone = Boolean(c.completed_at);
      const isApproved = rev.status === 'approved';
      const isRejected = rev.status === 'rejected';

      const stepMap = c.step_completions || {};
      const hasPhoto = Array.from(photoStepIds).some((sid) => Boolean(stepMap[sid]?.photoUrl || stepMap[sid]?.photoPath));
      if (hasPhoto) photoProofCount += 1;

      const refDayKey =
        c.day_key === 'once' && c.completed_at
          ? getDateKeyFromIso(c.completed_at) || monthStartKey
          : c.day_key;

      let timeliness = 'In progress';
      let isLate = false;
      let isOnTime = false;
      let isFlexible = false;
      let lateMinutes = 0;

      if (isDone) {
        completedCount += 1;
        worker.tasksCompleted += 1;
        if (isAnyOne) {
          worker.tasksAssigned += 1;
        }
        const dueMs = getDueMsForDay(refDayKey, dueTime);
        const doneMs = new Date(c.completed_at).getTime();
        if (hasDueTime && dueMs !== null && Number.isFinite(doneMs)) {
          dueCompletedCount += 1;
          worker.tasksDueCompleted += 1;
          const diffMins = Math.floor((doneMs - dueMs) / 60000);
          if (diffMins > graceMinutes) {
            isLate = true;
            lateMinutes = diffMins;
            lateCount += 1;
            worker.tasksLate += 1;
            timeliness = `Late (+${formatDurationMinutes(diffMins)})`;
          } else {
            isOnTime = true;
            onTimeCount += 1;
            worker.tasksOnTime += 1;
            timeliness = 'On time';
          }
        } else {
          isFlexible = true;
          noDueTimeCount += 1;
          worker.tasksNoDueTime += 1;
          timeliness = 'Flexible';
        }
      }

      if (isApproved) {
        approvedCount += 1;
        worker.tasksApproved += 1;
      }
      if (isRejected) {
        rejectedCount += 1;
        worker.tasksRejected += 1;
      }

      const totalSteps = (sop.steps || []).length;
      const doneSteps = (sop.steps || []).filter((s) => stepMap[s.id]?.done).length;

      sopActivityRows.push({
        id: c.id || `${sop.id}:${c.worker_id}:${c.day_key}`,
        dayKey: refDayKey === 'once' ? monthStartKey : refDayKey,
        dateLabel: c.day_key === 'once' ? formatDateShort(refDayKey) : formatDateShort(c.day_key),
        sopTitle: sop.title,
        sopType: scheduleLabel,
        department: dept,
        workerName: worker.name,
        dueLabel: dueTime ? formatDueTime(dueTime) : 'Flexible',
        submittedAt: isDone ? formatTime(c.completed_at) : '—',
        timeliness,
        isLate,
        isOnTime,
        isFlexible,
        lateMinutes,
        reviewStatus: isApproved ? 'Approved' : isRejected ? 'Redo' : isDone ? 'Pending review' : 'In progress',
        stepsLabel: `${doneSteps}/${totalSteps}`,
      });
    });

    // Ensure staff assigned never falls below completed for edge cases (e.g. completed before join/extra day)
    if (!isAnyOne) {
      assignedWorkerIds.forEach((wid) => {
        const worker = staffMap.get(wid);
        if (worker && worker.tasksCompleted > worker.tasksAssigned) {
          worker.tasksAssigned = worker.tasksCompleted;
        }
      });
    }

    const effectiveExpected = Math.max(expectedCount, completedCount);
    const pendingCount = Math.max(0, expectedCount - completedCount);
    const completionPct = expectedCount > 0 ? Math.min(100, Math.round((completedCount / expectedCount) * 100)) : 0;
    const onTimePct = dueCompletedCount > 0 ? Math.round((onTimeCount / dueCompletedCount) * 100) : null;

    sopReportRows.push({
      id: sop.id,
      title: sop.title,
      department: dept,
      typeLabel: scheduleLabel,
      dueLabel: dueTime ? formatDueTime(dueTime) : 'Flexible',
      hasDueTime,
      isAnyOne,
      expected: expectedCount,
      effectiveExpected,
      completed: completedCount,
      dueCompleted: dueCompletedCount,
      noDueTime: noDueTimeCount,
      dueExpected: hasDueTime ? expectedCount : 0,
      pending: pendingCount,
      missed: pendingCount,
      onTime: onTimeCount,
      late: lateCount,
      approved: approvedCount,
      rejected: rejectedCount,
      photoProofCount,
      completionPct,
      onTimePct,
    });
  });

  sopActivityRows.sort((a, b) => b.dayKey.localeCompare(a.dayKey) || a.sopTitle.localeCompare(b.sopTitle));
  sopReportRows.sort(
    (a, b) =>
      b.pending + b.late + b.rejected - (a.pending + a.late + a.rejected) ||
      (a.onTimePct ?? 101) - (b.onTimePct ?? 101) ||
      a.title.localeCompare(b.title)
  );

  const staffRows = Array.from(staffMap.values())
    .map((s) => {
      const trackedDays = s.presentDays + s.absentDays;
      const attendancePct = trackedDays > 0 ? Math.round((s.presentDays / trackedDays) * 100) : 0;
      const taskCompletionPct =
        s.tasksAssigned > 0 ? Math.min(100, Math.round((s.tasksCompleted / s.tasksAssigned) * 100)) : 0;
      const taskOnTimePct =
        s.tasksDueCompleted > 0 ? Math.round((s.tasksOnTime / s.tasksDueCompleted) * 100) : null;
      return {
        ...s,
        attendancePct,
        taskCompletionPct,
        taskOnTimePct,
        lateCheckInLabel: s.lateCheckInMinutes > 0 ? formatDurationMinutes(s.lateCheckInMinutes) : '—',
        earlyCheckOutLabel: s.earlyCheckOutMinutes > 0 ? formatDurationMinutes(s.earlyCheckOutMinutes) : '—',
        overtimeLabel: s.overtimeMinutes > 0 ? formatDurationMinutes(s.overtimeMinutes) : '—',
        totalWorkedLabel: s.totalWorkedMinutes > 0 ? formatDurationMinutes(s.totalWorkedMinutes) : '0m',
        avgWorkedLabel:
          s.presentDays > 0 ? formatDurationMinutes(Math.round(s.totalWorkedMinutes / s.presentDays)) : '—',
      };
    })
    .sort((a, b) => b.overtimeMinutes - a.overtimeMinutes || a.name.localeCompare(b.name));

  // Queries raised in this month
  const monthQueries = queries.filter((q) => {
    if (!q?.created_at) return false;
    const dt = new Date(q.created_at);
    return (
      dt.getFullYear() === year &&
      dt.getMonth() === month &&
      (!q.worker_id || scopedWorkerIds.has(q.worker_id))
    );
  });

  // Aggregate KPI totals
  const totalPresent = staffRows.reduce((acc, s) => acc + s.presentDays, 0);
  const totalAbsent = staffRows.reduce((acc, s) => acc + s.absentDays, 0);
  const totalLeaveDays = staffRows.reduce((acc, s) => acc + (s.leaveDays || 0), 0);
  const totalTrackedDays = totalPresent + totalAbsent;
  const totalLateCheckIns = staffRows.reduce((acc, s) => acc + s.lateCheckInDays, 0);
  const totalLateCheckInMinutes = staffRows.reduce((acc, s) => acc + s.lateCheckInMinutes, 0);
  const totalEarlyOuts = staffRows.reduce((acc, s) => acc + s.earlyCheckOutDays, 0);
  const totalOvertimeMinutes = staffRows.reduce((acc, s) => acc + s.overtimeMinutes, 0);
  const totalOvertimeShifts = overtimeShiftRows.length;
  const totalWorkedMinutes = staffRows.reduce((acc, s) => acc + s.totalWorkedMinutes, 0);
  const totalLunchLate = staffRows.reduce((acc, s) => acc + s.lunchLateDays, 0);

  // Approved leave rows overlapping this month
  const allWorkerNameMap = new Map(workers.map((w) => [w.id, w.full_name || 'Staff']));
  const leaveRows = (leaves || [])
    .filter((lv) => {
      if (!lv || lv.status !== 'approved') return false;
      if (!scopedWorkerIds.has(lv.worker_id)) return false;
      const start = String(lv.start_date || '').slice(0, 10);
      const end = String(lv.end_date || start).slice(0, 10);
      return Boolean(start) && start <= monthEndKey && end >= monthStartKey;
    })
    .map((lv) => {
      const w = staffMap.get(lv.worker_id);
      const start = String(lv.start_date || '').slice(0, 10);
      const end = String(lv.end_date || start).slice(0, 10);
      const startDt = new Date(`${start}T00:00:00`);
      const endDt = new Date(`${end}T00:00:00`);
      const days =
        Number.isFinite(startDt.getTime()) && Number.isFinite(endDt.getTime())
          ? Math.max(1, Math.round((endDt.getTime() - startDt.getTime()) / 86400000) + 1)
          : 1;
      const coverNames = (lv.handover_to_worker_ids || [])
        .map((id) => allWorkerNameMap.get(id))
        .filter(Boolean);
      return {
        id: lv.id,
        workerId: lv.worker_id,
        workerName: w?.name || allWorkerNameMap.get(lv.worker_id) || 'Staff',
        department: w?.department || 'General',
        startDate: start,
        endDate: end,
        dateRange: formatDateRangeShort(start, end),
        days,
        reason: String(lv.reason || '').trim(),
        coverNames,
      };
    })
    .sort((a, b) => b.startDate.localeCompare(a.startDate));

  const totalSopExpected = sopReportRows.reduce((acc, s) => acc + s.expected, 0);
  const totalSopCompleted = sopReportRows.reduce((acc, s) => acc + s.completed, 0);
  const totalSopDueExpected = sopReportRows.reduce((acc, s) => acc + s.dueExpected, 0);
  const totalSopDueCompleted = sopReportRows.reduce((acc, s) => acc + s.dueCompleted, 0);
  const totalSopNoDueTime = sopReportRows.reduce((acc, s) => acc + s.noDueTime, 0);
  const totalSopPending = sopReportRows.reduce((acc, s) => acc + s.pending, 0);
  const totalSopOnTime = sopReportRows.reduce((acc, s) => acc + s.onTime, 0);
  const totalSopLate = sopReportRows.reduce((acc, s) => acc + s.late, 0);
  const totalSopApproved = sopReportRows.reduce((acc, s) => acc + s.approved, 0);
  const totalSopRejected = sopReportRows.reduce((acc, s) => acc + s.rejected, 0);
  const sopOnTimePct =
    totalSopDueCompleted > 0 ? Math.round((totalSopOnTime / totalSopDueCompleted) * 100) : null;

  const kpis = {
    staffCount: staffRows.length,
    attendancePct: totalTrackedDays > 0 ? Math.round((totalPresent / totalTrackedDays) * 100) : 0,
    totalPresent,
    totalAbsent,
    totalLeaveDays,
    onTimeCheckInPct:
      totalPresent > 0 ? Math.round(((totalPresent - totalLateCheckIns) / totalPresent) * 100) : 0,
    totalLateCheckIns,
    totalLateCheckInLabel: totalLateCheckInMinutes > 0 ? formatDurationMinutes(totalLateCheckInMinutes) : '0m',
    totalEarlyOuts,
    totalOvertimeMinutes,
    totalOvertimeLabel: totalOvertimeMinutes > 0 ? formatDurationMinutes(totalOvertimeMinutes) : '0m',
    totalOvertimeShifts,
    totalWorkedMinutes,
    totalWorkedLabel: totalWorkedMinutes > 0 ? formatDurationMinutes(totalWorkedMinutes) : '0m',
    totalLunchLate,
    sopCompletionPct:
      totalSopExpected > 0 ? Math.min(100, Math.round((totalSopCompleted / totalSopExpected) * 100)) : 0,
    sopOnTimePct,
    sopHasDueTasks: totalSopDueCompleted > 0,
    sopGraceMinutes: graceMinutes,
    totalSopExpected,
    totalSopCompleted,
    totalSopDueExpected,
    totalSopDueCompleted,
    totalSopNoDueTime,
    totalSopPending,
    totalSopOnTime,
    totalSopLate,
    totalSopApproved,
    totalSopRejected,
    totalIssues: monthQueries.length,
  };

  return {
    year,
    month,
    monthPrefix,
    monthLabel,
    departmentFilter,
    elapsedDaysCount,
    kpis,
    staffRows,
    overtimeShiftRows,
    sopReportRows,
    sopActivityRows,
    attendanceLogRows,
    leaveRows,
  };
}

function fitSheetColumns(sheet, rows) {
  if (!rows.length) return;
  const keys = Object.keys(rows[0]);
  sheet['!cols'] = keys.map((k) => {
    const maxLen = Math.max(
      k.length,
      ...rows.map((r) => String(r[k] ?? '').length)
    );
    return { wch: Math.min(38, Math.max(11, maxLen + 3)) };
  });
}

function makeFileSlug(text) {
  return String(text || 'report')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'report';
}

export function exportReportExcel(report, { orgName = 'Churmuri Task', outletName = 'All Outlets' } = {}) {
  const wb = XLSX.utils.book_new();
  const { kpis } = report;

  // 1. Summary sheet
  const summaryRows = [
    { Metric: 'Organization', Value: orgName },
    { Metric: 'Outlet', Value: outletName },
    { Metric: 'Report Period', Value: report.monthLabel },
    { Metric: 'Department Filter', Value: report.departmentFilter },
    { Metric: 'Generated At', Value: new Date().toLocaleString() },
    { Metric: '', Value: '' },
    { Metric: 'Staff Count', Value: kpis.staffCount },
    { Metric: 'Attendance Rate', Value: `${kpis.attendancePct}%` },
    { Metric: 'Present Days (Total)', Value: kpis.totalPresent },
    { Metric: 'Absent Days (Total)', Value: kpis.totalAbsent },
    { Metric: 'On-Time Check-In Rate', Value: `${kpis.onTimeCheckInPct}%` },
    { Metric: 'Late Check-Ins', Value: `${kpis.totalLateCheckIns} (${kpis.totalLateCheckInLabel})` },
    { Metric: 'Early Check-Outs', Value: kpis.totalEarlyOuts },
    { Metric: 'Lunch Late / Unreturned', Value: kpis.totalLunchLate },
    { Metric: 'Total Hours Worked', Value: kpis.totalWorkedLabel },
    { Metric: 'Total Overtime', Value: `${kpis.totalOvertimeLabel} (${kpis.totalOvertimeShifts} shifts)` },
    { Metric: '', Value: '' },
    { Metric: 'SOP Completion Rate', Value: `${kpis.sopCompletionPct}%` },
    { Metric: 'SOP On-Time Rate (Due Tasks)', Value: kpis.sopOnTimePct === null ? '—' : `${kpis.sopOnTimePct}%` },
    { Metric: 'SOPs Completed (On Time)', Value: kpis.totalSopOnTime },
    { Metric: 'SOPs Completed (Late)', Value: kpis.totalSopLate },
    { Metric: 'SOPs Completed (Flexible / No Due Time)', Value: kpis.totalSopNoDueTime },
    { Metric: 'SOPs Pending / Missed', Value: kpis.totalSopPending },
    { Metric: 'SOPs Approved', Value: kpis.totalSopApproved },
    { Metric: 'SOPs Sent for Redo', Value: kpis.totalSopRejected },
    { Metric: 'Issues / Queries Raised', Value: kpis.totalIssues },
  ];
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  fitSheetColumns(wsSummary, summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

  // 2. Staff Attendance, Work & Overtime
  const staffSheetRows = report.staffRows.map((s) => ({
    Staff: s.name,
    Department: s.department,
    Role: s.role,
    Phone: s.phone,
    Shift: s.shiftLabel,
    Present: s.presentDays,
    Absent: s.absentDays,
    'Attendance %': `${s.attendancePct}%`,
    'Late Check-Ins': s.lateCheckInDays,
    'Total Late Time': s.lateCheckInLabel,
    'Early Outs': s.earlyCheckOutDays,
    'Total Worked': s.totalWorkedLabel,
    'Overtime Shifts': s.overtimeDays,
    'Total Overtime': s.overtimeLabel,
    'Overtime (Mins)': s.overtimeMinutes,
    'Lunch Late': s.lunchLateDays,
    'SOPs Done': `${s.tasksCompleted}/${s.tasksAssigned}`,
    'SOP On-Time %': s.taskOnTimePct === null ? 'Flexible' : `${s.taskOnTimePct}%`,
    'Redo Count': s.tasksRejected,
  }));
  if (staffSheetRows.length) {
    const ws = XLSX.utils.json_to_sheet(staffSheetRows);
    fitSheetColumns(ws, staffSheetRows);
    XLSX.utils.book_append_sheet(wb, ws, 'Staff & Overtime');
  }

  // 3. Overtime Shifts Detail
  const otSheetRows = report.overtimeShiftRows.map((r) => ({
    Date: r.dayKey,
    Staff: r.workerName,
    Department: r.department,
    Shift: r.shiftLabel,
    'Check-In': r.checkIn,
    'Check-Out': r.checkOut,
    Worked: r.workedLabel,
    Overtime: r.overtimeLabel,
    'Overtime (Mins)': r.overtimeMinutes,
  }));
  if (otSheetRows.length) {
    const ws = XLSX.utils.json_to_sheet(otSheetRows);
    fitSheetColumns(ws, otSheetRows);
    XLSX.utils.book_append_sheet(wb, ws, 'Overtime Shifts');
  }

  // 4. Monthly SOP Report
  const sopSheetRows = report.sopReportRows.map((s) => ({
    SOP: s.title,
    Department: s.department,
    Frequency: s.typeLabel,
    'Due Time': s.dueLabel,
    Expected: s.expected,
    Completed: s.completed,
    Pending: s.pending,
    'On Time': s.onTime,
    Late: s.late,
    Flexible: s.noDueTime,
    Approved: s.approved,
    Redo: s.rejected,
    'On-Time %': s.onTimePct === null ? 'Flexible' : `${s.onTimePct}%`,
    'Completion %': `${s.completionPct}%`,
    'Photo Proofs': s.photoProofCount,
  }));
  if (sopSheetRows.length) {
    const ws = XLSX.utils.json_to_sheet(sopSheetRows);
    fitSheetColumns(ws, sopSheetRows);
    XLSX.utils.book_append_sheet(wb, ws, 'SOP Monthly');
  }

  // 5. SOP Activity Log
  const sopLogRows = report.sopActivityRows.map((r) => ({
    Date: r.dayKey,
    SOP: r.sopTitle,
    Staff: r.workerName,
    Department: r.department,
    'Due Time': r.dueLabel,
    'Submitted At': r.submittedAt,
    Timeliness: r.timeliness,
    Review: r.reviewStatus,
    Steps: r.stepsLabel,
  }));
  if (sopLogRows.length) {
    const ws = XLSX.utils.json_to_sheet(sopLogRows);
    fitSheetColumns(ws, sopLogRows);
    XLSX.utils.book_append_sheet(wb, ws, 'SOP Log');
  }

  // 6. Attendance Log
  const attSheetRows = report.attendanceLogRows.map((r) => ({
    Date: r.dayKey,
    Staff: r.workerName,
    Department: r.department,
    Shift: r.shiftLabel,
    'Check-In': r.checkIn,
    'Check-Out': r.checkOut,
    Punctuality: r.punctuality,
    Worked: r.workedLabel,
    Overtime: r.overtimeLabel,
    'Early Out': r.earlyOutLabel,
    Lunch: r.lunchStatusLabel,
  }));
  if (attSheetRows.length) {
    const ws = XLSX.utils.json_to_sheet(attSheetRows);
    fitSheetColumns(ws, attSheetRows);
    XLSX.utils.book_append_sheet(wb, ws, 'Attendance Log');
  }

  const fileName = `${makeFileSlug(orgName)}-report-${report.monthPrefix.slice(0, 7)}.xlsx`;
  XLSX.writeFile(wb, fileName);
}

export function exportReportPdf(report, { orgName = 'Churmuri Task', outletName = 'All Outlets' } = {}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 36;
  const contentW = pageW - margin * 2;
  const { kpis } = report;

  const COLORS = {
    ink: [20, 20, 20],
    muted: [92, 92, 88],
    border: [226, 228, 225],
    softBg: [246, 247, 245],
    green: [6, 95, 70],
    greenBg: [236, 253, 245],
    amber: [180, 83, 9],
    amberBg: [255, 251, 235],
    red: [185, 28, 28],
    redBg: [254, 242, 242],
    indigo: [55, 48, 163],
    indigoBg: [238, 242, 255],
  };

  // Top Executive Header Banner
  doc.setFillColor(...COLORS.ink);
  doc.rect(0, 0, pageW, 82, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(`${orgName} — Operations Report`, margin, 36);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(212, 214, 210);
  const subParts = [
    report.monthLabel,
    outletName || 'All Outlets',
    report.departmentFilter !== 'All' ? `Dept: ${report.departmentFilter}` : 'All Departments',
  ];
  doc.text(subParts.join('  •  '), margin, 57);

  doc.setFontSize(9.5);
  doc.text(`Generated ${new Date().toLocaleDateString()}`, pageW - margin, 36, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(134, 239, 172);
  doc.text(`${kpis.staffCount} Staff  •  ${report.sopReportRows.length} SOPs`, pageW - margin, 57, { align: 'right' });

  // KPI Glance Cards (6 across)
  const kpiCards = [
    {
      label: 'ATTENDANCE',
      value: `${kpis.attendancePct}%`,
      sub: `${kpis.totalPresent} present · ${kpis.totalAbsent} absent`,
      color: kpis.attendancePct >= 85 ? COLORS.green : kpis.attendancePct >= 65 ? COLORS.amber : COLORS.red,
      bg: kpis.attendancePct >= 85 ? COLORS.greenBg : kpis.attendancePct >= 65 ? COLORS.amberBg : COLORS.redBg,
    },
    {
      label: 'ON-TIME CHECK-INS',
      value: `${kpis.onTimeCheckInPct}%`,
      sub: `${kpis.totalLateCheckIns} late (${kpis.totalLateCheckInLabel})`,
      color: kpis.totalLateCheckIns === 0 ? COLORS.green : COLORS.amber,
      bg: kpis.totalLateCheckIns === 0 ? COLORS.greenBg : COLORS.amberBg,
    },
    {
      label: 'TOTAL OVERTIME',
      value: kpis.totalOvertimeLabel,
      sub: `${kpis.totalOvertimeShifts} overtime ${kpis.totalOvertimeShifts === 1 ? 'shift' : 'shifts'}`,
      color: kpis.totalOvertimeMinutes > 0 ? COLORS.indigo : COLORS.ink,
      bg: kpis.totalOvertimeMinutes > 0 ? COLORS.indigoBg : COLORS.softBg,
    },
    {
      label: 'SOP ON-TIME RATE',
      value: kpis.sopOnTimePct === null ? '—' : `${kpis.sopOnTimePct}%`,
      sub:
        kpis.totalSopDueCompleted > 0
          ? `${kpis.totalSopOnTime} on time · ${kpis.totalSopLate} late`
          : `${kpis.totalSopNoDueTime} flexible (no due time)`,
      color:
        kpis.sopOnTimePct === null
          ? COLORS.ink
          : kpis.sopOnTimePct >= 85
          ? COLORS.green
          : kpis.sopOnTimePct >= 65
          ? COLORS.amber
          : COLORS.red,
      bg:
        kpis.sopOnTimePct === null
          ? COLORS.softBg
          : kpis.sopOnTimePct >= 85
          ? COLORS.greenBg
          : kpis.sopOnTimePct >= 65
          ? COLORS.amberBg
          : COLORS.redBg,
    },
    {
      label: 'SOP COMPLETION',
      value: `${kpis.sopCompletionPct}%`,
      sub: `${kpis.totalSopCompleted}/${kpis.totalSopExpected} completed`,
      color: COLORS.ink,
      bg: COLORS.softBg,
    },
    {
      label: 'REDO & ISSUES',
      value: `${kpis.totalSopRejected}`,
      sub: `${kpis.totalIssues} queries · ${kpis.totalEarlyOuts} early outs`,
      color: kpis.totalSopRejected > 0 ? COLORS.red : COLORS.green,
      bg: kpis.totalSopRejected > 0 ? COLORS.redBg : COLORS.greenBg,
    },
  ];

  const cardGap = 10;
  const cardW = (contentW - cardGap * (kpiCards.length - 1)) / kpiCards.length;
  const cardY = 98;
  const cardH = 66;

  kpiCards.forEach((card, i) => {
    const x = margin + i * (cardW + cardGap);
    doc.setFillColor(...card.bg);
    doc.setDrawColor(...COLORS.border);
    doc.roundedRect(x, cardY, cardW, cardH, 8, 8, 'FD');

    doc.setTextColor(...COLORS.muted);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(card.label, x + 10, cardY + 17);

    doc.setTextColor(...card.color);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text(card.value, x + 10, cardY + 39);

    doc.setTextColor(...COLORS.muted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.text(card.sub, x + 10, cardY + 55);
  });

  // Helper for section headings
  const drawSectionHeading = (title, subtitle, yPos) => {
    doc.setTextColor(...COLORS.ink);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(title, margin, yPos);
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(...COLORS.muted);
      doc.text(subtitle, pageW - margin, yPos, { align: 'right' });
    }
    doc.setDrawColor(...COLORS.border);
    doc.line(margin, yPos + 5, pageW - margin, yPos + 5);
  };

  // Section 1: Staff Attendance, Work & Overtime
  let cursorY = 188;
  drawSectionHeading(
    '1. Staff Attendance, Work & Overtime Summary',
    `Totals: ${kpis.totalWorkedLabel} worked · ${kpis.totalOvertimeLabel} overtime`,
    cursorY
  );

  autoTable(doc, {
    startY: cursorY + 11,
    margin: { left: margin, right: margin },
    theme: 'grid',
    head: [[
      'Staff Member',
      'Dept',
      'Shift',
      'Present',
      'Absent',
      'Late In',
      'Early Out',
      'Worked',
      'Overtime',
      'SOPs',
      'On-Time %',
    ]],
    body: report.staffRows.length
      ? [
          ...report.staffRows.map((s) => [
            s.name,
            s.department,
            s.shiftLabel,
            `${s.presentDays} (${s.attendancePct}%)`,
            String(s.absentDays),
            s.lateCheckInDays > 0 ? `${s.lateCheckInDays} (${s.lateCheckInLabel})` : '—',
            s.earlyCheckOutDays > 0 ? `${s.earlyCheckOutDays} (${s.earlyCheckOutLabel})` : '—',
            s.totalWorkedLabel,
            s.overtimeMinutes > 0 ? `+${s.overtimeLabel} (${s.overtimeDays}d)` : '—',
            `${s.tasksCompleted}/${s.tasksAssigned}`,
            s.taskOnTimePct === null ? '—' : `${s.taskOnTimePct}%`,
          ]),
          [
            'TOTAL / AVG',
            '',
            '',
            `${kpis.totalPresent} (${kpis.attendancePct}%)`,
            String(kpis.totalAbsent),
            `${kpis.totalLateCheckIns} (${kpis.totalLateCheckInLabel})`,
            String(kpis.totalEarlyOuts),
            kpis.totalWorkedLabel,
            kpis.totalOvertimeMinutes > 0 ? `+${kpis.totalOvertimeLabel}` : '0m',
            `${kpis.totalSopCompleted}/${kpis.totalSopExpected}`,
            kpis.sopOnTimePct === null ? '—' : `${kpis.sopOnTimePct}%`,
          ],
        ]
      : [['No staff records found for this filter', '', '', '', '', '', '', '', '', '', '']],
    styles: {
      fontSize: 8.3,
      cellPadding: 5.5,
      lineColor: COLORS.border,
      lineWidth: 0.5,
      textColor: COLORS.ink,
    },
    headStyles: {
      fillColor: COLORS.ink,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [250, 251, 250],
    },
    didParseCell(data) {
      if (data.section !== 'body' || report.staffRows.length === 0) return;
      const isTotal = data.row.index === report.staffRows.length;
      if (isTotal) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = COLORS.softBg;
        return;
      }
      const row = report.staffRows[data.row.index];
      if (!row) return;
      if (data.column.index === 8 && row.overtimeMinutes > 0) {
        data.cell.styles.textColor = COLORS.indigo;
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = COLORS.indigoBg;
      }
      if (data.column.index === 5 && row.lateCheckInDays > 0) {
        data.cell.styles.textColor = COLORS.amber;
        data.cell.styles.fontStyle = 'bold';
      }
      if (data.column.index === 4 && row.absentDays > 0) {
        data.cell.styles.textColor = COLORS.red;
        data.cell.styles.fontStyle = 'bold';
      }
      if (data.column.index === 10) {
        data.cell.styles.fontStyle = 'bold';
        if (row.taskOnTimePct === null) {
          data.cell.styles.textColor = COLORS.muted;
        } else {
          data.cell.styles.textColor =
            row.taskOnTimePct >= 85 ? COLORS.green : row.taskOnTimePct >= 65 ? COLORS.amber : COLORS.red;
        }
      }
    },
  });

  // Section 2: Monthly SOP Performance
  cursorY = (doc.lastAutoTable?.finalY || cursorY + 40) + 24;
  if (cursorY > pageH - 130) {
    doc.addPage();
    cursorY = 48;
  }
  drawSectionHeading(
    '2. Monthly SOP Report (On-Time vs Late)',
    `${kpis.totalSopOnTime} on time · ${kpis.totalSopLate} late · ${kpis.totalSopPending} pending${kpis.totalSopNoDueTime > 0 ? ` · ${kpis.totalSopNoDueTime} flexible` : ''}`,
    cursorY
  );

  autoTable(doc, {
    startY: cursorY + 11,
    margin: { left: margin, right: margin },
    theme: 'grid',
    head: [[
      'SOP Checklist',
      'Dept',
      'Type',
      'Due Time',
      'Expected',
      'Completed',
      'On Time',
      'Late',
      'Pending',
      'Redo',
      'On-Time %',
    ]],
    body: report.sopReportRows.length
      ? report.sopReportRows.map((s) => [
          s.title,
          s.department,
          s.typeLabel,
          s.dueLabel,
          String(s.expected),
          String(s.completed),
          String(s.onTime),
          String(s.late),
          String(s.pending),
          String(s.rejected),
          s.onTimePct === null ? 'Flex' : `${s.onTimePct}%`,
        ])
      : [['No SOP records found for this filter', '', '', '', '', '', '', '', '', '', '']],
    styles: {
      fontSize: 8.3,
      cellPadding: 5.5,
      lineColor: COLORS.border,
      lineWidth: 0.5,
      textColor: COLORS.ink,
    },
    headStyles: {
      fillColor: [30, 58, 49],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [250, 251, 250],
    },
    didParseCell(data) {
      if (data.section !== 'body' || report.sopReportRows.length === 0) return;
      const row = report.sopReportRows[data.row.index];
      if (!row) return;
      if (data.column.index === 7 && row.late > 0) {
        data.cell.styles.textColor = COLORS.amber;
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = COLORS.amberBg;
      }
      if (data.column.index === 9 && row.rejected > 0) {
        data.cell.styles.textColor = COLORS.red;
        data.cell.styles.fontStyle = 'bold';
      }
      if (data.column.index === 10) {
        data.cell.styles.fontStyle = 'bold';
        if (row.onTimePct === null) {
          data.cell.styles.textColor = COLORS.muted;
        } else {
          data.cell.styles.textColor =
            row.onTimePct >= 85 ? COLORS.green : row.onTimePct >= 65 ? COLORS.amber : COLORS.red;
        }
      }
    },
  });

  // Section 3: Overtime Shift Details (when present)
  if (report.overtimeShiftRows.length > 0) {
    cursorY = (doc.lastAutoTable?.finalY || cursorY + 40) + 24;
    if (cursorY > pageH - 130) {
      doc.addPage();
      cursorY = 48;
    }
    drawSectionHeading(
      '3. Overtime Shift Details',
      `${report.overtimeShiftRows.length} shifts · ${kpis.totalOvertimeLabel} total`,
      cursorY
    );

    autoTable(doc, {
      startY: cursorY + 11,
      margin: { left: margin, right: margin },
      theme: 'grid',
      head: [['Date', 'Staff Member', 'Dept', 'Scheduled Shift', 'Check-In', 'Check-Out', 'Worked', 'Overtime']],
      body: report.overtimeShiftRows.slice(0, 60).map((r) => [
        r.dateLabel,
        r.workerName,
        r.department,
        r.shiftLabel,
        r.checkIn,
        r.checkOut,
        r.workedLabel,
        `+${r.overtimeLabel}`,
      ]),
      styles: {
        fontSize: 8.3,
        cellPadding: 5,
        lineColor: COLORS.border,
        lineWidth: 0.5,
        textColor: COLORS.ink,
      },
      headStyles: {
        fillColor: COLORS.indigo,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
      },
      didParseCell(data) {
        if (data.section === 'body' && data.column.index === 7) {
          data.cell.styles.textColor = COLORS.indigo;
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fillColor = COLORS.indigoBg;
        }
      },
    });
  }

  // Page Footers
  const totalPages = doc.internal.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(...COLORS.border);
    doc.line(margin, pageH - 28, pageW - margin, pageH - 28);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.muted);
    doc.text(`${orgName} · ${report.monthLabel} Operations Report`, margin, pageH - 15);
    doc.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 15, { align: 'right' });
  }

  const fileName = `${makeFileSlug(orgName)}-report-${report.monthPrefix.slice(0, 7)}.pdf`;
  doc.save(fileName);
}
