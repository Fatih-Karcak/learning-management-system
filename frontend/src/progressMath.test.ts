import { describe, expect, it } from 'vitest';
import { weekdayIndex, weeklyPace } from './progressMath';

describe('weekly pace', () => {
  it('reads the weekday from the server date, Monday first', () => {
    expect(weekdayIndex('2026-12-14')).toBe(0); // Monday
    expect(weekdayIndex('2026-12-16')).toBe(2);
    expect(weekdayIndex('2026-12-20')).toBe(6); // Sunday
  });

  it('reports the share of the goal without overstating it', () => {
    expect(weeklyPace(45, 60, 2).percent).toBe(75);
    expect(weeklyPace(59.9, 60, 2).percent).toBe(99);
    expect(weeklyPace(59.9, 60, 2).state).not.toBe('reached');
    expect(weeklyPace(90, 60, 2)).toMatchObject({ percent: 150, remaining: 0, state: 'reached' });
  });

  it('says how much a day is still needed when behind', () => {
    // Thursday, 20 of 120 minutes: 100 left over Thursday–Sunday.
    expect(weeklyPace(20, 120, 3)).toMatchObject({
      state: 'behind',
      remaining: 100,
      daysLeft: 4,
      perDay: 25,
    });
  });

  it('counts a learner as on pace for the days already finished', () => {
    expect(weeklyPace(0, 70, 0).state).toBe('ahead'); // Monday morning: nothing expected yet
    expect(weeklyPace(20, 70, 2).state).toBe('ahead'); // 20 ≥ 70·2/7
    expect(weeklyPace(19, 70, 2).state).toBe('behind');
    expect(weeklyPace(10, 70, 6).state).toBe('lastDay');
  });

  it('survives a missing or zero goal', () => {
    expect(weeklyPace(5, 0, 1).state).toBe('reached');
  });
});
