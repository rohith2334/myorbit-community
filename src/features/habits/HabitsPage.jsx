import { useMemo, useState } from 'react';
import {
  format,
  startOfMonth,
} from 'date-fns';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Archive,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  RotateCcw,
  Target,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useFirestoreCollection } from '../../hooks/useFirestoreCollection';
import { useSearchParams } from 'react-router-dom';
import { Link } from 'react-router-dom';
import {
  Badge,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  MetricCard,
  Modal,
  PageHeader,
  ProgressBar,
  Tabs,
} from '../../components/ui';
import { HabitForm } from './HabitForm';
import { HabitTracker, MonthControl } from './HabitTracker';
import {
  getDailyCompletion,
  getHabitAnalytics,
  getHabitMonthProgress,
} from './habitUtils';
import { getCalendarToday, getMonthDates } from '../shared/dateUtils';
import {
  deleteHabit,
  reorderHabit,
  saveHabit,
  setCompletion,
  setHabitStatus,
} from './habitsService';
import { toDateKey } from '../shared/dateUtils';

const habitTabs = [
  { value: 'overview', label: 'Habit Tracker' },
  { value: 'analytics', label: 'Analytics' },
  { value: 'manage', label: 'Manage Habits' },
];

function ChartEmpty({ text }) {
  return <div className="chart-empty">{text}</div>;
}

export function HabitsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const habitsState = useFirestoreCollection('habits', null);
  const completionsState = useFirestoreCollection('completions');
  const habits = useMemo(
    () => [...habitsState.records].sort((a, b) => (a.order || 0) - (b.order || 0)),
    [habitsState.records],
  );
  const completions = completionsState.records;
  const [month, setMonth] = useState(() => startOfMonth(getCalendarToday()));
  const [tab, setTab] = useState('overview');
  const [modalHabit, setModalHabit] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [actionError, setActionError] = useState('');
  const [deleteHabitTarget, setDeleteHabitTarget] = useState(null);
  const [deletingHabit, setDeletingHabit] = useState(false);
  const [savingCompletion, setSavingCompletion] = useState({});
  const activeHabits = habits.filter((habit) => habit.status === 'active');
  const today = getCalendarToday();
  const todayProgress = getDailyCompletion(activeHabits, completions, today);
  const analytics = useMemo(
    () => getHabitAnalytics(activeHabits, completions, month),
    [activeHabits, completions, month],
  );
  function showCreate() {
    setModalHabit(null);
    setModalOpen(true);
    setActionError('');
  }

  function closeModal() {
    setModalOpen(false);
    setModalHabit(null);
    if (searchParams.has('new')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('new');
      setSearchParams(nextParams, { replace: true });
    }
  }

  async function handleSaveHabit(values) {
    try {
      await saveHabit(user.uid, modalHabit?.id, values);
      closeModal();
      setActionError('');
    } catch (error) {
      setActionError(`Could not save habit: ${error.message}`);
    }
  }

  async function handleStatus(habit, status) {
    try {
      await setHabitStatus(user.uid, habit.id, status);
      setActionError('');
    } catch (error) {
      setActionError(`Could not update habit: ${error.message}`);
    }
  }

  async function handleDelete() {
    if (!deleteHabitTarget || deletingHabit) return;
    setDeletingHabit(true);
    try {
      await deleteHabit(user.uid, deleteHabitTarget.id);
      setActionError('');
      setDeleteHabitTarget(null);
    } catch (error) {
      setActionError(`Could not delete habit: ${error.message}`);
    } finally {
      setDeletingHabit(false);
    }
  }

  async function handleReorder(habit, direction) {
    try {
      await reorderHabit(user.uid, habit, direction, habits);
      setActionError('');
    } catch (error) {
      setActionError(`Could not reorder habit: ${error.message}`);
    }
  }

  async function setCheckIn(habit, date, status) {
    const dateKey = toDateKey(date);
    const completionId = `${dateKey}_${habit.id}`;
    const previous = completions.find(
      (completion) =>
        completion.habitId === habit.id && completion.date === dateKey,
    );
    if (savingCompletion[completionId]) return;

    setSavingCompletion((current) => ({ ...current, [completionId]: true }));
    setActionError('');
    completionsState.setRecords((current) =>
      !status
        ? current.filter((item) => item.id !== completionId)
        : [
            ...(current.filter((item) => item.id !== completionId)),
            {
              id: completionId,
              habitId: habit.id,
              date: dateKey,
              status,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
          ],
    );
    try {
      await setCompletion(user.uid, habit.id, dateKey, status);
    } catch (error) {
      completionsState.setRecords((current) =>
        previous
          ? [
              ...current.filter((item) => item.id !== completionId),
              previous,
            ]
          : current.filter((item) => item.id !== completionId),
      );
      setActionError(`Could not save your check-in status: ${error.message}`);
    } finally {
      setSavingCompletion((current) => ({ ...current, [completionId]: false }));
    }
  }

  const loadError = habitsState.error || completionsState.error;
  const isLoading = habitsState.loading || completionsState.loading;

  return (
    <>
      <PageHeader
        action={
          <button className="button button--primary" onClick={showCreate} type="button">
            <Plus size={16} /> Add habit
          </button>
        }
        description="Build routines that make your days feel more intentional."
        title="Habits"
      />
      <Tabs items={habitTabs} label="Habit sections" onChange={setTab} value={tab} />
      <div className="feature-content">
        {actionError && <p className="inline-error inline-error--local" role="alert">{actionError}</p>}
        {loadError && <ErrorState message={loadError} />}
        {isLoading ? (
          <Card className="feature-empty-card"><div className="loading-inline">Loading your habits…</div></Card>
        ) : (
          <>
            {tab === 'overview' && (
              <HabitOverview
                activeHabits={activeHabits}
                analytics={analytics}
                completions={completions}
                month={month}
                monthLabel={format(month, 'MMMM yyyy')}
                onCreate={showCreate}
                onMonthChange={setMonth}
                onSetStatus={setCheckIn}
                savingCompletion={savingCompletion}
                todayProgress={todayProgress}
              />
            )}
            {tab === 'analytics' && (
              <HabitAnalytics
                analytics={analytics}
                completions={completions}
                month={month}
                onMonthChange={setMonth}
              />
            )}
            {tab === 'manage' && (
              <HabitManagement
                habits={habits}
                completions={completions}
                month={month}
                onCreate={showCreate}
                onDelete={setDeleteHabitTarget}
                onEdit={(habit) => {
                  setModalHabit(habit);
                  setModalOpen(true);
                }}
                onReorder={handleReorder}
                onStatus={handleStatus}
              />
            )}
          </>
        )}
      </div>
      <Modal
        onClose={closeModal}
        open={modalOpen || searchParams.get('new') === 'habit'}
        title={modalHabit ? 'Edit habit' : 'Add a habit'}
      >
        <HabitForm
          initialHabit={modalHabit}
          onCancel={closeModal}
          onSave={handleSaveHabit}
        />
      </Modal>
      <ConfirmDialog
        busy={deletingHabit}
        description={`Delete "${deleteHabitTarget?.name || 'this habit'}"? Historical completion records will be kept.`}
        onClose={() => !deletingHabit && setDeleteHabitTarget(null)}
        onConfirm={handleDelete}
        open={Boolean(deleteHabitTarget)}
        title="Delete habit"
      />
    </>
  );
}

function HabitOverview({
  activeHabits,
  analytics,
  completions,
  month,
  monthLabel,
  onCreate,
  onMonthChange,
  onSetStatus,
  savingCompletion,
  todayProgress,
}) {
  const monthDates = getMonthDates(month).filter((date) => date <= getCalendarToday());
  const weekCount = Math.ceil(getMonthDates(month).length / 7);
  const weekly = Array.from({ length: weekCount }, (_, index) => {
    const dates = monthDates.filter((date) => Math.floor((date.getDate() - 1) / 7) === index);
    const values = dates.map((date) =>
      getDailyCompletion(activeHabits, completions, date).percentage,
    );
    return {
      label: `Week ${index + 1}`,
      value: values.length
        ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
        : 0,
    };
  });

  if (!activeHabits.length) {
    return (
      <Card className="feature-empty-card">
        <EmptyState
          action={<button className="button button--primary" onClick={onCreate} type="button"><Plus size={15} /> Create a habit</button>}
          description="Add a routine to start tracking daily consistency and monthly goals."
          icon={Target}
          title="No active habits yet"
        />
      </Card>
    );
  }

  return (
    <div className="feature-stack">
      <div className="dashboard-section-heading"><h2>Habit summary</h2><span>{monthLabel}</span></div>
      <div className="metric-grid metric-grid--three">
        <MetricCard icon={Target} label="Active habits" note="Habits in your routine" tone="mint" value={activeHabits.length} />
        <MetricCard icon={CalendarDays} label="Today completed" note={`${todayProgress.completed} of ${todayProgress.total} scheduled`} tone="sky" value={`${todayProgress.percentage}%`} />
        <MetricCard icon={Target} label="Monthly completion" note="Scheduled days completed" tone="lavender" value={`${analytics.average}%`} />
      </div>
      <div className="data-grid data-grid--two">
        <Card className="data-card">
          <div className="card-heading"><div><h2>Daily completion</h2><p>Completed scheduled habits per day</p></div></div>
          {analytics.daily.length ? (
            <div className="chart-wrap">
              <ResponsiveContainer height={220} width="100%">
                <AreaChart data={analytics.daily}>
                  <defs>
                    <linearGradient id="habitCompletionGradient" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor="#3B82F6" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="#3B82F6" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} unit="%" />
                  <ChartTooltip />
                  <Area dataKey="percentage" fill="url(#habitCompletionGradient)" name="Completion" stroke="#3B82F6" type="monotone" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : <ChartEmpty text="No scheduled days to chart yet." />}
        </Card>
        <Card className="data-card">
          <div className="card-heading"><div><h2>Weekly progress</h2><p>Completion rate by week this month</p></div></div>
          <div className="weekly-list">
            {weekly.map((item) => (
              <div className="weekly-item" key={item.label}>
                <span>{item.label}</span><ProgressBar label={`${item.label}: ${item.value}%`} value={item.value} /><strong>{item.value}%</strong>
              </div>
            ))}
          </div>
          <p className="hint-text">Today’s unchecked habits do not break a current streak until the day ends.</p>
        </Card>
      </div>
      <HabitTracker
        activeHabits={activeHabits}
        completions={completions}
        month={month}
        onMonthChange={onMonthChange}
        onSetStatus={onSetStatus}
        savingCompletion={savingCompletion}
      />
      <Card className="data-card">
        <div className="card-heading"><div><h2>Top habits</h2><p>Monthly performance against each schedule</p></div></div>
        <HabitPerformanceRows habits={analytics.performance.slice(0, 5)} />
      </Card>
    </div>
  );
}

function HabitAnalytics({ analytics, completions, month, onMonthChange }) {
  const totalMissed = analytics.performance.reduce((sum, habit) => sum + habit.missed, 0);
  const lowestPerformers = [...analytics.performance]
    .sort((left, right) => left.percentage - right.percentage)
    .slice(0, 5);
  return (
    <div className="feature-stack">
      <div className="section-toolbar">
        <div><h2>Habit analytics</h2><p>Compare consistency and scheduled-day performance.</p></div>
        <MonthControl month={month} onChange={onMonthChange} />
      </div>
      <div className="metric-grid metric-grid--three">
        <MetricCard icon={CalendarDays} label="Daily completion" note="Today's scheduled habits" tone="sky" value={`${analytics.daily.at(-1)?.percentage || 0}%`} />
        <MetricCard icon={CalendarDays} label="Weekly completion" note={`${analytics.currentWeek.completed}/${analytics.currentWeek.scheduled} scheduled`} tone="lavender" value={`${analytics.currentWeek.percentage}%`} />
        <MetricCard icon={Target} label="Monthly completion" note="Average of daily completion rates" tone="mint" value={`${analytics.average}%`} />
        <MetricCard icon={CalendarDays} label="Yearly completion" note={`${analytics.currentYear.completed}/${analytics.currentYear.scheduled} scheduled`} tone="sky" value={`${analytics.currentYear.percentage}%`} />
        <MetricCard icon={Target} label="Goals achieved" note="Habits meeting their monthly target" tone="lavender" value={analytics.goalsReached} />
        <MetricCard icon={CalendarDays} label="Tracked days" note="Elapsed days in selected month" tone="sky" value={analytics.daily.length} />
        <MetricCard icon={Target} label="Total completed" note="All recorded habit check-ins" tone="mint" value={analytics.totalCompletions} />
        <MetricCard icon={CalendarDays} label="Missed occurrences" note="Past unchecked or explicitly missed" tone="peach" value={totalMissed} />
      </div>
      <Card className="data-card">
        <div className="card-heading"><div><h2>Daily completion rate</h2><p>Future dates are excluded. Unscheduled weekdays are not missed.</p></div></div>
        {analytics.daily.length ? (
          <div className="chart-wrap chart-wrap--large">
            <ResponsiveContainer height={280} width="100%">
              <AreaChart data={analytics.daily}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} unit="%" />
                <ChartTooltip />
                <Area dataKey="percentage" fill="#A8D5F2" fillOpacity={0.3} name="Completion" stroke="#3B82F6" type="monotone" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : <ChartEmpty text="No habit completion data for this month." />}
      </Card>
      <Card className="data-card">
        <div className="card-heading"><div><h2>Habit performance</h2><p>Sorted by selected-month completion.</p></div></div>
        <HabitPerformanceRows habits={analytics.performance.slice(0, 10)} completions={completions} month={month} />
      </Card>
      <Card className="data-card">
        <div className="card-heading"><div><h2>Lowest-performing habits</h2><p>Routines with the lowest selected-month completion rate.</p></div></div>
        <HabitPerformanceRows habits={lowestPerformers} completions={completions} month={month} />
      </Card>
      <p className="hint-text">Streaks count scheduled days only. An incomplete current day is treated as pending until the day ends; after that, a missed scheduled day breaks the streak. Future dates never count as missed.</p>
    </div>
  );
}

function HabitPerformanceRows({ habits, completions, month }) {
  if (!habits.length) return <ChartEmpty text="Add habits to see performance here." />;
  return (
    <div className="performance-list">
      {habits.map((habit) => {
        const progress = completions && month
          ? getHabitMonthProgress(habit, completions, month)
          : habit;
        return (
          <div className="performance-row" key={habit.id}>
            <span className="habit-color-dot" style={{ backgroundColor: habit.color }} />
            <Link className="performance-row__name habit-name-link" to={`/habits/${habit.id}`}>{habit.name}</Link>
            <ProgressBar label={`${habit.name}: ${progress.percentage}%`} value={progress.percentage} />
            <strong>{progress.completed}/{habit.monthlyGoal}</strong>
            {habit.currentStreak !== undefined && <span className="performance-row__streak">{habit.currentStreak} day streak · best {habit.longestStreak} · {habit.totalCompletions} total · {habit.missed} missed</span>}
          </div>
        );
      })}
    </div>
  );
}

function HabitManagement({
  habits,
  completions,
  month,
  onCreate,
  onDelete,
  onEdit,
  onReorder,
  onStatus,
}) {
  const [showArchived, setShowArchived] = useState(false);
  const visibleHabits = habits.filter((habit) =>
    showArchived ? habit.status === 'archived' : habit.status === 'active',
  );

  return (
    <div className="feature-stack">
      <div className="section-toolbar">
        <div><h2>Manage habits</h2><p>Archiving preserves all check-in history.</p></div>
        <div className="toolbar-actions">
          <label className="check-choice">
            <input checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} type="checkbox" />
            Show archived
          </label>
          <button className="button button--primary" onClick={onCreate} type="button"><Plus size={15} /> Add habit</button>
        </div>
      </div>
      {!visibleHabits.length ? (
        <Card className="feature-empty-card">
          <EmptyState
            action={!showArchived && <button className="button button--primary" onClick={onCreate} type="button">Add your first habit</button>}
            description={showArchived ? 'No archived habits.' : 'Create a habit to start building your routine.'}
            icon={Target}
            title={showArchived ? 'Nothing archived' : 'No habits yet'}
          />
        </Card>
      ) : (
        <Card className="management-card">
          <div className="management-list">
            {visibleHabits.map((habit, index) => {
              const progress = getHabitMonthProgress(habit, completions, month);
              return (
                <div className="management-row" key={habit.id}>
                  <span className="habit-color-dot" style={{ backgroundColor: habit.color }} />
                  <div className="management-row__main">
                    <Link className="habit-name-link" to={`/habits/${habit.id}`}>{habit.name}</Link>
                    <span>{habit.category} · {habit.scheduleType === 'daily' ? 'Daily' : habit.weekdays.join(', ')}</span>
                  </div>
                  <div className="management-row__goal">
                    <ProgressBar label={`${habit.name} monthly goal`} value={progress.goalPercentage} />
                    <span>{progress.completed} / {habit.monthlyGoal} this month</span>
                  </div>
                  <Badge tone={habit.status === 'active' ? 'success' : 'neutral'}>{habit.status}</Badge>
                  <div className="row-actions">
                    {!showArchived && (
                      <>
                        <IconButton label={`Move ${habit.name} up`} onClick={() => onReorder(habit, -1)}><ChevronLeft size={16} /></IconButton>
                        <IconButton label={`Move ${habit.name} down`} onClick={() => onReorder(habit, 1)}><ChevronRight size={16} /></IconButton>
                      </>
                    )}
                    <IconButton label={`Edit ${habit.name}`} onClick={() => onEdit(habit)}><Pencil size={15} /></IconButton>
                    <IconButton label={`${showArchived ? 'Restore' : 'Archive'} ${habit.name}`} onClick={() => onStatus(habit, showArchived ? 'active' : 'archived')}>
                      {showArchived ? <RotateCcw size={15} /> : <Archive size={15} />}
                    </IconButton>
                    <IconButton label={`Delete ${habit.name}`} onClick={() => onDelete(habit)}><Trash2 size={15} /></IconButton>
                  </div>
                  <span className="sr-only">Position {index + 1}</span>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
