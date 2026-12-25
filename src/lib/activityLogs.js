import { getWorkerDepartment, getSopDepartment } from './departments.js';
import { getWorkerWorkHours, formatDurationMinutes } from './attendance.js';
import { getWorkerShift, formatShiftLabel, evaluateShiftAttendance } from './shifts.js';
import {
  getWorkerLunchSchedule,
  getTodayLunchReturn,
  evaluateLunchStatus,
} from './lunchBreak.js';
import { getSopDueTime, formatDueTime } from './dueTime.js';
import { getCompletionReview } from './reviews.js';
import { getStepPhotos } from './sopEngine.js';
import { isOverdueTaskQuery } from './queries.js';
import { formatDateRangeShort } from './handovers.js';

function toDayKeyFromDate(dt) {
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

function getDueMsForDay(dayKey, dueTime) {
  if (!dayKey || dayKey === 'once' || !dueTime) return null;
  const [y, m, d] = String(dayKey).split('-').map(Number);
  const [hh, mm] = String(dueTime).split(':').map(Number);
  if (
    !Number.isFinite(y) ||
    !Number.isFinite(m) ||
    !Number.isFinite(d) ||
    !Number.isFinite(hh) ||
    !Number.isFinite(mm)
  ) {
    return null;
  }
  return new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
}

function cleanQuerySnippet(msg) {
  const s = String(msg || '').trim();
  return s
    .replace(/^Overdue task:\s*/i, '')
    .replace(/^Lunch break overdue:\s*/i, '')
    .slice(0, 120);
}

/**
 * Builds a single unified, chronologically sorted stream of concise staff activity logs
 * from attendance, lunch breaks, SOP completions/reviews, task handovers, leaves,
 * queries, and notice acknowledgements.
 */
export function buildStaffActivityLogs({
  workers = [],
  sops = [],
  completions = [],
  attendanceLogs = [],
  queries = [],
  notices = [],
  noticeAcks = [],
  handovers = [],
  leaves = [],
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
      workerName: w.full_name || 'Staff',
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
    const dayKey =
      l.day_key || (l.checked_in_at ? toDayKeyFromDate(new Date(l.checked_in_at)) : '');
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
            ? `Late in (+${evalRes.lateCheckInLabel})`
            : 'Checked in',
          reason: evalRes.isLateCheckIn
            ? `Shift ${formatDueTime(shift?.startTime)}`
            : shiftLabel || 'QR scan',
        });
      }
    }

    if (l.checked_out_at) {
      const ts = new Date(l.checked_out_at).getTime();
      if (Number.isFinite(ts)) {
        const isOt = evalRes.isOvertime;
        const isEarly = evalRes.isEarlyCheckOut;
        const parts = [evalRes.workedLabel];
        if (isOt) parts.push(`+${evalRes.overtimeLabel} OT`);
        if (isEarly) parts.push(`${evalRes.earlyCheckOutLabel} early`);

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
            ? `Overtime (+${evalRes.overtimeLabel})`
            : isEarly
            ? `Early out (-${evalRes.earlyCheckOutLabel})`
            : 'Checked out',
          reason: parts.join(' · '),
        });
      }
    }

    // Lunch break return / late return
    if (lunch && dayKey) {
      const retIso = getTodayLunchReturn(meta.workerId, dayKey, l);
      const endMs = getDueMsForDay(dayKey, lunch.endTime);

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
              ? `Lunch late (+${formatDurationMinutes(lateMins)})`
              : 'Lunch back',
            reason: isLate ? `Ended ${formatDueTime(lunch.endTime)}` : 'On time',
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
            title: `Lunch overdue (+${formatDurationMinutes(overdueMins)})`,
            reason: `Ended ${formatDueTime(lunch.endTime)}`,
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
    const stepCs = c.step_completions || {};
    let photoCount = 0;
    const seenPhotoUrls = new Set();
    Object.values(stepCs).forEach((s) => {
      if (!s || typeof s !== 'object') return;
      getStepPhotos(s).forEach((p) => {
        if (p?.url && !seenPhotoUrls.has(p.url)) {
          seenPhotoUrls.add(p.url);
          photoCount += 1;
        }
      });
    });
    const taskDepartment = getSopDepartment(sop);
    const attachMeta = {
      sop,
      worker: meta.worker,
      completion: c,
      review: rev,
      photoCount,
      taskDepartment,
    };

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
            ? `Delayed (+${formatDurationMinutes(lateMins)}) · ${sop.title}`
            : `Done · ${sop.title}`,
          reason: dueTime ? `Due ${formatDueTime(dueTime)}` : '',
          ...attachMeta,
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
          title: `Redo · ${sop.title}`,
          reason: rev.reason || 'Requested redo',
          ...attachMeta,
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
          title: `Approved · ${sop.title}`,
          reason: '',
          ...attachMeta,
        });
      }
    }
  });

  // 3. Task handovers (manual & leave-approved)
  handovers.forEach((h) => {
    if (!h || h.status === 'cancelled') return;
    const fromMeta = getWorkerMeta(h.from_worker_id);
    const toMeta = getWorkerMeta(h.to_worker_id);
    const sop = sopMap.get(h.sop_id);
    const tsRaw = h.created_at || (h.start_date ? `${h.start_date}T09:00:00` : '');
    const ts = tsRaw ? new Date(tsRaw).getTime() : NaN;
    if (!Number.isFinite(ts)) return;

    const fromName = fromMeta?.workerName || 'Staff';
    const toName = toMeta?.workerName || 'Staff';
    const taskTitle = sop?.title || 'Task';
    const dateRange = formatDateRangeShort(h.start_date, h.end_date);
    const isLeave = h.source === 'leave' || Boolean(h.leave_request_id);

    const reasonParts = [];
    if (isLeave) reasonParts.push('Leave handover');
    if (dateRange) reasonParts.push(dateRange);
    if (h.reason && !/^Leave cover:/i.test(h.reason)) reasonParts.push(String(h.reason).slice(0, 80));

    logs.push({
      id: `handover-${h.id}`,
      timestamp: ts,
      dayKey: toDayKeyFromDate(new Date(ts)),
      workerId: fromMeta?.workerId || h.from_worker_id,
      workerName: `${fromName} → ${toName}`,
      searchExtra: `${fromName} ${toName} ${taskTitle} handover ${isLeave ? 'leave' : 'manual'}`,
      phone: fromMeta?.phone || toMeta?.phone || '',
      department: fromMeta?.department || toMeta?.department || 'General',
      category: 'handover',
      severity: 'info',
      isIssue: false,
      title: `${fromName} handed "${taskTitle}" to ${toName}`,
      reason: reasonParts.join(' · '),
    });
  });

  // 4. Leave requests & decisions
  leaves.forEach((lv) => {
    if (!lv) return;
    const meta = getWorkerMeta(lv.worker_id);
    const tsRaw = lv.reviewed_at || lv.created_at;
    const ts = tsRaw ? new Date(tsRaw).getTime() : NaN;
    if (!Number.isFinite(ts)) return;
    const dateRange = formatDateRangeShort(lv.start_date, lv.end_date);
    const coverNames = (lv.handover_to_worker_ids || [])
      .map((id) => workerMap.get(id)?.full_name)
      .filter(Boolean);

    const status = lv.status || 'pending';
    const parts = [];
    if (lv.reason) parts.push(String(lv.reason).slice(0, 80));
    if (status === 'approved' && coverNames.length > 0) {
      parts.push(`Cover: ${coverNames.join(', ')}`);
    }
    if (status === 'rejected' && lv.manager_reason) {
      parts.push(String(lv.manager_reason).slice(0, 80));
    }

    logs.push({
      id: `leave-${lv.id}-${status}`,
      timestamp: ts,
      dayKey: toDayKeyFromDate(new Date(ts)),
      workerId: meta?.workerId || lv.worker_id,
      workerName: meta?.workerName || 'Staff',
      searchExtra: `${coverNames.join(' ')} leave ${status}`,
      phone: meta?.phone || '',
      department: meta?.department || 'General',
      category: 'leave',
      severity: status === 'approved' ? 'ok' : status === 'rejected' ? 'danger' : 'warn',
      isIssue: status === 'rejected',
      title:
        status === 'approved'
          ? `Leave approved · ${dateRange}`
          : status === 'rejected'
          ? `Leave rejected · ${dateRange}`
          : `Leave requested · ${dateRange}`,
      reason: parts.join(' · '),
    });
  });

  // 5. Query & overdue alert logs (note: queries auto-expire after 6h in queries.js)
  queries.forEach((q) => {
    const meta = getWorkerMeta(q?.worker_id);
    if (!meta || !q.created_at) return;
    const ts = new Date(q.created_at).getTime();
    if (!Number.isFinite(ts)) return;
    const isOverdueAlert = isOverdueTaskQuery(q);
    const isLunchAlert = String(q.message || '').startsWith('Lunch break overdue:');
    const hasReply = q.status === 'replied' && Boolean(String(q.manager_reply || '').trim());
    const cleaned = cleanQuerySnippet(q.message);

    logs.push({
      id: `query-${q.id}`,
      timestamp: ts,
      dayKey: toDayKeyFromDate(new Date(ts)),
      workerId: meta.workerId,
      workerName: meta.workerName,
      phone: meta.phone,
      department: meta.department,
      category: 'query',
      severity: isOverdueAlert || isLunchAlert ? 'danger' : 'info',
      isIssue: true,
      title: isLunchAlert ? 'Lunch overdue' : isOverdueAlert ? 'Delayed task' : 'Query',
      reason: hasReply ? `${cleaned} · ↩ ${String(q.manager_reply).slice(0, 60)}` : cleaned,
    });
  });

  // 6. Notice acknowledgements
  noticeAcks.forEach((ack) => {
    const meta = getWorkerMeta(ack?.worker_id);
    if (!meta || !ack.acknowledged_at) return;
    const ts = new Date(ack.acknowledged_at).getTime();
    if (!Number.isFinite(ts)) return;
    const notice = noticeMap.get(ack.notice_id);
    const noticeTitle = notice?.title?.trim() || 'Notice';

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
      title: `Read · ${noticeTitle}`,
      reason: notice?.message ? String(notice.message).slice(0, 80) : '',
    });
  });

  logs.sort((a, b) => b.timestamp - a.timestamp);
  return logs;
}
