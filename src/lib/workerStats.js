import { todayKey } from './api.js';

export const XP_PER_STEP = 10;
export const XP_PER_SOP = 25;

const toLocalKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const DAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function computeWorkerStats(sops = [], completions = []) {
  const today = todayKey();
  const completedDates = new Set();
  let totalXp = 0;
  let todayXp = 0;
  let completedAllTimeCount = 0;
  let photosTakenCount = 0;

  completions.forEach((comp) => {
    const stepCs = comp.step_completions || {};
    const stepEntries = Object.values(stepCs);
    const doneSteps = stepEntries.filter((s) => s?.done).length;
    const photos = stepEntries.filter((s) => Boolean(s?.photo_url)).length;
    photosTakenCount += photos;

    const stepXp = doneSteps * XP_PER_STEP;
    const bonusXp = comp.completed_at ? XP_PER_SOP : 0;
    totalXp += stepXp + bonusXp;

    if (comp.day_key === today) {
      todayXp += stepXp + bonusXp;
    } else if (comp.completed_at && toLocalKey(new Date(comp.completed_at)) === today) {
      todayXp += bonusXp;
    }

    if (comp.completed_at) {
      completedAllTimeCount += 1;
      const doneDate = comp.day_key && /^\d{4}-\d{2}-\d{2}$/.test(comp.day_key)
        ? comp.day_key
        : toLocalKey(new Date(comp.completed_at));
      completedDates.add(doneDate);
    }
  });

  // Compute consecutive day streak ending today (or yesterday if not completed yet today)
  let streak = 0;
  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  if (!completedDates.has(toLocalKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (completedDates.has(toLocalKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  // Last 7 days strip (oldest -> today)
  const last7Days = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - offset);
    const key = toLocalKey(d);
    last7Days.push({
      key,
      label: DAY_LABELS[d.getDay()],
      dayNum: d.getDate(),
      done: completedDates.has(key),
      isToday: offset === 0,
    });
  }

  const completedTodayCount = sops.filter((sop) => {
    if (sop.type === 'recurring') {
      return completions.some((c) => c.sop_id === sop.id && c.day_key === today && c.completed_at);
    }
    return completions.some(
      (c) =>
        c.sop_id === sop.id &&
        c.completed_at &&
        toLocalKey(new Date(c.completed_at)) === today
    );
  }).length;

  const activeTodayCount = sops.filter((sop) => {
    if (sop.type === 'onetime') {
      return !completions.some((c) => c.sop_id === sop.id && c.completed_at);
    }
    return !completions.some((c) => c.sop_id === sop.id && c.day_key === today && c.completed_at);
  }).length;

  return {
    totalXp,
    todayXp,
    streak,
    completedTodayCount,
    totalTasksToday: completedTodayCount + activeTodayCount,
    activeTodayCount,
    completedAllTimeCount,
    photosTakenCount,
    last7Days,
  };
}
