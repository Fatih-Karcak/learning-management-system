/**
 * Turns weekly minutes and a goal into a plain-language status. Pure, so the messages can be
 * tested for every day of the week.
 */
export type PaceState = 'reached' | 'ahead' | 'behind' | 'lastDay';
export interface Pace {
  percent: number;
  remaining: number;
  /** Days left in the week including today (Monday = 7, Sunday = 1). */
  daysLeft: number;
  perDay: number;
  state: PaceState;
}

/** Monday = 0 … Sunday = 6, from an ISO date (YYYY-MM-DD) so the server's calendar day is used. */
export function weekdayIndex(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

export function weeklyPace(minutes: number, goal: number, todayIndex: number): Pace {
  const safeGoal = Math.max(1, goal);
  const done = Math.max(0, minutes);
  // Rounded down so the card never claims a goal is met before it is.
  const percent = Math.floor((done / safeGoal) * 100);
  const remaining = Math.max(0, Math.ceil(safeGoal - done));
  const daysLeft = 7 - todayIndex;
  const perDay = Math.ceil(remaining / daysLeft);
  let state: PaceState;
  if (remaining === 0) state = 'reached';
  else if (daysLeft === 1) state = 'lastDay';
  // On pace when at least the share of the goal for the days already finished is done.
  else if (done >= (safeGoal * todayIndex) / 7) state = 'ahead';
  else state = 'behind';
  return { percent, remaining, daysLeft, perDay, state };
}
