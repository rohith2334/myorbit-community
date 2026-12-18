import { afterEach, describe, expect, it, vi } from 'vitest';
import { getMonthDates, toDateKey } from '../shared/dateUtils';
import {
  getCurrentStreak,
  getDailyCompletion,
  getHabitMonthProgress,
  getHabitAnalytics,
  getLongestStreak,
  isHabitScheduled,
  getHabitMonthlyHistory,
} from './habitUtils';

afterEach(() => {
  vi.useRealTimers();
});

describe('habit date calculations', () => {
  it('generates every day in leap and short months', () => {
    expect(getMonthDates(new Date(2024, 1, 1))).toHaveLength(29);
    expect(getMonthDates(new Date(2025, 1, 1))).toHaveLength(28);
    expect(getMonthDates(new Date(2025, 3, 1))).toHaveLength(30);
  });

  it('honors weekday schedules and excludes future or pre-start days from goals', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 10, 12));
    const habit = {
      id: 'walk',
      status: 'active',
      startDate: '2026-01-05',
      scheduleType: 'weekdays',
      weekdays: ['mon', 'wed', 'fri'],
      monthlyGoal: 2,
    };
    const completions = [
      { habitId: 'walk', date: '2026-01-05' },
      { habitId: 'walk', date: '2026-01-07' },
    ];

    expect(isHabitScheduled(habit, new Date(2026, 0, 6))).toBe(false);
    expect(getHabitMonthProgress(habit, completions, new Date(2026, 0, 1))).toMatchObject({
      completed: 2,
      eligibleDays: 3,
      goalReached: true,
    });
  });

  it('keeps a streak through unscheduled days and grace-periods today', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 8, 12));
    const habit = {
      id: 'walk',
      status: 'active',
      startDate: '2026-01-01',
      scheduleType: 'weekdays',
      weekdays: ['mon', 'tue', 'wed', 'fri'],
    };
    const completions = ['2026-01-05', '2026-01-06', '2026-01-07'].map((date) => ({
      habitId: 'walk',
      date,
    }));

    expect(getCurrentStreak(habit, completions)).toBe(3);
    expect(getLongestStreak(habit, completions)).toBe(3);
    expect(getDailyCompletion([habit], completions, new Date(2026, 0, 8))).toMatchObject({
      completed: 0,
      total: 0,
      percentage: 0,
    });
  });

  it('uses stable local calendar date keys', () => {
    expect(toDateKey(new Date(2026, 0, 3))).toBe('2026-01-03');
  });

  it('counts explicit misses separately from completed check-ins', () => {
    const habits = [
      { id: 'walk', status: 'active', startDate: '2026-01-01', scheduleType: 'daily' },
      { id: 'read', status: 'active', startDate: '2026-01-01', scheduleType: 'daily' },
    ];
    expect(getDailyCompletion(habits, [
      { habitId: 'walk', date: '2026-01-03', status: 'missed' },
      { habitId: 'read', date: '2026-01-03', status: 'completed' },
    ], new Date(2026, 0, 3))).toMatchObject({
      completed: 1,
      missed: 1,
      total: 2,
      percentage: 50,
    });
  });

  it('uses effective-dated schedules for historical performance', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 15, 12));
    const habit = {
      id: 'reading',
      status: 'active',
      startDate: '2026-10-01',
      scheduleType: 'weekdays',
      weekdays: ['mon'],
      scheduleHistory: [
        { effectiveFrom: '2026-10-01', scheduleType: 'daily', weekdays: [] },
        { effectiveFrom: '2026-10-08', scheduleType: 'weekdays', weekdays: ['mon'] },
      ],
      monthlyGoal: 10,
    };
    const progress = getHabitMonthlyHistory(
      habit,
      [{ habitId: 'reading', date: '2026-10-02' }, { habitId: 'reading', date: '2026-10-12' }],
      new Date(2026, 9, 1),
      new Date(2026, 9, 15),
    );

    expect(isHabitScheduled(habit, new Date(2026, 9, 7))).toBe(true);
    expect(isHabitScheduled(habit, new Date(2026, 9, 8))).toBe(false);
    expect(progress.months[0]).toMatchObject({ eligibleDays: 8, completed: 2, percentage: 25 });
  });

  it('weights monthly completion by scheduled occurrences rather than averaging daily percentages', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 6, 12));
    const habits = [
      { id: 'daily', status: 'active', startDate: '2026-01-05', scheduleType: 'daily', monthlyGoal: 1 },
      { id: 'monday', status: 'active', startDate: '2026-01-05', scheduleType: 'weekdays', weekdays: ['mon'], monthlyGoal: 1 },
    ];
    const analytics = getHabitAnalytics(
      habits,
      [{ habitId: 'daily', date: '2026-01-05' }],
      new Date(2026, 0, 1),
    );
    expect(analytics.average).toBe(33);
  });
});
