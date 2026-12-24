import type { Gauge, GaugeId, UserId } from './types';
import { isPaused } from './pause';
import { compareRated, rateGauge } from './sort';
import { isRed } from './tone';

export interface TimeOfDay {
  /** 0 to 23, local time. */
  hour: number;
  /** 0 to 59. */
  minute: number;
}

export interface ReminderPlanInput {
  gauges: readonly Gauge[];
  userId: UserId;
  now: number;
  timeOfDay: TimeOfDay;
  /** The number of reminder times to check. The default is 14. */
  days?: number;
  /**
   * The most reminders to add after those `days`, so that a long chore gets
   * one too. Each is the first reminder time at which a gauge is red, for a
   * gauge that is not red in the `days` before. The default is 0.
   */
  later?: number;
}

/**
 * The reminder times that `later` searches. The longest gauge (3650 days) is
 * empty after 4380 days, so it turns red before that.
 */
const LATER_HORIZON_TIMES = 4400;

export interface PlannedReminder {
  /** The reminder time, in milliseconds since the Unix epoch. */
  at: number;
  /** The red gauges at that time, the worst first. */
  gaugeIds: GaugeId[];
  /** The names of the same gauges, in the same order. */
  gaugeNames: string[];
}

/**
 * Returns the next `days` times at `timeOfDay` in the local time zone that
 * are after `now`. The first time is today if it is still to come, else
 * tomorrow. Each time comes from local date parts, so a change to or from
 * daylight saving time does not move the hour. If the local time does not
 * exist on a day (the spring change), the `Date` object moves it forward.
 */
export function reminderTimes(now: number, timeOfDay: TimeOfDay, days: number): number[] {
  const start = new Date(now);
  const times: number[] = [];
  for (let offset = 0; times.length < days; offset += 1) {
    const at = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + offset,
      timeOfDay.hour,
      timeOfDay.minute,
      0,
      0,
    ).getTime();
    if (at > now) times.push(at);
  }
  return times;
}

/**
 * The index of the first time in `times`, from `from` on, at which the gauge
 * is red, or `null`. A level only goes down with time, so a binary search
 * is enough.
 */
function firstRedIndex(gauge: Gauge, times: readonly number[], from: number): number | null {
  let low = from;
  let high = times.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (isRed(rateGauge(gauge, times[middle]).level)) high = middle;
    else low = middle + 1;
  }
  return low < times.length ? low : null;
}

/**
 * Plans the reminders for one user. For each reminder time, the plan lists
 * the active gauges that are red at that time, in the order of the home
 * list (the worst first). It assumes that nobody does
 * an execution before then. Gauges that the user muted, gauges that the
 * user is not a member of, and paused gauges do not count. The result holds only the times
 * with one or more gauges.
 */
export function planReminders({
  gauges,
  userId,
  now,
  timeOfDay,
  days = 14,
  later = 0,
}: ReminderPlanInput): PlannedReminder[] {
  const candidates = gauges.filter(
    (gauge) =>
      gauge.archivedAt === null &&
      !isPaused(gauge) &&
      gauge.members.includes(userId) &&
      !gauge.mutedBy.includes(userId),
  );
  const window = Math.max(0, Math.floor(days));
  const extra = Math.max(0, Math.floor(later));
  const times = reminderTimes(now, timeOfDay, extra > 0 ? Math.max(window, LATER_HORIZON_TIMES) : window);
  const wanted = times.slice(0, window);
  if (extra > 0) {
    // A gauge that is red at the last time of the window has its reminders there.
    const firstDays = candidates
      .filter((gauge) => window === 0 || !isRed(rateGauge(gauge, times[window - 1]).level))
      .map((gauge) => firstRedIndex(gauge, times, window))
      .filter((index): index is number => index !== null);
    const sorted = [...new Set(firstDays)].sort((a, b) => a - b).slice(0, extra);
    wanted.push(...sorted.map((index) => times[index]));
  }
  const plan: PlannedReminder[] = [];
  for (const at of wanted) {
    const red = candidates
      .map((gauge) => rateGauge(gauge, at))
      .filter((entry) => isRed(entry.level))
      .sort(compareRated);
    if (red.length === 0) continue;
    plan.push({
      at,
      gaugeIds: red.map((entry) => entry.gauge.id),
      gaugeNames: red.map((entry) => entry.gauge.name),
    });
  }
  return plan;
}
