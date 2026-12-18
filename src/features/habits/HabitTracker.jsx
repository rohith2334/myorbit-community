import { useCallback, useEffect, useRef } from 'react';
import { addMonths, format, getISOWeek, isAfter, isSameMonth } from 'date-fns';
import { CalendarDays, ChevronLeft, ChevronRight, Target } from 'lucide-react';
import { Badge, Card, EmptyState, IconButton, ProgressBar } from '../../components/ui';
import { getHabitMonthProgress, isHabitScheduled } from './habitUtils';
import { getCalendarDateKey, getMonthDates, toDateKey } from '../shared/dateUtils';

function getMonthFromInput(value) {
  const [year, month] = value.split('-').map(Number);
  return new Date(year, month - 1, 1);
}

export function MonthControl({ month, onChange }) {
  return (
    <div className="month-control">
      <IconButton label="Previous month" onClick={() => onChange(addMonths(month, -1))}>
        <ChevronLeft size={17} />
      </IconButton>
      <label className="month-control__input">
        <CalendarDays size={15} />
        <input
          aria-label="Select tracker month"
          onChange={(event) => onChange(getMonthFromInput(event.target.value))}
          type="month"
          value={format(month, 'yyyy-MM')}
        />
      </label>
      <IconButton label="Next month" onClick={() => onChange(addMonths(month, 1))}>
        <ChevronRight size={17} />
      </IconButton>
    </div>
  );
}

export function HabitTracker({
  activeHabits,
  completions,
  month,
  onMonthChange,
  onSetStatus,
  savingCompletion,
}) {
  const todayKey = getCalendarDateKey();
  const today = new Date(`${todayKey}T00:00:00`);
  const trackerRef = useRef(null);
  const monthDates = getMonthDates(month);
  const weeks = [];
  let currentWeek = [];
  let currentWeekNumber = null;
  for (const date of monthDates) {
    const weekNumber = getISOWeek(date);
    if (weekNumber !== currentWeekNumber && currentWeek.length) {
      weeks.push(currentWeek);
      currentWeek = [];
    }
    currentWeekNumber = weekNumber;
    currentWeek.push(date);
  }
  if (currentWeek.length) weeks.push(currentWeek);

  const scrollToDate = useCallback((date) => {
    const tracker = trackerRef.current;
    const dateCell = tracker?.querySelector(`[data-tracker-date="${toDateKey(date)}"]`);
    if (!tracker || !dateCell) return;

    const trackerBounds = tracker.getBoundingClientRect();
    const dateBounds = dateCell.getBoundingClientRect();
    const scrollLeft = tracker.scrollLeft + dateBounds.left - trackerBounds.left -
      (tracker.clientWidth - dateBounds.width) / 2;
    if (typeof tracker.scrollTo === 'function') {
      tracker.scrollTo({ left: scrollLeft, behavior: 'smooth' });
    } else {
      tracker.scrollLeft = scrollLeft;
    }
  }, []);

  useEffect(() => {
    const todayDate = new Date(`${todayKey}T00:00:00`);
    if (isSameMonth(month, todayDate)) scrollToDate(todayDate);
  }, [month, todayKey, scrollToDate]);

  return (
    <div className="feature-stack">
      <div className="section-toolbar">
        <div><h2>{format(month, 'MMMM yyyy')} daily habits</h2><p>Check the box on a date to mark that habit completed.</p></div>
        <MonthControl month={month} onChange={onMonthChange} />
      </div>
      {!activeHabits.length ? (
        <Card className="feature-empty-card">
          <EmptyState description="Add an active habit to get started with the tracker." icon={Target} title="Nothing to track yet" />
        </Card>
      ) : (
        <Card className="tracker-card">
          <div className="tracker-scroll" ref={trackerRef}>
            <table className="tracker-table">
              <thead>
                <tr>
                  <th className="tracker-sticky tracker-habit-column" rowSpan="3">Habit</th>
                  <th className="tracker-goal-column" rowSpan="3">Goal</th>
                  {weeks.map((week, index) => (
                    <th className="tracker-week-heading" colSpan={week.length} key={index}>Week {index + 1}</th>
                  ))}
                </tr>
                <tr>
                  {weeks.flatMap((week, index) =>
                    week.map((date, dateIndex) => (
                      <th className="tracker-day-label" key={`${index}-${dateIndex}`}>{format(date, 'EEE')}</th>
                    )),
                  )}
                </tr>
                <tr>
                  {weeks.flatMap((week, index) =>
                    week.map((date, dateIndex) => (
                      <th className="tracker-date" data-tracker-date={toDateKey(date)} key={`${index}-${dateIndex}`}>{format(date, 'd')}</th>
                    )),
                  )}
                </tr>
              </thead>
              <tbody>
                {activeHabits.map((habit) => {
                  const progress = getHabitMonthProgress(habit, completions, month);
                  return (
                    <tr key={habit.id}>
                      <th className="tracker-sticky tracker-habit-cell">
                        <span className="habit-color-dot" style={{ backgroundColor: habit.color }} />
                        <span>{habit.name}</span>
                      </th>
                      <td className="tracker-goal-cell">
                        <strong>{progress.completed}/{habit.monthlyGoal}</strong>
                        <ProgressBar label={`${habit.name} goal progress`} value={progress.goalPercentage} />
                      </td>
                      {monthDates.map((date) => {
                        const dateKey = toDateKey(date);
                        const checkIn = completions.find(
                          (completion) => completion.habitId === habit.id && completion.date === dateKey,
                        );
                        const done = Boolean(checkIn && checkIn.status !== 'missed');
                        const missed = checkIn?.status === 'missed';
                        const scheduled = isHabitScheduled(habit, date);
                        const unavailable = isAfter(date, today) || !scheduled;
                        const completionId = `${dateKey}_${habit.id}`;
                        return (
                          <td className="tracker-check-cell" data-tracker-date={dateKey} key={dateKey}>
                            {scheduled ? (
                              missed ? (
                                <span aria-label="Marked missed" className="tracker-missed-dot">×</span>
                              ) : (
                                <input
                                  aria-label={`${habit.name} on ${format(date, 'MMMM d, yyyy')}`}
                                  checked={done}
                                  disabled={unavailable || savingCompletion[completionId]}
                                  onChange={(event) => {
                                    onSetStatus(habit, date, event.target.checked ? 'completed' : null);
                                    if (isSameMonth(month, today)) {
                                      requestAnimationFrame(() => scrollToDate(today));
                                    }
                                  }}
                                  style={{ '--habit-color': habit.color }}
                                  type="checkbox"
                                />
                              )
                            ) : <span aria-label="Not scheduled" className="tracker-not-scheduled">·</span>}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="tracker-footer"><span>{activeHabits.length} active habits</span><span>Past check-ins remain editable</span></div>
        </Card>
      )}
      <div className="tracker-summary">
        {activeHabits.map((habit) => {
          const progress = getHabitMonthProgress(habit, completions, month);
          return (
            <Card className="tracker-summary__item" key={habit.id}>
              <span className="habit-color-dot" style={{ backgroundColor: habit.color }} />
              <span>{habit.name}</span>
              <strong>{progress.completed} completed</strong>
              <Badge tone={progress.goalReached ? 'success' : 'neutral'}>
                {progress.goalReached ? 'Goal reached' : `Goal ${habit.monthlyGoal}`}
              </Badge>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
