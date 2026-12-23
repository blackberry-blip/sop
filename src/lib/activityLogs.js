import { getWorkerDepartment } from './departments.js';
import { getWorkerWorkHours, formatDurationMinutes } from './attendance.js';
import { getWorkerShift, formatShiftLabel, evaluateShiftAttendance } from './shifts.js';
import {
  getWorkerLunchSchedule,
  getTodayLunchReturn,
  evaluateLunchStatus,
  formatLunchWindowLabel,
} from './lunchBreak.js';
import { getSopDueTime, formatDueTime } from './dueTime.js';
import { getCompletionReview } from './reviews.js';
import { isOverdueTaskQuery } from './queries.js';

function toDayKeyFromDate(dt) {
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

function getDueMsForDay(dayKey, dueTime) {
  if (!dayKey || dayKey === 'once' || !dueTime) return null;
  const [y, m, d] = String(dayKey).split('-').map(Number);
  const [hh, mm] = String(dueTime).split(':').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d) || !Number.isFinite(hh) || !Number.isFinite(mm)) {
    return null;
  }
  return new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
}

function getEndMsForDay(dayKey, hhmm) {
  return getDueMsForDay(dayKey, hhmm);
}

/**
 * Builds a single unified, chronologically sorted stream of staff activity logs
 * from attendance, lunch breaks, SOP completions/reviews, queries, and notice
 * acknowledgements.
 */
export function buildStaffActivityLogs({
  workers = [],
  sops = [],
  completions = [],
  attendanceLogs = [],
  queries = [],
  notices = [],
  noticeAcks = [],
  nowMs = Date.now(),
}) {
  const workerMap = new Map(workers.map((w) => [w.id, w]));
  const sopMap = new Map(sops.map((s) => [s.id, s]));
  const noticeMap = new Map(notices.map((n) => [n.id, n]));
  const logs = [];

  const getWorkerMeta = (workerId) => {
    const w = workerMap.get(workerId);
    if (!w) return null;
    return {
      worker: w,
      workerId: w.id,
      workerName: w.full_name || 'Staff member',
      phone: w.phone || '',
      department: getWorkerDepartment(w),
    };
  };

  // 1. Attendance & Lunch break logs
  attendanceLogs.forEach((l) => {
    const meta = getWorkerMeta(l?.worker_id);
    if (!meta) return;
    const shift = getWorkerShift(meta.worker);
    const workHours = getWorkerWorkHours(meta.worker);
    const lunch = getWorkerLunchSchedule(meta.worker);
    const dayKey = l.day_key || (l.checked_in_at ? toDayKeyFromDate(new Date(l.checked_in_at)) : '');
    const shiftLabel = formatShiftLabel(shift);
    const evalRes = evaluateShiftAttendance({
      log: l,
      shift,
      workHours,
      dayKey,
      nowMs,
    });

    if (l.checked_in_at) {
      const ts = new Date(l.checked_in_at).getTime();
      if (Number.isFinite(ts)) {
        logs.push({
          id: `att-in-${l.id || `${meta.workerId}-${dayKey}`}`,
          timestamp: ts,
          dayKey,
          workerId: meta.workerId,
          workerName: meta.workerName,
          phone: meta.phone,
          department: meta.department,
          category: 'attendance',
          severity: evalRes.isLateCheckIn ? 'warn' : 'ok',
          isIssue: evalRes.isLateCheckIn,
          title: evalRes.isLateCheckIn
            ? `Late check-in (+${evalRes.lateCheckInLabel})`
            : 'Checked in on time',
          reason: evalRes.isLateCheckIn
            ? `Scheduled check-in was ${formatDueTime(shift?.startTime)}`
            : shiftLabel
            ? `Shift ${shiftLabel}`
            : 'Attendance QR scan',
        });
      }
    }

    if (l.checked_out_at) {
      const ts = new Date(l.checked_out_at).getTime();
      if (Number.isFinite(ts)) {
        const isOt = evalRes.isOvertime;
        const isEarly = evalRes.isEarlyCheckOut;
        const reasonParts = [`Worked ${evalRes.workedLabel}`];
        if (isOt) reasonParts.push(`Overtime +${evalRes.overtimeLabel}`);
        if (isEarly) reasonParts.push(`Left ${evalRes.earlyCheckOutLabel} early`);
        if (shiftLabel) reasonParts.push(`Shift ${shiftLabel}`);

        logs.push({
          id: `att-out-${l.id || `${meta.workerId}-${dayKey}`}`,
          timestamp: ts,
          dayKey,
          workerId: meta.workerId,
          workerName: meta.workerName,
          phone: meta.phone,
          department: meta.department,
          category: 'attendance',
          severity: isEarly ? 'warn' : isOt ? 'info' : 'neutral',
          isIssue: isEarly,
          title: isOt
            ? `Checked out (+${evalRes.overtimeLabel} OT)`
            : isEarly
            ? `Early check-out (-${evalRes.earlyCheckOutLabel})`
            : 'Checked out',
          reason: reasonParts.join(' · '),
        });
      }
    }

    // Lunch break return / late return
    if (lunch && dayKey) {
      const retIso = getTodayLunchReturn(meta.workerId, dayKey, l);
      const windowLabel = formatLunchWindowLabel(lunch);
      const endMs = getEndMsForDay(dayKey, lunch.endTime);

      if (retIso) {
        const retMs = new Date(retIso).getTime();
        if (Number.isFinite(retMs)) {
          const lateMins = endMs !== null ? Math.floor((retMs - endMs) / 60000) : 0;
          const isLate = lateMins >= 1;
          logs.push({
            id: `lunch-ret-${l.id || `${meta.workerId}-${dayKey}`}`,
            timestamp: retMs,
            dayKey,
            workerId: meta.workerId,
            workerName: meta.workerName,
            phone: meta.phone,
            department: meta.department,
            category: 'lunch',
            severity: isLate ? 'danger' : 'ok',
            isIssue: isLate,
            title: isLate
              ? `Lunch return late (+${formatDurationMinutes(lateMins)})`
              : 'Returned from lunch on time',
            reason: isLate
              ? `Lunch break window ended at ${formatDueTime(lunch.endTime)} (${windowLabel})`
              : `Scanned QR back · ${windowLabel}`,
          });
        }
      } else if (!l.checked_out_at) {
        const lEval = evaluateLunchStatus(lunch, nowMs, null);
        if (lEval.phase === 'overdue' && dayKey === toDayKeyFromDate(new Date(nowMs))) {
          const overdueMins = Math.max(1, Math.floor((lEval.overdueMs || 0) / 60000));
          logs.push({
            id: `lunch-overdue-${meta.workerId}-${dayKey}`,
            timestamp: endMs || nowMs,
            dayKey,
            workerId: meta.workerId,
            workerName: meta.workerName,
            phone: meta.phone,
            department: meta.department,
            category: 'lunch',
            severity: 'danger',
            isIssue: true,
            title: `Lunch break overdue (+${formatDurationMinutes(overdueMins)})`,
            reason: `Has not scanned QR back yet · Window ${windowLabel}`,
          });
        }
      }
    }
  });

  // 2. SOP completion & review logs
  completions.forEach((c) => {
    const meta = getWorkerMeta(c?.worker_id);
    const sop = sopMap.get(c?.sop_id);
    if (!meta || !sop) return;
    const dueTime = getSopDueTime(sop);
    const rev = getCompletionReview(c);

    if (c.completed_at) {
      const doneMs = new Date(c.completed_at).getTime();
      if (Number.isFinite(doneMs)) {
        const refDayKey =
          c.day_key === 'once' ? toDayKeyFromDate(new Date(doneMs)) : c.day_key;
        const dueMs = getDueMsForDay(refDayKey, dueTime);
        const lateMins = dueMs !== null ? Math.floor((doneMs - dueMs) / 60000) : 0;
        const isLate = lateMins >= 1;

        logs.push({
          id: `sop-done-${c.id || `${sop.id}-${meta.workerId}-${c.day_key}`}`,
          timestamp: doneMs,
          dayKey: refDayKey,
          workerId: meta.workerId,
          workerName: meta.workerName,
          phone: meta.phone,
          department: meta.department,
          category: 'sop',
          severity: isLate ? 'warn' : 'ok',
          isIssue: isLate,
          title: isLate
            ? `Task delayed: ${sop.title} (+${formatDurationMinutes(lateMins)})`
            : `Completed: ${sop.title}`,
          reason: dueTime
            ? isLate
              ? `Submitted late · Due ${formatDueTime(dueTime)}`
              : `Submitted on time · Due ${formatDueTime(dueTime)}`
            : 'Checklist submitted',
        });
      }
    }

    if (rev.status === 'rejected') {
      const revMs = rev.reviewedAt
        ? new Date(rev.reviewedAt).getTime()
        : c.updated_at
        ? new Date(c.updated_at).getTime()
        : NaN;
      if (Number.isFinite(revMs)) {
        logs.push({
          id: `sop-redo-${c.id || `${sop.id}-${meta.workerId}-${c.day_key}`}`,
          timestamp: revMs,
          dayKey: toDayKeyFromDate(new Date(revMs)),
          workerId: meta.workerId,
          workerName: meta.workerName,
          phone: meta.phone,
          department: meta.department,
          category: 'sop',
          severity: 'danger',
          isIssue: true,
          title: `Sent for redo: ${sop.title}`,
          reason: rev.reason || 'Manager requested a redo',
        });
      }
    } else if (rev.status === 'approved' && rev.reviewedAt) {
      const revMs = new Date(rev.reviewedAt).getTime();
      if (Number.isFinite(revMs)) {
        logs.push({
          id: `sop-app-${c.id || `${sop.id}-${meta.workerId}-${c.day_key}`}`,
          timestamp: revMs,
          dayKey: toDayKeyFromDate(new Date(revMs)),
          workerId: meta.workerId,
          workerName: meta.workerName,
          phone: meta.phone,
          department: meta.department,
          category: 'sop',
          severity: 'ok',
          isIssue: false,
          title: `Approved: ${sop.title}`,
          reason: 'Manager verified and approved this checklist',
        });
      }
    }
  });

  // 3. Query & overdue alert logs (note: queries auto-expire after 6h in queries.js)
  queries.forEach((q) => {
    const meta = getWorkerMeta(q?.worker_id);
    if (!meta || !q.created_at) return;
    const ts = new Date(q.created_at).getTime();
    if (!Number.isFinite(ts)) return;
    const isOverdueAlert = isOverdueTaskQuery(q);
    const hasReply = q.status === 'replied' && Boolean(String(q.manager_reply || '').trim());

    logs.push({
      id: `query-${q.id}`,
      timestamp: ts,
      dayKey: toDayKeyFromDate(new Date(ts)),
      workerId: meta.workerId,
      workerName: meta.workerName,
      phone: meta.phone,
      department: meta.department,
      category: 'query',
      severity: isOverdueAlert ? 'danger' : 'info',
      isIssue: true,
      title: isOverdueAlert ? 'Delayed task alert' : 'Query sent',
      reason: hasReply
        ? `${q.message} · Reply: ${q.manager_reply}`
        : String(q.message || ''),
    });
  });

  // 4. Notice acknowledgements
  noticeAcks.forEach((ack) => {
    const meta = getWorkerMeta(ack?.worker_id);
    if (!meta || !ack.acknowledged_at) return;
    const ts = new Date(ack.acknowledged_at).getTime();
    if (!Number.isFinite(ts)) return;
    const notice = noticeMap.get(ack.notice_id);
    const noticeTitle = notice?.title?.trim() || 'Team notice';
    const snippet = notice?.message ? String(notice.message).slice(0, 120) : '';

    logs.push({
      id: `ack-${ack.id || `${ack.notice_id}-${ack.worker_id}`}`,
      timestamp: ts,
      dayKey: toDayKeyFromDate(new Date(ts)),
      workerId: meta.workerId,
      workerName: meta.workerName,
      phone: meta.phone,
      department: meta.department,
      category: 'notice',
      severity: 'neutral',
      isIssue: false,
      title: `Acknowledged: ${noticeTitle}`,
      reason: snippet || 'Marked notice as read',
    });
  });

  logs.sort((a, b) => b.timestamp - a.timestamp);
  return logs;
}
