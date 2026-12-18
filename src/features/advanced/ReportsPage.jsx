import { useMemo, useState } from 'react';
import { endOfMonth, endOfYear, format, startOfMonth, startOfYear } from 'date-fns';
import { Download, FileText } from 'lucide-react';
import { Card, EmptyState, MetricCard, PageHeader } from '../../components/ui';
import { useFirestoreCollections } from '../../hooks/useFirestoreCollections';
import { getHabitAnalytics } from '../habits/habitUtils';
import { formatINR } from '../expenses/money';
import { BACKUP_COLLECTIONS, createBackup, recordsToCsv } from './financeUtils';
import { downloadFile } from './exportUtils';
import { getCalendarDateKey, getCalendarToday } from '../shared/dateUtils';

const reportCollections = BACKUP_COLLECTIONS;

export function ReportsPage() {
  const data = useFirestoreCollections(reportCollections);
  const [period, setPeriod] = useState('month');
  const [date, setDate] = useState(() => getCalendarToday());
  const collections = data.records;
  const selectedStart = period === 'month' ? startOfMonth(date) : startOfYear(date);
  const selectedEnd = period === 'month' ? endOfMonth(date) : endOfYear(date);
  const start = format(selectedStart, 'yyyy-MM-dd');
  const end = format(selectedEnd, 'yyyy-MM-dd');
  const expenses = (collections.expenses || []).filter((item) => item.date >= start && item.date <= end);
  const income = (collections.income || []).filter((item) => item.date >= start && item.date <= end);
  const totalExpenses = expenses.reduce((sum, item) => sum + (Number(item.amountPaise) || 0), 0);
  const totalIncome = income.reduce((sum, item) => sum + (Number(item.amountPaise) || 0), 0);
  const habits = useMemo(() => collections.habits || [], [collections.habits]);
  const completions = useMemo(() => collections.completions || [], [collections.completions]);
  const habitReport = useMemo(() => getHabitAnalytics(habits, completions, date), [habits, completions, date]);
  const byCategory = Object.entries(expenses.reduce((totals, item) => {
    const key = item.categoryId || 'other';
    totals[key] = (totals[key] || 0) + (Number(item.amountPaise) || 0);
    return totals;
  }, {})).sort((left, right) => right[1] - left[1]);
  const byAccount = Object.entries(expenses.reduce((totals, item) => {
    const key = item.accountId || 'Unlinked';
    totals[key] = (totals[key] || 0) + (Number(item.amountPaise) || 0);
    return totals;
  }, {})).sort((left, right) => right[1] - left[1]);
  const byPayer = Object.entries(expenses.reduce((totals, item) => {
    const key = item.paidByPersonId || 'Unrecorded';
    const payer = totals[key] || { amount: 0, count: 0 };
    payer.amount += Number(item.amountPaise) || 0;
    payer.count += 1;
    totals[key] = payer;
    return totals;
  }, {})).sort((left, right) => right[1].amount - left[1].amount);
  const yearMonths = period === 'year'
    ? Array.from({ length: 12 }, (_, index) => {
      const monthDate = new Date(selectedStart.getFullYear(), index, 1);
      const key = format(monthDate, 'yyyy-MM');
      return {
        key,
        label: format(monthDate, 'MMM'),
        expenses: (collections.expenses || []).filter((item) => item.date?.startsWith(key)).reduce((sum, item) => sum + (Number(item.amountPaise) || 0), 0),
        income: (collections.income || []).filter((item) => item.date?.startsWith(key)).reduce((sum, item) => sum + (Number(item.amountPaise) || 0), 0),
      };
    })
    : [];
  const highestExpense = expenses.reduce((highest, item) =>
    (Number(item.amountPaise) || 0) > (Number(highest?.amountPaise) || 0) ? item : highest, null);
  const averageExpense = expenses.length ? Math.round(totalExpenses / expenses.length) : 0;

  function exportFinancialCsv() {
    const rows = [...expenses, ...income].map((item) => ({
      ...item,
      recordType: income.includes(item) ? 'income' : 'expense',
      amount: ((Number(item.amountPaise) || 0) / 100).toFixed(2),
    }));
    downloadFile(`myorbit-financial-report-${format(date, period === 'month' ? 'yyyy-MM' : 'yyyy')}.csv`,
      recordsToCsv(rows, [
        { key: 'id', label: 'Record ID' },
        { key: 'recordType', label: 'Type' },
        { key: 'date', label: 'Date' },
        { key: 'title', label: 'Title' },
        { key: 'amount', label: 'Amount' },
        { key: 'categoryId', label: 'Category ID' },
        { key: 'accountId', label: 'Account ID' },
        { key: 'paidByPersonId', label: 'Payer ID' },
      ]), 'text/csv;charset=utf-8');
  }

  function exportHabitCsv() {
    const rows = habitReport.performance.map((habit) => ({
      id: habit.id,
      name: habit.name,
      completed: habit.completed,
      scheduled: habit.eligibleDays,
      completionRate: `${habit.percentage}%`,
      currentStreak: habit.currentStreak,
      longestStreak: habit.longestStreak,
      goalReached: habit.goalReached,
    }));
    downloadFile(`myorbit-habit-report-${format(date, period === 'month' ? 'yyyy-MM' : 'yyyy')}.csv`,
      recordsToCsv(rows, Object.keys(rows[0] || {}).map((key) => ({ key, label: key })),), 'text/csv;charset=utf-8');
  }

  function exportJson() {
    downloadFile(`myorbit-backup-${getCalendarDateKey()}.json`,
      JSON.stringify(createBackup(collections), null, 2), 'application/json');
  }

  return <>
    <PageHeader action={<button className="button button--secondary" disabled={data.loading} onClick={exportJson} type="button"><Download size={15} /> JSON backup</button>} description="Reports summarize saved records. Projections and estimated values are not included as actual transactions." title="Reports" />
    {data.errors && Object.values(data.errors).filter(Boolean).map((error) => <p className="inline-error" key={error}>{error}</p>)}
    <div className="section-toolbar">
      <label className="field"><span className="field__label">Report period</span><select className="input" onChange={(event) => setPeriod(event.target.value)} value={period}><option value="month">Monthly</option><option value="year">Annual</option></select></label>
      <label className="field"><span className="field__label">Month</span><input className="input" onChange={(event) => setDate(new Date(`${event.target.value}-01T00:00:00`))} type={period === 'month' ? 'month' : 'number'} value={period === 'month' ? format(date, 'yyyy-MM') : format(date, 'yyyy')} /></label>
      <button className="button button--secondary" onClick={exportFinancialCsv} type="button"><Download size={14} /> Financial CSV</button>
      <button className="button button--secondary" onClick={exportHabitCsv} type="button"><Download size={14} /> Habit CSV</button>
    </div>
    {data.loading ? <Card className="feature-empty-card"><div className="loading-inline">Loading report data…</div></Card> : <>
      <div className="metric-grid metric-grid--three"><MetricCard icon={FileText} label={period === 'month' ? 'Expenses' : 'Annual expenses'} value={formatINR(totalExpenses)} tone="peach" /><MetricCard icon={FileText} label={period === 'month' ? 'Income' : 'Annual income'} value={formatINR(totalIncome)} tone="mint" /><MetricCard icon={FileText} label="Net savings" value={formatINR(totalIncome - totalExpenses)} tone="lavender" /></div>
      <div className="data-grid data-grid--two">
        <Card className="data-card"><h2>Category-wise spending</h2>{byCategory.length ? byCategory.map(([key, amount]) => <div className="person-expense-row" key={key}><span>{(collections.categories || []).find((item) => item.id === key)?.name || key}</span><strong>{formatINR(amount)}</strong></div>) : <EmptyState description="No expense records in this period." icon={FileText} title="No category data" />}</Card>
        <Card className="data-card"><h2>Account-wise spending</h2>{byAccount.length ? byAccount.map(([key, amount]) => <div className="person-expense-row" key={key}><span>{(collections.accounts || []).find((item) => item.id === key)?.name || key}</span><strong>{formatINR(amount)}</strong></div>) : <EmptyState description="No linked account expenses in this period." icon={FileText} title="No account data" />}</Card>
        <Card className="data-card"><h2>Payer-wise group expenses</h2>{byPayer.length ? byPayer.map(([key, values]) => <div className="person-expense-row" key={key}><span>{(collections.people || []).find((item) => item.id === key)?.name || key} · {values.count} transaction(s)</span><strong>{formatINR(values.amount)}</strong></div>) : <EmptyState description="No payer records in this period." icon={FileText} title="No payer data" />}</Card>
        <Card className="data-card"><h2>Habit completion report</h2>{habitReport.performance.length ? habitReport.performance.map((habit) => <div className="person-expense-row" key={habit.id}><span>{habit.name} · {habit.currentStreak} current / {habit.longestStreak} longest streak</span><strong>{habit.completed}/{habit.eligibleDays} · {habit.percentage}%</strong></div>) : <EmptyState description="No habits available for this period." icon={FileText} title="No habit data" />}</Card>
        <Card className="data-card"><h2>Budget utilization by month</h2>{(collections.budgets || []).filter((item) => period === 'month' ? item.month === format(date, 'yyyy-MM') : item.month?.startsWith(format(date, 'yyyy'))).map((budget) => {
          const budgetExpenses = (collections.expenses || []).filter((item) => item.date?.startsWith(budget.month) && (!budget.categoryId || item.categoryId === budget.categoryId));
          const spent = budgetExpenses.reduce((sum, item) => sum + (Number(item.amountPaise) || 0), 0);
          return <div className="person-expense-row" key={budget.id}><span>{budget.name} · {formatINR(spent)} / {formatINR(budget.amountPaise)}</span><strong>{budget.amountPaise ? Math.round(spent / budget.amountPaise * 100) : 0}%</strong></div>;
        })}</Card>
      </div>
      <Card className="data-card"><h2>Transaction highlights</h2><p>Average transaction: {formatINR(averageExpense)}</p><p>Highest expense: {highestExpense ? `${highestExpense.title} · ${formatINR(highestExpense.amountPaise)}` : 'No expenses in this period.'}</p><p>Credit-card purchases: {formatINR(expenses.filter((item) => item.creditCardId).reduce((sum, item) => sum + (Number(item.amountPaise) || 0), 0))}</p><p>Active subscription monthly equivalent: {formatINR((collections.subscriptions || []).filter((item) => item.status === 'active').reduce((sum, item) => sum + item.amountPaise / ({ weekly: 52 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 }[item.frequency] || 1), 0))}</p></Card>
      {period === 'year' && <Card className="data-card"><h2>Monthly comparison</h2>{yearMonths.map((month) => <div className="person-expense-row" key={month.key}><span>{month.label} · expenses {formatINR(month.expenses)} · income {formatINR(month.income)}</span><strong>{formatINR(month.income - month.expenses)} net</strong></div>)}</Card>}
    </>}
  </>;
}
