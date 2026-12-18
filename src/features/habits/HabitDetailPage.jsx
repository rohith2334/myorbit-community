import { useState } from 'react';
import { eachDayOfInterval, format, startOfDay, startOfWeek, subMonths } from 'date-fns';
import { Link, useParams } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from 'recharts';
import { ArrowLeft, CalendarDays, Flame, Target } from 'lucide-react';
import { useFirestoreCollection } from '../../hooks/useFirestoreCollection';
import { Card, ErrorState, MetricCard, PageHeader, ProgressBar } from '../../components/ui';
import { getCurrentStreak, getHabitMonthlyHistory, getHabitPeriodRate, getHabitMonthProgress, getLongestStreak, isHabitScheduled } from './habitUtils';
import { toDateKey } from '../shared/dateUtils';

const rangeOptions = [
  { value: '3', label: '3 months' },
  { value: '6', label: '6 months' },
  { value: '12', label: '12 months' },
];

export function HabitDetailPage() {
  const { habitId } = useParams();
  const habitsState = useFirestoreCollection('habits', null);
  const completionsState = useFirestoreCollection('completions');
  const [range, setRange] = useState('6');
  const habit = habitsState.records.find((item) => item.id === habitId);
  const today = startOfDay(new Date());
  const fromDate = startOfDay(subMonths(today, Number(range)));
  const completions = completionsState.records.filter((item) => item.habitId === habitId);
  const period = getHabitPeriodRate(habit ? [habit] : [], completions, fromDate, today);
  const currentWeek = getHabitPeriodRate(
    habit ? [habit] : [],
    completions,
    startOfWeek(today, { weekStartsOn: 1 }),
    today,
  );
  const currentMonthProgress = habit
    ? getHabitMonthProgress(habit, completions, today)
    : { completed: 0, goal: 0, goalPercentage: 0, percentage: 0 };
  const history = habit
    ? getHabitMonthlyHistory(habit, completions, fromDate, today)
    : { months: [], bestMonth: null, worstMonth: null };
  const dailyHistory = habit
    ? eachDayOfInterval({ start: fromDate, end: today }).map((date) => {
      const completion = completions.find((item) => item.date === toDateKey(date));
      const scheduled = isHabitScheduled(habit, date);
      return {
        date,
        label: format(date, 'MMM d'),
        scheduled,
        completed: scheduled && completion?.status !== 'missed' && Boolean(completion),
        missed: scheduled && completion?.status === 'missed',
      };
    })
    : [];
  const totalCompletions = completions.filter((item) => item.status !== 'missed').length;
  const missedOccurrences = dailyHistory.filter((item) =>
    item.scheduled && !item.completed && !item.missed && item.date < today,
  ).length + dailyHistory.filter((item) => item.missed).length;
  const categoryHabits = habitsState.records.filter((item) =>
    item.category === habit?.category && item.status === 'active',
  );
  const categoryRate = getHabitPeriodRate(categoryHabits, completionsState.records, fromDate, today);
  const loading = habitsState.loading || completionsState.loading;
  const error = habitsState.error || completionsState.error;

  if (loading) {
    return <><PageHeader title="Habit details" /><Card className="feature-empty-card"><div className="loading-inline">Loading habit history…</div></Card></>;
  }
  if (error) return <><PageHeader title="Habit details" /><ErrorState message={error} /></>;
  if (!habit) {
    return <><PageHeader title="Habit not found" /><Card className="feature-empty-card"><p>This habit may have been deleted.</p><Link className="button button--secondary" to="/habits">Back to habits</Link></Card></>;
  }

  return (
    <>
      <PageHeader
        action={<Link className="button button--secondary" to="/habits"><ArrowLeft size={15} /> Back to habits</Link>}
        description={`${habit.category} · Schedule changes are kept with effective dates.`}
        title={habit.name}
      />
      <div className="detail-filter-row">
        <label className="field"><span className="field__label">History range</span><select className="input" onChange={(event) => setRange(event.target.value)} value={range}>{rangeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      </div>
      <div className="metric-grid">
        <MetricCard icon={Target} label="Completion rate" note={`${period.completed} of ${period.scheduled} scheduled`} tone="mint" value={`${period.percentage}%`} />
        <MetricCard icon={CalendarDays} label="Weekly completion" note={`${currentWeek.completed}/${currentWeek.scheduled} scheduled`} tone="sky" value={`${currentWeek.percentage}%`} />
        <MetricCard icon={CalendarDays} label="Monthly completion" note="Current month" tone="lavender" value={`${currentMonthProgress.percentage}%`} />
        <MetricCard icon={Flame} label="Current streak" note="Scheduled days completed" tone="peach" value={`${getCurrentStreak(habit, completions)} days`} />
        <MetricCard icon={Flame} label="Longest streak" note="Across recorded history" tone="lavender" value={`${getLongestStreak(habit, completions)} days`} />
        <MetricCard icon={CalendarDays} label="Total completed" note="All recorded check-ins" tone="sky" value={totalCompletions} />
        <MetricCard icon={CalendarDays} label="Missed occurrences" note="Explicitly missed or past unchecked scheduled days" tone="peach" value={missedOccurrences} />
        <MetricCard icon={Target} label="Monthly goal" note={`${currentMonthProgress.completed} / ${currentMonthProgress.goal}`} tone="mint" value={`${currentMonthProgress.goalPercentage}%`} />
      </div>
      <div className="data-grid data-grid--two">
        <Card className="data-card">
          <div className="card-heading"><div><h2>Daily completion history</h2><p>Actual schedule for each date is used.</p></div></div>
          {dailyHistory.length ? <div className="chart-wrap chart-wrap--large"><ResponsiveContainer height={260} width="100%"><AreaChart data={dailyHistory.map((item) => ({ date: item.label, completion: item.completed ? 100 : item.missed ? 0 : null }))}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" /><XAxis dataKey="date" interval="preserveStartEnd" tick={{ fontSize: 9 }} /><YAxis domain={[0, 100]} tick={{ fontSize: 9 }} unit="%" /><ChartTooltip /><Area connectNulls dataKey="completion" fill={habit.color} fillOpacity={0.25} name="Completion" stroke={habit.color} type="stepAfter" /></AreaChart></ResponsiveContainer></div> : <p className="chart-empty">No scheduled days in this range.</p>}
        </Card>
        <Card className="data-card">
          <div className="card-heading"><div><h2>Category comparison</h2><p>{habit.category} habits over the selected range</p></div></div>
          <div className="category-comparison"><span>This habit</span><ProgressBar label={`${habit.name}: ${period.percentage}%`} value={period.percentage} /><strong>{period.percentage}%</strong></div>
          <div className="category-comparison"><span>Category average</span><ProgressBar label={`${habit.category} category average: ${categoryRate.percentage}%`} value={categoryRate.percentage} /><strong>{categoryRate.percentage}%</strong></div>
          <p className="hint-text">Descriptive comparison only; it does not imply one habit caused another result.</p>
        </Card>
      </div>
      <Card className="data-card">
        <div className="card-heading"><div><h2>Calendar heatmap</h2><p>Green is completed, amber is explicitly marked missed, gray is scheduled but incomplete.</p></div></div>
        <div aria-label={`${range} month habit heatmap`} className="habit-heatmap">
          {dailyHistory.map((item) => (
            <span
              aria-label={`${format(item.date, 'MMMM d, yyyy')}: ${!item.scheduled ? 'not scheduled' : item.completed ? 'completed' : item.missed ? 'marked missed' : 'incomplete'}`}
              className={`heatmap-cell${item.scheduled ? item.completed ? ' is-complete' : item.missed ? ' is-missed' : ' is-incomplete' : ' is-unscheduled'}`}
              key={toDateKey(item.date)}
              title={`${format(item.date, 'MMM d')}: ${!item.scheduled ? 'Not scheduled' : item.completed ? 'Completed' : item.missed ? 'Marked missed' : 'Incomplete'}`}
            />
          ))}
        </div>
      </Card>
      <Card className="data-card">
        <div className="card-heading"><div><h2>Monthly history</h2><p>Schedule versions are applied by effective date; historical records are not rewritten.</p></div></div>
        {history.months.length ? <div className="habit-month-history">{history.months.map((item) => <div className="habit-month-row" key={item.month}><span>{item.label}</span><ProgressBar label={`${item.label}: ${item.percentage}%`} value={item.percentage} /><strong>{item.completed}/{item.eligibleDays}</strong><span>{item.percentage}%</span></div>)}</div> : <p className="chart-empty">No history in this range.</p>}
        <div className="best-worst-months">
          <span>Best: {history.bestMonth ? `${history.bestMonth.label} (${history.bestMonth.percentage}%)` : '—'}</span>
          <span>Lowest: {history.worstMonth ? `${history.worstMonth.label} (${history.worstMonth.percentage}%)` : '—'}</span>
        </div>
      </Card>
    </>
  );
}
