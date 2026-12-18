import { useMemo, useState } from 'react';
import { addMonths, eachDayOfInterval, endOfMonth, format, getDay, isSameMonth, startOfMonth, subMonths } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge, Card, Drawer, IconButton, PageHeader } from '../../components/ui';
import { useAuth } from '../../hooks/useAuth';
import { useFirestoreCollections } from '../../hooks/useFirestoreCollections';
import { getDailyCompletion, isHabitScheduled } from '../habits/habitUtils';
import { setCompletion } from '../habits/habitsService';
import { BACKUP_COLLECTIONS } from './financeUtils';
import { formatINR } from '../expenses/money';
import { getCalendarToday, getCalendarDateKey } from '../shared/dateUtils';

const weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function CalendarPage() {
  const { user } = useAuth();
  const state = useFirestoreCollections(BACKUP_COLLECTIONS);
  const today = getCalendarToday();
  const todayKey = getCalendarDateKey();
  const [month, setMonth] = useState(() => startOfMonth(today));
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [busy, setBusy] = useState({});
  const [error, setError] = useState('');
  const records = state.records;
  const days = eachDayOfInterval({ start: startOfMonth(month), end: endOfMonth(month) });
  const habits = (records.habits || []).filter((item) => item.status === 'active');
  const completions = useMemo(() => records.completions || [], [records.completions]);
  const events = useMemo(() => {
    const result = {};
    const add = (date, event) => {
      if (!date) return;
      result[date] = [...(result[date] || []), event];
    };
    for (const date of days) {
      const key = format(date, 'yyyy-MM-dd');
      const scheduled = habits.filter((habit) => isHabitScheduled(habit, date));
      if (scheduled.length) {
        const progress = getDailyCompletion(habits, completions, date);
        add(key, { kind: 'habit-summary', title: `${progress.completed}/${progress.total} habits completed`, detail: `${progress.percentage}% completion`, habits: scheduled });
      }
    }
    for (const expense of records.expenses || []) add(expense.date, { kind: 'expense', title: expense.title, amountPaise: expense.amountPaise });
    for (const income of records.income || []) add(income.date, { kind: 'income', title: income.title, amountPaise: income.amountPaise });
    for (const transfer of records.transfers || []) add(transfer.date, { kind: 'transfer', title: 'Account transfer', detail: `${transfer.fromAccountId} → ${transfer.toAccountId}`, amountPaise: transfer.amountPaise });
    for (const occurrence of records.recurringOccurrences || []) {
      if (occurrence.status === 'scheduled') add(occurrence.date, { kind: 'due', title: (records.recurringTemplates || []).find((item) => item.id === occurrence.templateId)?.title || 'Scheduled payment', detail: 'Recurring payment due' });
    }
    for (const subscription of records.subscriptions || []) if (subscription.status === 'active') add(subscription.renewalDate, { kind: 'renewal', title: subscription.name, detail: 'Subscription renewal', amountPaise: subscription.amountPaise });
    for (const card of records.creditCards || []) {
      if (card.status !== 'active' || !card.dueDate) continue;
      const dueDay = Math.min(Number(card.dueDate), endOfMonth(month).getDate());
      add(`${format(month, 'yyyy-MM')}-${String(dueDay).padStart(2, '0')}`, { kind: 'card-due', title: `${card.nickname} payment due`, detail: `${formatINR(card.outstandingPaise)} outstanding` });
    }
    for (const budget of records.budgets || []) {
      if (budget.month !== format(month, 'yyyy-MM')) continue;
      const spent = (records.expenses || []).filter((expense) => expense.date?.startsWith(budget.month) && (!budget.categoryId || expense.categoryId === budget.categoryId)).reduce((sum, expense) => sum + (Number(expense.amountPaise) || 0), 0);
      if (spent >= budget.amountPaise * 0.8) add(format(new Date(`${budget.month}-01T00:00:00`), 'yyyy-MM-dd'), { kind: 'budget', title: `${budget.name}: ${Math.round(spent / budget.amountPaise * 100)}% used`, detail: 'Budget warning' });
    }
    return result;
  }, [days, habits, completions, records, month]);
  const selectedEvents = events[selectedDate] || [];

  async function toggleHabit(habit, date) {
    const id = `${date}_${habit.id}`;
    if (busy[id]) return;
    const existing = completions.find((item) => item.habitId === habit.id && item.date === date);
    setBusy((current) => ({ ...current, [id]: true }));
    setError('');
    try {
      await setCompletion(user.uid, habit.id, date, existing?.status === 'completed' ? null : 'completed');
    } catch (toggleError) {
      setError(`Could not update habit: ${toggleError.message}`);
    } finally {
      setBusy((current) => ({ ...current, [id]: false }));
    }
  }

  const offset = Array.from({ length: getDay(days[0]) }, (_, index) => <span aria-hidden="true" className="calendar-day calendar-day--empty" key={`empty-${index}`} />);
  return <>
    <PageHeader description="Habits, financial records, and upcoming payment dates in one monthly view." title="Calendar" />
    {error && <p className="inline-error" role="alert">{error}</p>}
    {state.loading ? <Card className="feature-empty-card"><div className="loading-inline">Loading calendar…</div></Card> : <>
      <Card className="data-card">
        <div className="section-toolbar">
          <div className="month-control"><IconButton label="Previous month" onClick={() => setMonth((value) => subMonths(value, 1))}><ChevronLeft size={17} /></IconButton><h2>{format(month, 'MMMM yyyy')}</h2><IconButton label="Next month" onClick={() => setMonth((value) => addMonths(value, 1))}><ChevronRight size={17} /></IconButton></div>
          <div className="calendar-legend"><span>Habits</span><span>Expenses</span><span>Income</span><span>Due dates</span></div>
        </div>
        <div className="calendar-grid">{weekDays.map((day) => <strong className="calendar-weekday" key={day}>{day}</strong>)}{offset}{days.map((day) => {
          const dateKey = format(day, 'yyyy-MM-dd');
          const entries = events[dateKey] || [];
          const habit = entries.find((item) => item.kind === 'habit-summary');
          return <button aria-label={`${format(day, 'MMMM d')}, ${entries.length} activities`} className={`calendar-day${dateKey === selectedDate ? ' is-selected' : ''}${!isSameMonth(day, month) ? ' is-outside' : ''}`} key={dateKey} onClick={() => setSelectedDate(dateKey)} type="button"><strong>{format(day, 'd')}</strong>{habit && <span className="calendar-mark calendar-mark--habit">{habit.detail}</span>}<span className="calendar-dots">{entries.filter((item) => item.kind !== 'habit-summary').slice(0, 4).map((item, index) => <i className={`calendar-dot calendar-dot--${item.kind}`} key={`${item.kind}-${index}`} />)}</span>{entries.length > 4 && <small>+{entries.length - 4}</small>}</button>;
        })}</div>
      </Card>
      <Drawer onClose={() => setSelectedDate('')} open={Boolean(selectedDate)} title={format(new Date(`${selectedDate || todayKey}T12:00:00`), 'EEEE, MMMM d, yyyy')}>
        {Boolean(selectedDate) && <div className="feature-stack">
          <div className="toolbar-actions"><Link className="button button--primary" to={`/expenses?new=expense&date=${selectedDate}`}>Add expense</Link><Link className="button button--secondary" to={`/expenses?new=income&date=${selectedDate}`}>Add income</Link></div>
          <h3>Habits</h3>
          {habits.filter((habit) => isHabitScheduled(habit, new Date(`${selectedDate}T00:00:00`))).map((habit) => {
            const completion = completions.find((item) => item.habitId === habit.id && item.date === selectedDate);
            return <label className="check-choice" key={habit.id}><input checked={completion?.status === 'completed'} disabled={Boolean(busy[`${selectedDate}_${habit.id}`]) || selectedDate > todayKey} onChange={() => toggleHabit(habit, selectedDate)} type="checkbox" />{habit.name}{completion?.status === 'missed' ? ' · marked missed' : ''}</label>;
          })}
          <h3>Activities</h3>
          {selectedEvents.length ? selectedEvents.map((event, index) => <div className="person-expense-row" key={`${event.kind}-${index}`}><span><Badge tone={event.kind === 'income' ? 'success' : event.kind === 'expense' ? 'warning' : 'neutral'}>{event.kind}</Badge> {event.title}<small>{event.detail}</small></span>{event.amountPaise != null && <strong>{formatINR(event.amountPaise)}</strong>}</div>) : <p className="chart-empty">No activities on this date.</p>}
        </div>}
      </Drawer>
    </>}
  </>;
}
