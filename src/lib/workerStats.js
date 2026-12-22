import { todayKey } from './api.js';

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

