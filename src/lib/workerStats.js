import { todayKey } from './api.js';
import { getCompletionReview } from './reviews.js';
import { getWorkerShift, evaluateShiftAttendance } from './shifts.js';

const toLocalKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const DAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/**
 * Computes real attendance and work rating metrics from actual SOP assignments
 * and completion rows (zero gamification / XP / streaks).
 */
export function computeWorkerMetrics(sops = [], completions = [], profile = null) {
  const today = todayKey();
  const presentDates = new Set();
  const dateDetails = {};
  const leaveDates = new Set(Array.isArray(profile?.leave_dates) ? profile.leave_dates : []);

  completions.forEach((comp) => {
    const stepCs = comp.step_completions || {};
    const doneCount = Object.values(stepCs).filter((s) => Boolean(s?.done)).length;
    const isCompleted = Boolean(comp.completed_at);
    const hasActivity = isCompleted || doneCount > 0;
    if (!hasActivity) return;

    const dateKey =
      comp.day_key && /^\d{4}-\d{2}-\d{2}$/.test(comp.day_key)
        ? comp.day_key
        : comp.completed_at
        ? toLocalKey(new Date(comp.completed_at))
        : today;

    presentDates.add(dateKey);
    if (!dateDetails[dateKey]) {
      dateDetails[dateKey] = { completedCount: 0, stepsDone: 0 };
    }
    if (isCompleted) dateDetails[dateKey].completedCount += 1;
    dateDetails[dateKey].stepsDone += doneCount;
  });

  // Fallback leave count if stored as a numeric column on profile
  const numericLeave = Number(profile?.leave_days || 0);
  const leaveDays = Math.max(leaveDates.size, Number.isFinite(numericLeave) ? numericLeave : 0);
  const presentDays = presentDates.size;

  // Last 7 days attendance strip (oldest -> today)
  const weekAttendance = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - offset);
    const key = toLocalKey(d);
    const status = leaveDates.has(key)
      ? 'leave'
      : presentDates.has(key)
      ? 'present'
      : 'none';
    weekAttendance.push({
      key,
      label: DAY_LABELS[d.getDay()],
      dayNum: d.getDate(),
      status,
      isToday: offset === 0,
    });
  }

  // Real work rating derived from actual step completion across assigned SOPs
  let totalSteps = 0;
  let doneSteps = 0;
  let completedTodayCount = 0;

  sops.forEach((sop) => {
    const steps = sop.steps || [];
    totalSteps += steps.length;

    const comp =
      sop.type === 'onetime'
        ? completions.find((c) => c.sop_id === sop.id && c.completed_at) ||
          completions.find((c) => c.sop_id === sop.id && c.day_key === 'once')
        : completions.find((c) => c.sop_id === sop.id && c.day_key === today);

    if (comp?.completed_at) {
      doneSteps += steps.length;
      if (
        sop.type === 'recurring' ||
        toLocalKey(new Date(comp.completed_at)) === today
      ) {
        completedTodayCount += 1;
      }
    } else if (comp?.step_completions) {
      doneSteps += steps.filter((s) => comp.step_completions[s.id]?.done).length;
    }
  });

  const completionPct = totalSteps ? Math.round((doneSteps / totalSteps) * 100) : 0;

  let ratingLabel = 'No tasks';
  let ratingTone = 'neutral';
  if (totalSteps > 0) {
    if (completionPct >= 80) {
      ratingLabel = 'Good';
      ratingTone = 'good';
    } else if (completionPct >= 45) {
      ratingLabel = 'Okay';
      ratingTone = 'warn';
    } else {
      ratingLabel = 'Needs work';
      ratingTone = 'bad';
    }
  }

  return {
    presentDays,
    leaveDays,
    presentDates: Array.from(presentDates),
    leaveDates: Array.from(leaveDates),
    dateDetails,
    weekAttendance,
    completedTodayCount,
    totalTasks: sops.length,
    completionPct,
    ratingLabel,
    ratingTone,
  };
}

export function getTimeGreeting(date = new Date()) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  if (hour >= 17 && hour < 21) return 'Good evening';
  return 'Good night';
}

function getRatingTone(score) {
  if (score === null || score === undefined || Number.isNaN(score)) return 'neutral';
  if (score >= 80) return 'good';
  if (score >= 45) return 'warn';
  return 'bad';
}

/**
 * Computes a real, transparent daily work rating trend (0–100) from actual
 * task completions, QR attendance punctuality, and manager review outcomes.
 * Zero mock or random values: days without activity are returned with score: null.
 */
export function computeStaffRatingTrend({
  sops = [],
  completions = [],
  attendanceLogs = [],
  profile = null,
  days = 7,
} = {}) {
  const windowDays = days === 30 ? 30 : 7;
  const shift = getWorkerShift(profile);
  const leaveDates = new Set(Array.isArray(profile?.leave_dates) ? profile.leave_dates : []);
  const sopMap = new Map(sops.map((s) => [s.id, s]));
  const recurringSops = sops.filter((s) => s.type !== 'onetime');

  const logByDay = new Map();
  attendanceLogs.forEach((l) => {
    if (l?.day_key && !logByDay.has(l.day_key)) {
      logByDay.set(l.day_key, l);
    }
  });

  const compsByDay = new Map();
  completions.forEach((c) => {
    const dayKey =
      c?.day_key && /^\d{4}-\d{2}-\d{2}$/.test(c.day_key)
        ? c.day_key
        : c?.completed_at
        ? toLocalKey(new Date(c.completed_at))
        : null;
    if (!dayKey) return;
    if (!compsByDay.has(dayKey)) compsByDay.set(dayKey, []);
    compsByDay.get(dayKey).push(c);
  });

  const points = [];
  let sumTaskPct = 0;
  let taskDaysCount = 0;
  let sumPunctPct = 0;
  let punctDaysCount = 0;
  let totalApproved = 0;
  let totalRejected = 0;

  for (let offset = windowDays - 1; offset >= 0; offset -= 1) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - offset);
    const key = toLocalKey(d);
    const isToday = offset === 0;
    const isLeave = leaveDates.has(key);
    const log = logByDay.get(key) || null;
    const dayComps = compsByDay.get(key) || [];

    if (isLeave) {
      points.push({
        key,
        dayNum: d.getDate(),
        dayLabel: DAY_LABELS[d.getDay()],
        isToday,
        status: 'leave',
        score: null,
        tone: 'neutral',
        tasksPct: null,
        completedTasks: 0,
        expectedTasks: 0,
        punctualityPct: null,
        isLate: false,
        lateMinutes: 0,
        hasLog: Boolean(log),
        qualityPct: null,
        approvedCount: 0,
        rejectedCount: 0,
      });
      continue;
    }

    // Build task completion stats for this day
    const daySopMap = new Map();
    dayComps.forEach((c) => {
      if (c?.sop_id) daySopMap.set(c.sop_id, c);
    });

    const relevantSopIds = new Set(recurringSops.map((s) => s.id));
    dayComps.forEach((c) => {
      if (c?.sop_id) relevantSopIds.add(c.sop_id);
    });

    let totalSteps = 0;
    let doneSteps = 0;
    let completedTasks = 0;
    let expectedTasks = 0;
    let approvedCount = 0;
    let rejectedCount = 0;
    let hasTaskActivity = false;

    relevantSopIds.forEach((sopId) => {
      const sop = sopMap.get(sopId);
      const comp = daySopMap.get(sopId);
      const steps = Array.isArray(sop?.steps) ? sop.steps : [];

      if (comp) {
        const rev = getCompletionReview(comp);
        if (rev.status === 'approved') approvedCount += 1;
        else if (rev.status === 'rejected') rejectedCount += 1;
      }

      if (steps.length > 0) {
        expectedTasks += 1;
        totalSteps += steps.length;
        if (comp?.completed_at) {
          doneSteps += steps.length;
          completedTasks += 1;
          hasTaskActivity = true;
        } else if (comp?.step_completions) {
          const cnt = steps.filter((s) => comp.step_completions[s.id]?.done).length;
          doneSteps += cnt;
          if (cnt > 0) hasTaskActivity = true;
        }
      } else if (comp) {
        const entries = Object.entries(comp.step_completions || {}).filter(([k]) => k !== '_review');
        const cnt = entries.filter(([, v]) => Boolean(v?.done)).length;
        expectedTasks += 1;
        if (comp.completed_at) {
          completedTasks += 1;
          totalSteps += Math.max(1, entries.length);
          doneSteps += Math.max(1, entries.length);
          hasTaskActivity = true;
        } else if (cnt > 0) {
          totalSteps += Math.max(cnt, entries.length);
          doneSteps += cnt;
          hasTaskActivity = true;
        }
      }
    });

    // Only treat past days with zero completions & no log as no-data (avoid punishing non-working/untracked days)
    const hasLog = Boolean(log);
    const hasData = hasTaskActivity || hasLog || approvedCount > 0 || rejectedCount > 0;

    if (!hasData) {
      points.push({
        key,
        dayNum: d.getDate(),
        dayLabel: DAY_LABELS[d.getDay()],
        isToday,
        status: 'none',
        score: null,
        tone: 'neutral',
        tasksPct: null,
        completedTasks: 0,
        expectedTasks,
        punctualityPct: null,
        isLate: false,
        lateMinutes: 0,
        hasLog: false,
        qualityPct: null,
        approvedCount: 0,
        rejectedCount: 0,
      });
      continue;
    }

    const tasksPct =
      totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : hasTaskActivity ? 100 : null;

    let punctualityPct = null;
    let isLate = false;
    let lateMinutes = 0;
    if (log) {
      const timing = evaluateShiftAttendance({ log, shift, dayKey: key });
      isLate = Boolean(timing.isLateCheckIn);
      lateMinutes = Number(timing.lateCheckInMinutes || 0);
      punctualityPct = isLate ? Math.max(40, Math.round(100 - lateMinutes * 2)) : 100;
    }

    const reviewedCount = approvedCount + rejectedCount;
    const qualityPct = reviewedCount > 0 ? Math.round((approvedCount / reviewedCount) * 100) : null;

    // Weighted composite normalized across whichever real signals exist for this day
    let weightedSum = 0;
    let weightTotal = 0;
    if (tasksPct !== null) {
      weightedSum += tasksPct * 0.5;
      weightTotal += 0.5;
      sumTaskPct += tasksPct;
      taskDaysCount += 1;
    }
    if (punctualityPct !== null) {
      weightedSum += punctualityPct * 0.3;
      weightTotal += 0.3;
      sumPunctPct += punctualityPct;
      punctDaysCount += 1;
    }
    if (qualityPct !== null) {
      weightedSum += qualityPct * 0.2;
      weightTotal += 0.2;
    }
    totalApproved += approvedCount;
    totalRejected += rejectedCount;

    const score = weightTotal > 0 ? Math.round(weightedSum / weightTotal) : null;
    points.push({
      key,
      dayNum: d.getDate(),
      dayLabel: DAY_LABELS[d.getDay()],
      isToday,
      status: score !== null ? 'rated' : 'none',
      score,
      tone: getRatingTone(score),
      tasksPct,
      completedTasks,
      expectedTasks,
      punctualityPct,
      isLate,
      lateMinutes,
      hasLog,
      qualityPct,
      approvedCount,
      rejectedCount,
    });
  }

  const scoredPoints = points.filter((p) => p.score !== null);
  const avgScore =
    scoredPoints.length > 0
      ? Math.round(scoredPoints.reduce((acc, p) => acc + p.score, 0) / scoredPoints.length)
      : null;

  const starRating =
    avgScore !== null ? Number(Math.max(1, Math.min(5, (avgScore / 100) * 5)).toFixed(1)) : null;

  let trendDelta = null;
  if (scoredPoints.length >= 2) {
    const mid = Math.floor(scoredPoints.length / 2);
    const firstHalf = scoredPoints.slice(0, mid);
    const secondHalf = scoredPoints.slice(mid);
    const avgFirst = firstHalf.reduce((a, p) => a + p.score, 0) / firstHalf.length;
    const avgSecond = secondHalf.reduce((a, p) => a + p.score, 0) / secondHalf.length;
    trendDelta = Math.round(avgSecond - avgFirst);
  }

  const tasksAvg = taskDaysCount > 0 ? Math.round(sumTaskPct / taskDaysCount) : null;
  const punctualityAvg = punctDaysCount > 0 ? Math.round(sumPunctPct / punctDaysCount) : null;
  const totalReviewed = totalApproved + totalRejected;
  const qualityAvg = totalReviewed > 0 ? Math.round((totalApproved / totalReviewed) * 100) : null;

  return {
    points,
    avgScore,
    starRating,
    tone: getRatingTone(avgScore),
    ratedDaysCount: scoredPoints.length,
    trendDelta,
    tasksAvg,
    punctualityAvg,
    qualityAvg,
    totalApproved,
    totalRejected,
  };
}


