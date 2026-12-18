import {
  addDays,
  differenceInCalendarDays,
  endOfMonth,
  endOfYear,
  format,
  isAfter,
  isBefore,
  startOfMonth,
  startOfWeek,
  startOfYear,
} from 'date-fns';
import { getCalendarToday, getMonthDates, toDateKey } from '../shared/dateUtils';

function getLocalDate(dateKey) {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export const HABIT_CATEGORIES = [
  'Health',
  'Fitness',
  'Learning',
  'Productivity',
  'Personal Growth',
  'Finance',
  'Other',
];

export const HABIT_COLORS = [
  { name: 'Peach', value: '#FDBA9A' },
  { name: 'Pink', value: '#F4A6C1' },
  { name: 'Lavender', value: '#C9A7EB' },
  { name: 'Blue', value: '#A8D5F2' },
  { name: 'Mint', value: '#A8E6CF' },
  { name: 'Yellow', value: '#FFE29A' },
];

const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function getScheduleForDate(habit, date) {
  const dateKey = toDateKey(date);
  const history = [...(habit.scheduleHistory || [])]
    .filter((entry) => entry.effectiveFrom <= dateKey)
    .sort((left, right) => left.effectiveFrom.localeCompare(right.effectiveFrom));
  if (history.length) return history[history.length - 1];
  return habit;
}

export function isHabitScheduled(habit, date) {
  if (date < getLocalDate(habit.startDate || '0001-01-01')) return false;
  const archivedDate = habit.archivedAt?.toDate
    ? habit.archivedAt.toDate()
    : habit.archivedAt instanceof Date
      ? habit.archivedAt
      : null;
  if (archivedDate && date > archivedDate) return false;
  if (habit.status === 'archived' && !archivedDate && !habit.scheduleHistory?.length) return false;
  const schedule = getScheduleForDate(habit, date);
  if (schedule.scheduleType === 'daily') return true;
  return (schedule.weekdays || []).includes(WEEKDAY_KEYS[date.getDay()]);
}

export function getHabitMonthProgress(habit, completions, month) {
  const today = getCalendarToday();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const dates = getMonthDates(month).filter((date) => {
    if (!isHabitScheduled(habit, date)) return false;
    if (date > today) return false;
    if (date < getLocalDate(habit.startDate)) return false;
    return true;
  });
  const completedDates = new Set(
    completions
      .filter((completion) => completion.habitId === habit.id && completion.status !== 'missed')
      .map((completion) => completion.date),
  );
  const missedDates = new Set(
    completions
      .filter((completion) => completion.habitId === habit.id && completion.status === 'missed')
      .map((completion) => completion.date),
  );
  const completed = dates.filter((date) => completedDates.has(toDateKey(date))).length;
  const explicitlyMissed = dates.filter((date) => missedDates.has(toDateKey(date))).length;
  const missed = dates.filter((date) => {
    const key = toDateKey(date);
    return date < todayStart &&
      !completedDates.has(key) &&
      !missedDates.has(key);
  }).length + explicitlyMissed;
  const goal = Math.max(0, Number(habit.monthlyGoal) || 0);
  return {
    completed,
    missed,
    eligibleDays: dates.length,
    goal,
    percentage: dates.length ? Math.round((completed / dates.length) * 100) : 0,
    goalPercentage: goal ? Math.min(100, Math.round((completed / goal) * 100)) : 0,
    goalReached: goal > 0 && completed >= goal,
  };
}

export function getDailyCompletion(habits, completions, date) {
  const scheduled = habits.filter((habit) => isHabitScheduled(habit, date));
  const key = toDateKey(date);
  const statusesByHabit = new Map();
  for (const completion of completions) {
    if (completion.date !== key) continue;
    const statuses = statusesByHabit.get(completion.habitId) || new Set();
    statuses.add(completion.status === 'missed' ? 'missed' : 'completed');
    statusesByHabit.set(completion.habitId, statuses);
  }
  const completed = scheduled.filter((habit) =>
    statusesByHabit.get(habit.id)?.has('completed'),
  ).length;
  const missed = scheduled.filter((habit) =>
    statusesByHabit.get(habit.id)?.has('missed'),
  ).length;
  return {
    completed,
    missed,
    total: scheduled.length,
    percentage: scheduled.length ? Math.round((completed / scheduled.length) * 100) : 0,
  };
}

export function getCurrentStreak(habit, completions, today = getCalendarToday()) {
  const completedDates = new Set(
    completions
      .filter((completion) => completion.habitId === habit.id && completion.status !== 'missed')
      .map((completion) => completion.date),
  );
  const explicitlyMissedDates = new Set(
    completions
      .filter((completion) => completion.habitId === habit.id && completion.status === 'missed')
      .map((completion) => completion.date),
  );
  let date = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let streak = 0;
  let offset = 0;

  while (offset <= 3660 && !isBefore(date, getLocalDate(habit.startDate))) {
    if (isHabitScheduled(habit, date)) {
      const completedToday = completedDates.has(toDateKey(date));
      if (!completedToday) {
        if (offset === 0 && !explicitlyMissedDates.has(toDateKey(date))) {
          date = addDays(date, -1);
          offset += 1;
          continue;
        }
        break;
      }
      streak += 1;
    }
    date = addDays(date, -1);
    offset += 1;
  }
  return streak;
}

export function getLongestStreak(habit, completions) {
  const completedDates = new Set(
    completions
      .filter((completion) => completion.habitId === habit.id && completion.status !== 'missed')
      .map((completion) => completion.date),
  );
  const orderedDates = [...completedDates].sort();
  let longest = 0;
  let current = 0;
  let previousDate = null;

  for (const dateKey of orderedDates) {
    const date = new Date(`${dateKey}T00:00:00`);
    if (date < getLocalDate(habit.startDate)) continue;
    if (!previousDate) {
      current = 1;
    } else {
      let cursor = addDays(previousDate, 1);
      let missedScheduledDay = false;
      while (isBefore(cursor, date)) {
        if (isHabitScheduled(habit, cursor)) {
          missedScheduledDay = true;
          break;
        }
        cursor = addDays(cursor, 1);
      }
      current =
        !missedScheduledDay && differenceInCalendarDays(date, previousDate) > 0
          ? current + 1
          : 1;
    }
    longest = Math.max(longest, current);
    previousDate = date;
  }
  return longest;
}

export function getHabitAnalytics(habits, completions, month) {
  const activeHabits = habits.filter((habit) => habit.status === 'active');
  const today = getCalendarToday();
  const monthDates = getMonthDates(month).filter((date) => date <= today);
  const daily = monthDates.map((date) => ({
    date: format(date, 'MMM d'),
    week: toDateKey(startOfWeek(date, { weekStartsOn: 1 })),
    ...getDailyCompletion(activeHabits, completions, date),
  }));
  const scheduledOccurrences = daily.reduce((total, item) => total + item.total, 0);
  const completedOccurrences = daily.reduce((total, item) => total + item.completed, 0);
  const performance = activeHabits.map((habit) => {
    const progress = getHabitMonthProgress(habit, completions, month);
    const earliestCompletion = completions
      .filter((completion) => completion.habitId === habit.id)
      .map((completion) => getLocalDate(completion.date))
      .sort((left, right) => left - right)[0];
    const historical = earliestCompletion
      ? getHabitMonthlyHistory(habit, completions, earliestCompletion, today)
      : { bestMonth: null, worstMonth: null };
    const totalCompletions = completions.filter(
      (completion) => completion.habitId === habit.id && completion.status !== 'missed',
    ).length;
    return {
      ...habit,
      ...progress,
      currentStreak: getCurrentStreak(habit, completions),
      longestStreak: getLongestStreak(habit, completions),
      totalCompletions,
      bestMonth: historical.bestMonth,
      worstMonth: historical.worstMonth,
    };
  });
  const isSelectedCurrentMonth =
    month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth();
  const reportEnd = isSelectedCurrentMonth
    ? today
    : month.getFullYear() === today.getFullYear()
      ? endOfMonth(month)
      : endOfYear(month);
  const weekRate = getHabitPeriodRate(
    activeHabits,
    completions,
    startOfWeek(reportEnd, { weekStartsOn: 1 }),
    reportEnd,
  );
  const yearRate = getHabitPeriodRate(activeHabits, completions, startOfYear(month), reportEnd);
  return {
    daily,
    performance: [...performance].sort((a, b) => b.percentage - a.percentage),
    average: scheduledOccurrences
      ? Math.round((completedOccurrences / scheduledOccurrences) * 100)
      : 0,
    goalsReached: performance.filter((habit) => habit.goalReached).length,
    totalCompletions: completions.filter((completion) => completion.status !== 'missed').length,
    currentWeek: weekRate,
    currentYear: yearRate,
  };
}

export function getHabitPeriodRate(habits, completions, startDate, endDate) {
  let scheduled = 0;
  let completed = 0;
  const completedByHabit = new Map();
  for (const completion of completions) {
    if (completion.status === 'missed') continue;
    const dates = completedByHabit.get(completion.habitId) || new Set();
    dates.add(completion.date);
    completedByHabit.set(completion.habitId, dates);
  }
  for (const habit of habits) {
    for (let date = new Date(startDate); date <= endDate; date = addDays(date, 1)) {
      if (!isHabitScheduled(habit, date)) continue;
      scheduled += 1;
      if (completedByHabit.get(habit.id)?.has(toDateKey(date))) completed += 1;
    }
  }
  return {
    completed,
    scheduled,
    percentage: scheduled ? Math.round((completed / scheduled) * 100) : 0,
  };
}

export function getHabitMonthlyHistory(habit, completions, fromDate, toDate) {
  const months = [];
  const cursor = startOfMonth(fromDate);
  const end = startOfMonth(toDate);
  while (cursor <= end) {
    const progress = getHabitMonthProgress(habit, completions, cursor);
    months.push({
      month: format(cursor, 'yyyy-MM'),
      label: format(cursor, 'MMM yyyy'),
      ...progress,
    });
    cursor.setMonth(cursor.getMonth() + 1);
  }
  const eligible = months.filter((item) => item.eligibleDays > 0);
  const sortedBest = [...eligible].sort((left, right) => right.percentage - left.percentage);
  const sortedWorst = [...eligible].sort((left, right) => left.percentage - right.percentage);
  return {
    months,
    bestMonth: sortedBest[0] || null,
    worstMonth: sortedWorst[0] || null,
  };
}

export function monthKey(date) {
  return format(date, 'yyyy-MM');
}

export function monthRange(date) {
  return {
    start: toDateKey(startOfMonth(date)),
    end: toDateKey(endOfMonth(date)),
  };
}

export function isFutureDate(date) {
  return isAfter(date, getCalendarToday());
}
