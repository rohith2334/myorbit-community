import {
  eachDayOfInterval,
  endOfMonth,
  format,
  isAfter,
  isBefore,
  isSameDay,
  parseISO,
  startOfMonth,
} from 'date-fns';

export const APP_TIME_ZONE = 'Asia/Kolkata';

export function getCalendarToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const value = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return new Date(Number(value.year), Number(value.month) - 1, Number(value.day), 12);
}

export function getCalendarDateKey(now = new Date()) {
  return toDateKey(getCalendarToday(now));
}

export function toDateKey(date) {
  return format(date, 'yyyy-MM-dd');
}

export function getMonthDates(month) {
  return eachDayOfInterval({
    start: startOfMonth(month),
    end: endOfMonth(month),
  });
}

export function getDayLabel(date) {
  return format(date, 'EEE');
}

export function isDateInRange(dateKey, startDate, endDate) {
  const date = parseISO(dateKey);
  return (
    (!startDate || !isBefore(date, parseISO(startDate))) &&
    (!endDate || !isAfter(date, parseISO(endDate)))
  );
}

export function isSameDateKey(left, right) {
  return isSameDay(parseISO(left), parseISO(right));
}
