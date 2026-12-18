import { useMemo, useState } from 'react';
import { format, startOfMonth, startOfYear, subMonths, subYears } from 'date-fns';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownUp,
  ArrowDownRight,
  ArrowUpRight,
  CalendarCheck2,
  CalendarDays,
  Check,
  ChevronRight,
  ChartNoAxesCombined,
  CircleDollarSign,
  Flame,
  Plus,
  Target,
  WalletCards,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useFirestoreCollection } from '../../hooks/useFirestoreCollection';
import { useAuth } from '../../hooks/useAuth';
import { Card, ErrorState, MetricCard, ProgressBar } from '../../components/ui';
import {
  getCurrentStreak,
  getDailyCompletion,
  getHabitAnalytics,
  getLongestStreak,
  isHabitScheduled,
} from '../habits/habitUtils';
import { HabitTracker } from '../habits/HabitTracker';
import { setCompletion } from '../habits/habitsService';
import { getCalendarToday, toDateKey } from '../shared/dateUtils';
import { DEFAULT_EXPENSE_CATEGORIES } from '../expenses/categories';
import { calculatePercentageChange, calculateSavings } from '../expenses/financeUtils';
import { getPayerAnalytics } from '../expenses/groupUtils';
import { getHabitFinanceCorrelations } from './correlationUtils';
import { formatINR, paiseToRupees } from '../expenses/money';

function sumPaise(records) {
  return records.reduce((sum, record) => sum + (Number(record.amountPaise) || 0), 0);
}

export function DashboardPage() {
  const { user } = useAuth();
  const today = getCalendarToday();
  const [month] = useState(() => startOfMonth(today));
  const [trackerMonth, setTrackerMonth] = useState(() => startOfMonth(today));
  const [savingCompletion, setSavingCompletion] = useState({});
  const [checkInError, setCheckInError] = useState('');
  const financialStartDate = format(startOfYear(subYears(today, 1)), 'yyyy-MM-dd');
  const financialEndDate = format(today, 'yyyy-MM-dd');
  const habitsState = useFirestoreCollection('habits', null);
  const completionsState = useFirestoreCollection('completions');
  const expensesState = useFirestoreCollection('expenses', null, {
    dateField: 'date',
    startDate: financialStartDate,
    endDate: financialEndDate,
  });
  const incomeState = useFirestoreCollection('income', null, {
    dateField: 'date',
    startDate: financialStartDate,
    endDate: financialEndDate,
  });
  const budgetsState = useFirestoreCollection('budgets', null);
  const peopleState = useFirestoreCollection('people', null);
  const categoriesState = useFirestoreCollection('categories', null);
  const activeHabits = useMemo(
    () => habitsState.records
      .filter((habit) => habit.status === 'active')
      .sort((left, right) => (left.order || 0) - (right.order || 0)),
    [habitsState.records],
  );
  const monthKey = format(month, 'yyyy-MM');
  const monthlyExpenses = useMemo(
    () => expensesState.records.filter((item) => item.date?.startsWith(monthKey)),
    [expensesState.records, monthKey],
  );
  const monthlyIncome = useMemo(
    () => incomeState.records.filter((item) => item.date?.startsWith(monthKey)),
    [incomeState.records, monthKey],
  );
  const totalExpenses = sumPaise(monthlyExpenses);
  const totalIncome = sumPaise(monthlyIncome);
  const savings = calculateSavings(totalIncome, totalExpenses);
  const payerAnalytics = getPayerAnalytics(monthlyExpenses, peopleState.records);
  const monthBudgets = budgetsState.records.filter((budget) => budget.month === monthKey);
  const categoryList = [...DEFAULT_EXPENSE_CATEGORIES, ...categoriesState.records];
  const overallBudgets = monthBudgets.filter((budget) => !budget.categoryId);
  const relevantBudgets = overallBudgets.length ? overallBudgets : monthBudgets;
  const totalBudget = sumPaise(relevantBudgets);
  const budgetRemaining = relevantBudgets.reduce((remaining, budget) => {
    const spent = budget.categoryId
      ? monthlyExpenses
        .filter((expense) => expense.categoryId === budget.categoryId)
        .reduce((sum, expense) => sum + expense.amountPaise, 0)
      : totalExpenses;
    return remaining + budget.amountPaise - spent;
  }, 0);
  const todayProgress = getDailyCompletion(activeHabits, completionsState.records, today);
  const habitAnalytics = useMemo(
    () => getHabitAnalytics(activeHabits, completionsState.records, month),
    [activeHabits, completionsState.records, month],
  );
  const topStreak = Math.max(
    0,
    ...activeHabits.map((habit) => getCurrentStreak(habit, completionsState.records)),
  );
  const longestStreak = Math.max(
    0,
    ...activeHabits.map((habit) => getLongestStreak(habit, completionsState.records)),
  );
  const amountsByCategory = monthlyExpenses.reduce((result, expense) => {
    const id = expense.categoryId || 'other';
    result[id] = (result[id] || 0) + expense.amountPaise;
    return result;
  }, {});
  const amountsByMerchant = monthlyExpenses.reduce((result, expense) => {
    const merchant = expense.merchant?.trim();
    if (merchant) result[merchant] = (result[merchant] || 0) + expense.amountPaise;
    return result;
  }, {});
  const topMerchants = Object.entries(amountsByMerchant)
    .sort((left, right) => right[1] - left[1])
    .slice(0, 5);
  const expenseCategories = Object.entries(amountsByCategory)
    .map(([id, amount]) => {
      const category = categoryList.find((item) => item.id === id);
      return {
        id,
        name: category?.name || 'Custom category',
        color: category?.color || '#A8D5F2',
        amount: paiseToRupees(amount),
        amountPaise: amount,
      };
    })
    .sort((a, b) => b.amountPaise - a.amountPaise);
  const habitById = new Map(habitsState.records.map((habit) => [habit.id, habit.name]));
  const personById = new Map(peopleState.records.map((person) => [person.id, person.name]));
  const habitActivities = completionsState.records.map((completion) => ({
      id: completion.id,
      date: completion.date,
      title: `${habitById.get(completion.habitId) || 'Habit'} ${completion.status === 'missed' ? 'marked missed' : 'completed'}`,
      detail: completion.status === 'missed' ? 'Marked missed' : 'Habit check-in',
      type: completion.status === 'missed' ? 'missed' : 'habit',
  }));
  const financeActivities = [
    ...expensesState.records.map((expense) => ({
        id: `expense-${expense.id}`,
        date: expense.date,
        title: expense.title,
        detail: `${expense.merchant || categoryList.find((category) => category.id === expense.categoryId)?.name || 'Expense'} · ${personById.get(expense.paidByPersonId) || 'Paid by you'}`,
        type: 'expense',
        amountPaise: expense.amountPaise,
    })),
    ...incomeState.records.map((item) => ({
        id: `income-${item.id}`,
        date: item.date,
        title: item.title,
        detail: item.source || 'Income',
        type: 'income',
        amountPaise: item.amountPaise,
    })),
  ];
  const recentTransactions = financeActivities
    .sort((left, right) => right.date.localeCompare(left.date))
    .slice(0, 3);
  const todayKey = toDateKey(today);
  const scheduledToday = activeHabits.filter((habit) => isHabitScheduled(habit, today));
  const completedTodayIds = new Set(
    completionsState.records
      .filter((completion) => completion.date === todayKey && completion.status !== 'missed')
      .map((completion) => completion.habitId),
  );
  const budgetSpent = totalBudget > 0 ? Math.max(0, totalBudget - budgetRemaining) : 0;
  const budgetUtilization = totalBudget > 0
    ? Math.min(100, Math.round((budgetSpent / totalBudget) * 100))
    : 0;
  const daySpend = monthlyExpenses.reduce((totals, expense) => {
    const day = Number(expense.date?.slice(8, 10));
    if (day > 0) totals[day] = (totals[day] || 0) + expense.amountPaise;
    return totals;
  }, {});
  const spendTrend = Array.from({ length: today.getDate() }, (_, index) => daySpend[index + 1] || 0);
  const spendTrendPath = createSparklinePath(spendTrend);
  const displayName = user?.displayName || user?.email?.split('@')[0] || 'there';
  const rawFirstName = displayName.trim().split(/\s+/)[0];
  const firstName = rawFirstName
    ? `${rawFirstName[0].toLocaleUpperCase()}${rawFirstName.slice(1)}`
    : 'there';
  const greeting = getGreeting(new Date().getHours());
  const recentActivity = [...habitActivities, ...financeActivities]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 7);
  const insights = getInsights({
    categoryList: expenseCategories,
    expenses: expensesState.records,
    habits: activeHabits,
    completions: completionsState.records,
    month,
    budgets: relevantBudgets,
    savings,
    totalExpenses,
    totalIncome,
    topPayer: payerAnalytics[0],
  });
  const combinedInsights = useMemo(
    () => getHabitFinanceCorrelations(
      activeHabits,
      completionsState.records,
      expensesState.records,
      incomeState.records,
    ),
    [activeHabits, completionsState.records, expensesState.records, incomeState.records],
  );
  const error = [
    habitsState.error,
    completionsState.error,
    expensesState.error,
    incomeState.error,
    budgetsState.error,
    peopleState.error,
    categoriesState.error,
  ].find(Boolean);
  const loading = [
    habitsState,
    completionsState,
    expensesState,
    incomeState,
    budgetsState,
    peopleState,
    categoriesState,
  ].some((state) => state.loading);
  const monthDates = habitAnalytics.daily;
  const weeklyHabitProgress = groupHabitWeeks(monthDates);
  const categoryChart = expenseCategories.slice(0, 6);
  const dateTotal = (records, start, end) => sumPaise(records.filter((item) =>
    item.date >= format(start, 'yyyy-MM-dd') && item.date <= format(end, 'yyyy-MM-dd'),
  ));
  const previousMonth = subMonths(month, 1);
  const previousMonthEnd = new Date(
    previousMonth.getFullYear(),
    previousMonth.getMonth(),
    Math.min(today.getDate(), new Date(previousMonth.getFullYear(), previousMonth.getMonth() + 1, 0).getDate()),
  );
  const previousMonthExpenses = dateTotal(
    expensesState.records,
    previousMonth,
    previousMonthEnd,
  );
  const monthChange = calculatePercentageChange(totalExpenses, previousMonthExpenses);

  async function handleSetHabitStatus(habit, date, status) {
    const dateKey = toDateKey(date);
    const completionId = `${dateKey}_${habit.id}`;
    if (savingCompletion[completionId]) return;
    const previous = completionsState.records.find(
      (completion) => completion.habitId === habit.id && completion.date === dateKey,
    );
    setSavingCompletion((current) => ({ ...current, [completionId]: true }));
    setCheckInError('');
    completionsState.setRecords((current) =>
      !status
        ? current.filter((item) => item.id !== completionId)
        : [
            ...current.filter((item) => item.id !== completionId),
            { id: completionId, habitId: habit.id, date: dateKey, status },
          ],
    );
    try {
      await setCompletion(user.uid, habit.id, dateKey, status);
    } catch (error) {
      completionsState.setRecords((current) =>
        previous
          ? [...current.filter((item) => item.id !== completionId), previous]
          : current.filter((item) => item.id !== completionId),
      );
      setCheckInError(`Could not save your habit check-in: ${error.message}`);
    } finally {
      setSavingCompletion((current) => ({ ...current, [completionId]: false }));
    }
  }
  if (loading) {
    return (
      <>
        <Card className="dashboard-loading-card">
          <div className="dashboard-loading-copy"><span className="skeleton-line skeleton-line--short" /><span className="skeleton-line" /><span className="skeleton-line skeleton-line--wide" /></div>
          <div className="loading-inline">Loading your dashboard…</div>
        </Card>
      </>
    );
  }

  if (error) {
    return (
      <>
        <ErrorState message={error} />
      </>
    );
  }

  return (
    <div className="dashboard-home">
      <section aria-labelledby="dashboard-greeting" className="dashboard-welcome">
        <div className="dashboard-welcome__copy">
          <p>{greeting},</p>
          <h1 id="dashboard-greeting">{firstName} <span aria-hidden="true">👋</span></h1>
          <p className="dashboard-welcome__subtitle">Here’s your progress for today.</p>
        </div>
        <Link aria-label={`Open calendar for ${format(today, 'EEEE, MMMM d, yyyy')}`} className="dashboard-date-pill" to="/calendar">
          <CalendarDays size={18} />
          <span>{format(today, 'EEE, MMM d, yyyy')}</span>
          <ChevronRight size={15} />
        </Link>
        <svg aria-hidden="true" className="dashboard-landscape" preserveAspectRatio="xMidYMax slice" viewBox="0 0 640 190">
          <circle cx="510" cy="51" fill="var(--landscape-sun)" r="25" />
          <path d="M0 148 105 93l75 39 104-82 93 71 65-42 91 56 107-38v93H0Z" fill="var(--landscape-mountain-back)" />
          <path d="m0 153 89-35 77 25 101-53 93 42 95-30 88 39 97-25v74H0Z" fill="var(--landscape-mountain-front)" />
          <path d="m0 162 106-26 91 20 85-28 91 24 83-20 87 28 97-18v51H0Z" fill="var(--landscape-ground)" />
        </svg>
      </section>

      <div aria-label="Today's habit statistics" className="dashboard-summary-grid" role="group">
        <MetricCard icon={Target} label="Habits today" note={`${todayProgress.percentage}% complete`} tone="sky" value={`${todayProgress.completed} / ${todayProgress.total}`} />
        <MetricCard icon={Flame} label="Current streak" note="Across active habits" tone="peach" value={`${topStreak} ${topStreak === 1 ? 'day' : 'days'}`} />
        <MetricCard icon={CalendarCheck2} label="Longest streak" note="Personal best" tone="neutral" value={`${longestStreak} ${longestStreak === 1 ? 'day' : 'days'}`} />
      </div>

      {checkInError && <p className="inline-error inline-error--local" role="alert">{checkInError}</p>}

      <div className="dashboard-primary-grid">
        <Card className="dashboard-today-card">
          <div className="dashboard-card-heading">
            <div><h2>Today’s habits</h2><p>{todayProgress.completed} of {todayProgress.total} completed</p></div>
            <Link aria-label="View all habits" className="dashboard-card-link" to="/habits"><ChevronRight size={18} /></Link>
          </div>
          <ProgressBar label={`Today's habit completion: ${todayProgress.percentage}%`} value={todayProgress.percentage} />
          {scheduledToday.length ? (
            <div className="dashboard-habit-list">
              {scheduledToday.slice(0, 6).map((habit) => {
                const id = `${todayKey}_${habit.id}`;
                const checked = completedTodayIds.has(habit.id);
                return (
                  <div className={`dashboard-habit-row${checked ? ' is-complete' : ''}`} key={habit.id}>
                    <label className="dashboard-habit-check" style={{ '--habit-color': habit.color }}>
                      <input
                        aria-label={`${habit.name} completed today`}
                        checked={checked}
                        disabled={Boolean(savingCompletion[id])}
                        onChange={(event) => handleSetHabitStatus(habit, today, event.target.checked ? 'completed' : null)}
                        type="checkbox"
                      />
                      <span aria-hidden="true"><Check size={15} /></span>
                    </label>
                    <Link className="dashboard-habit-copy" to={`/habits/${habit.id}`}>
                      <strong>{habit.name}</strong>
                      <small>{habit.category} · {habit.scheduleType === 'daily' ? 'Daily' : 'Scheduled'}</small>
                    </Link>
                    <Link aria-label={`View ${habit.name}`} className="dashboard-habit-chevron" to={`/habits/${habit.id}`}><ChevronRight size={17} /></Link>
                  </div>
                );
              })}
              {scheduledToday.length > 6 && <Link className="dashboard-more-link" to="/habits">See all {scheduledToday.length} habits</Link>}
            </div>
          ) : (
            <div className="dashboard-inline-empty">
              <span className="dashboard-empty-mark"><Check size={18} /></span>
              <div><strong>{activeHabits.length ? 'Nothing scheduled today' : 'Start with one small habit'}</strong><p>{activeHabits.length ? 'Enjoy the breathing room in your routine.' : 'Create a habit to begin tracking your daily progress.'}</p></div>
              {!activeHabits.length && <Link className="button button--secondary" to="/habits?new=habit"><Plus size={15} /> Add habit</Link>}
            </div>
          )}
        </Card>

        <div className="dashboard-finance-stack">
          <Card className="dashboard-spending-card">
            <div className="dashboard-finance-heading"><span>This month</span>
              {monthChange === null
                ? <span className="dashboard-comparison">No comparison</span>
                : monthChange === 0
                  ? <span className="dashboard-comparison">No change</span>
                  : <span className={`dashboard-comparison${monthChange < 0 ? ' is-positive' : ' is-warning'}`}>{monthChange < 0 ? <ArrowDownRight size={14} /> : <ArrowUpRight size={14} />} {Math.abs(monthChange).toFixed(0)}% {monthChange < 0 ? 'less' : 'more'}</span>}
            </div>
            <strong className="dashboard-spending-total">{formatINR(totalExpenses)}</strong>
            <span className="dashboard-finance-caption">Total spent · {format(month, 'MMMM')}</span>
            {spendTrendPath ? (
              <svg aria-label={`${format(month, 'MMMM')} daily expense trend`} className="dashboard-sparkline" role="img" viewBox="0 0 180 48">
                <path d={`${spendTrendPath} L180 48 L0 48 Z`} fill="var(--sparkline-fill)" />
                <path d={spendTrendPath} fill="none" stroke="var(--color-brand)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" />
              </svg>
            ) : <p className="dashboard-no-spend">Add an expense to see your monthly trend.</p>}
          </Card>

          <Card className="dashboard-budget-card">
            <div className="dashboard-budget-heading"><div><span>Budget</span><strong>{totalBudget ? formatINR(budgetSpent) : 'Not set'}{totalBudget > 0 && <small> / {formatINR(totalBudget)}</small>}</strong></div>
              {totalBudget > 0 && <span className="dashboard-budget-percent">{budgetUtilization}%</span>}
            </div>
            {totalBudget > 0 ? (
              <>
                <ProgressBar label={`Budget used: ${budgetUtilization}%`} value={budgetUtilization} />
                <span className={`dashboard-budget-status${budgetRemaining < 0 ? ' is-warning' : ''}`}>
                  <Check size={14} /> {budgetRemaining < 0 ? `${formatINR(Math.abs(budgetRemaining))} over budget` : `${formatINR(budgetRemaining)} left`}
                </span>
              </>
            ) : (
              <Link className="dashboard-set-budget" to="/expenses?new=budget"><Plus size={15} /> Set a monthly budget</Link>
            )}
          </Card>
        </div>
      </div>

       <HabitTracker
        activeHabits={activeHabits}
        completions={completionsState.records}
        month={trackerMonth}
        onMonthChange={setTrackerMonth}
        onSetStatus={handleSetHabitStatus}
        savingCompletion={savingCompletion}
      />

      <div className="dashboard-secondary-grid">
        <Card className="dashboard-quick-actions">
          <div className="dashboard-card-heading"><h2>Quick actions</h2></div>
          
          <div className="dashboard-action-grid">
            <Link className="dashboard-action" to="/expenses?new=expense"><span className="dashboard-action-icon is-blue"><Plus size={21} /></span><span>Add expense</span></Link>
            <Link className="dashboard-action" to="/expenses?new=income"><span className="dashboard-action-icon"><WalletCards size={21} /></span><span>Add income</span></Link>
            <Link className="dashboard-action" to="/habits?new=habit"><span className="dashboard-action-icon"><Target size={21} /></span><span>Add habit</span></Link>
            <Link className="dashboard-action" to="/expenses?tab=analytics"><span className="dashboard-action-icon"><ChartNoAxesCombined size={21} /></span><span>Analytics</span></Link>
          </div>
        </Card>

        <Card className="dashboard-recent-card">
          <div className="dashboard-card-heading"><h2>Recent transactions</h2><Link className="dashboard-view-all" to="/expenses?tab=transactions">View all</Link></div>
          {recentTransactions.length ? (
            <div className="table-scroll dashboard-table-scroll">
              <table className="transaction-table dashboard-transaction-table">
                <thead><tr><th>Date</th><th>Transaction</th><th>Type</th><th>Amount</th></tr></thead>
                <tbody>
                  {recentTransactions.map((transaction) => {
                    const isIncome = transaction.type === 'income';
                    return (
                      <tr key={transaction.id}>
                        <td>{transaction.date === todayKey ? 'Today' : format(new Date(`${transaction.date}T00:00:00`), 'MMM d')}</td>
                        <td><strong>{transaction.title}</strong><small>{transaction.detail}</small></td>
                        <td><span className={`transaction-type-pill${isIncome ? ' is-income' : ''}`}>{isIncome ? 'Income' : 'Expense'}</span></td>
                        <td className={isIncome ? 'amount-positive' : 'amount-negative'}>{isIncome ? '+' : '−'}{formatINR(transaction.amountPaise)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <ChartEmpty text="Your saved transactions will appear here." />}
        </Card>
      </div>

      <section aria-labelledby="dashboard-insights-heading" className="dashboard-detail-section">
        <div className="dashboard-section-heading"><h2 id="dashboard-insights-heading">Progress & insights</h2><span>{format(month, 'MMMM yyyy')}</span></div>

      <div className="dashboard-grid dashboard-grid--features">
        <Card className="dashboard-panel dashboard-panel--wide">
          <div className="card-heading">
            <div><h2>Habit completion trend</h2><p>Daily scheduled completion rate</p></div>
            <Link className="text-link" to="/habits">View habits <ArrowUpRight size={14} /></Link>
          </div>
          {monthDates.length ? (
            <div className="chart-wrap">
              <ResponsiveContainer height={220} width="100%">
                <AreaChart data={monthDates}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                  <XAxis dataKey="date" tick={{ fontSize: 9 }} interval="preserveStartEnd" />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 9 }} unit="%" />
                  <ChartTooltip />
                  <Area dataKey="percentage" fill="#A8E6CF" fillOpacity={0.28} name="Completion" stroke="#38A981" type="monotone" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : <ChartEmpty text="Add habits to see completion trends." />}
        </Card>
        <Card className="dashboard-panel">
          <div className="card-heading"><div><h2>Expense breakdown</h2><p>Current month categories</p></div><Link className="text-link" to="/expenses">Expenses <ArrowUpRight size={14} /></Link></div>
          {categoryChart.length ? (
            <div className="chart-wrap">
              <ResponsiveContainer height={210} width="100%">
                <PieChart>
                  <Pie data={categoryChart} dataKey="amount" nameKey="name" cx="50%" cy="50%" innerRadius={45} outerRadius={76}>
                    {categoryChart.map((item) => <Cell fill={item.color} key={item.id} />)}
                  </Pie>
                  <ChartTooltip formatter={(value) => `₹${Number(value).toLocaleString('en-IN')}`} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <ChartEmpty text="No expense data this month." />}
          <div className="legend-list">
            {categoryChart.slice(0, 4).map((item) => <div className="legend-row" key={item.id}><span className="habit-color-dot" style={{ backgroundColor: item.color }} /><span>{item.name}</span><strong>{formatINR(item.amountPaise)}</strong></div>)}
          </div>
        </Card>
        <Card className="dashboard-panel">
          <div className="card-heading"><div><h2>Weekly habit progress</h2><p>Completed scheduled check-ins</p></div></div>
          <div className="weekly-list">
            {weeklyHabitProgress.map((week) => <div className="weekly-item" key={week.label}><span>{week.label}</span><ProgressBar label={`${week.label}: ${week.value}%`} value={week.value} /><strong>{week.value}%</strong></div>)}
          </div>
        </Card>
        <Card className="dashboard-panel">
          <div className="card-heading"><div><h2>Top merchants</h2><p>Current month spending</p></div></div>
          {topMerchants.length ? <div className="ranking-list">{topMerchants.map(([merchant, amount]) => <div className="ranking-row" key={merchant}><span>{merchant}</span><ProgressBar label={`${merchant}: ${formatINR(amount)}`} value={topMerchants[0][1] ? (amount / topMerchants[0][1]) * 100 : 0} /><strong>{formatINR(amount)}</strong></div>)}</div> : <ChartEmpty text="No merchant names recorded this month." />}
        </Card>
        <Card className="dashboard-panel">
          <div className="card-heading"><div><h2>Quick insights</h2><p>Rule-based, from your records</p></div><ChartNoAxesCombined size={17} /></div>
          {insights.length ? (
            <div className="insight-list">
              {insights.map((insight) => <div className="insight-row" key={insight}><span className="insight-dot" />{insight}</div>)}
            </div>
          ) : <ChartEmpty text="Add some records to get your first insights." />}
        </Card>
        <Card className="dashboard-panel">
          <div className="card-heading"><div><h2>Combined insights</h2><p>Habit and finance patterns · last 12 complete weeks</p></div></div>
          {combinedInsights.length ? (
            <div className="insight-list">
              {combinedInsights.map((item) => <div className="combined-insight" key={item.label}><strong>{item.label}</strong><span>Correlation {item.correlation.toFixed(2)} · {item.sampleSize} weeks</span><small>{item.interpretation} This is observational and does not establish cause.</small></div>)}
            </div>
          ) : <ChartEmpty text="No correlations are shown until there are at least 8 valid weekly periods with matching habits and financial records." />}
        </Card>
        <Card className="dashboard-panel dashboard-panel--wide">
          <div className="card-heading"><div><h2>Recent activity</h2><p>Habit check-ins, expenses, and income</p></div><Link className="text-link" to="/expenses">View records <ArrowUpRight size={14} /></Link></div>
          {recentActivity.length ? (
            <div className="activity-list">
              {recentActivity.map((item) => (
                <div className="activity-row" key={item.id}>
                  <span className={`activity-icon activity-icon--${item.type}`}>{item.type === 'habit' ? <Target size={14} /> : item.type === 'income' ? <CircleDollarSign size={14} /> : <ArrowDownUp size={14} />}</span>
                  <div className="activity-copy"><strong>{item.title}</strong><small>{item.detail}</small></div>
                  {item.amountPaise !== undefined && <strong className={item.type === 'income' ? 'amount-positive' : 'amount-negative'}>{formatINR(item.amountPaise)}</strong>}
                  <time>{format(new Date(`${item.date}T00:00:00`), 'MMM d')}</time>
                </div>
              ))}
            </div>
          ) : <ChartEmpty text="Your activity will appear here as you log habits and finances." />}
        </Card>
        <Card className="dashboard-panel dashboard-panel--wide">
          <div className="card-heading"><div><h2>Top habits</h2><p>Sorted by monthly completion rate</p></div><Link className="text-link" to="/habits">All habits <ArrowUpRight size={14} /></Link></div>
          <div className="performance-list">
            {habitAnalytics.performance.slice(0, 5).map((habit) => <div className="performance-row" key={habit.id}><span className="habit-color-dot" style={{ backgroundColor: habit.color }} /><span className="performance-row__name">{habit.name}</span><ProgressBar label={`${habit.name}: ${habit.percentage}%`} value={habit.percentage} /><strong>{habit.percentage}%</strong></div>)}
            {!habitAnalytics.performance.length && <ChartEmpty text="Add habits to see your top routines." />}
          </div>
        </Card>
        <Card className="dashboard-panel dashboard-panel--wide">
          <div className="card-heading"><div><h2>Habits to focus on</h2><p>Lowest monthly completion rates among active habits</p></div><Link className="text-link" to="/habits">Habit analytics <ArrowUpRight size={14} /></Link></div>
          <div className="performance-list">
            {[...habitAnalytics.performance].reverse().slice(0, 5).map((habit) => <div className="performance-row" key={habit.id}><span className="habit-color-dot" style={{ backgroundColor: habit.color }} /><Link className="performance-row__name habit-name-link" to={`/habits/${habit.id}`}>{habit.name}</Link><ProgressBar label={`${habit.name}: ${habit.percentage}%`} value={habit.percentage} /><strong>{habit.percentage}%</strong></div>)}
            {!habitAnalytics.performance.length && <ChartEmpty text="Add habits to see opportunities to improve consistency." />}
          </div>
        </Card>
      </div>
     
      </section>
    </div>
  );
}

function createSparklinePath(values) {
  if (!values.some((value) => value > 0)) return '';
  const maximum = Math.max(...values);
  return values.map((value, index) => {
    const x = values.length > 1 ? (index / (values.length - 1)) * 180 : 90;
    const y = 42 - (value / maximum) * 36;
    return `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' ');
}

function getGreeting(hour) {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function groupHabitWeeks(daily) {
  const groups = new Map();
  daily.filter((item) => item.total > 0).forEach((item) => {
    const current = groups.get(item.week) || { completed: 0, scheduled: 0 };
    current.completed += item.completed;
    current.scheduled += item.total;
    groups.set(item.week, current);
  });
  return [...groups.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([week, values]) => ({
    label: `Week of ${format(new Date(`${week}T00:00:00`), 'MMM d')}`,
    value: values.scheduled ? Math.round((values.completed / values.scheduled) * 100) : 0,
  }));
}

function getInsights({
  categoryList,
  expenses,
  habits,
  completions,
  month,
  budgets,
  savings,
  totalExpenses,
  totalIncome,
  topPayer,
}) {
  const insights = [];
  if (categoryList.length) {
    insights.push(`Highest spending category: ${categoryList[0].name} (${formatINR(categoryList[0].amountPaise)}).`);
  }
  const previousMonth = format(subMonths(month, 1), 'yyyy-MM');
  const previousExpenses = sumPaise(expenses.filter((item) => item.date?.startsWith(previousMonth)));
  if (previousExpenses > 0) {
    const change = ((totalExpenses - previousExpenses) / previousExpenses) * 100;
    if (Math.abs(change) >= 1) {
      insights.push(`Spending ${change > 0 ? 'increased' : 'decreased'} ${Math.abs(change).toFixed(0)}% from last month.`);
    }
  }
  const analytics = getHabitAnalytics(habits, completions, month);
  if (analytics.daily.length) insights.push(`Habit completion is ${analytics.average}% across scheduled days.`);
  if (totalIncome > 0) insights.push(`Savings rate is ${savings.savingsRate.toFixed(1)}% of recorded income.`);
  if (topPayer) insights.push(`Most paid this month: ${topPayer.name} (${formatINR(topPayer.totalPaidPaise)} across ${topPayer.transactions} transactions).`);
  const spent = totalExpenses;
  const overBudget = budgets.find((budget) => !budget.categoryId && spent > budget.amountPaise);
  if (overBudget) {
    insights.push(`Overall budget exceeded by ${formatINR(spent - overBudget.amountPaise)}.`);
  } else if (budgets.length && spent >= budgets.reduce((sum, budget) => sum + budget.amountPaise, 0) * 0.8) {
    insights.push('You have used at least 80% of your combined budget.');
  }
  return insights.slice(0, 5);
}

function ChartEmpty({ text }) {
  return <div className="chart-empty">{text}</div>;
}
