import { endOfMonth, format, startOfMonth } from 'date-fns';
import { toDateKey } from '../shared/dateUtils';

export function calculateSavings(incomePaise, expensePaise) {
  const netSavings = incomePaise - expensePaise;
  return {
    netSavings,
    savingsRate: incomePaise > 0 ? (netSavings / incomePaise) * 100 : 0,
  };
}

export function calculateDailyAverage(expenses, now = new Date()) {
  const elapsedDays = Math.max(1, now.getDate());
  const total = expenses.reduce((sum, expense) => sum + expense.amountPaise, 0);
  return Math.round(total / elapsedDays);
}

export function calculateBudgetProgress(budgetPaise, spentPaise) {
  const remainingPaise = budgetPaise - spentPaise;
  return {
    budgetPaise,
    spentPaise,
    remainingPaise,
    utilization:
      budgetPaise > 0 ? Math.round((spentPaise / budgetPaise) * 100) : 0,
    overspent: remainingPaise < 0,
  };
}

export function calculatePercentageChange(current, previous) {
  if (!previous) return current ? null : 0;
  return ((current - previous) / Math.abs(previous)) * 100;
}

export function calculateBudgetProjection(spentPaise, elapsedDays, totalDays) {
  const daysElapsed = Math.min(totalDays, Math.max(0, elapsedDays));
  if (!Number.isInteger(spentPaise) || spentPaise < 0) {
    throw new Error('Spent amount must be non-negative paise.');
  }
  if (!Number.isInteger(totalDays) || totalDays < 1) {
    throw new Error('Total days must be a positive whole number.');
  }
  return {
    projectedPaise: daysElapsed ? Math.round((spentPaise / daysElapsed) * totalDays) : 0,
    isEstimate: true,
    daysElapsed,
    totalDays,
  };
}

export function summarizeByPeriod(records, periodKey, field = 'amountPaise') {
  return records.reduce((summary, record) => {
    const key = record.date?.slice(0, periodKey === 'month' ? 7 : 4);
    if (!key) return summary;
    summary[key] = (summary[key] || 0) + (Number(record[field]) || 0);
    return summary;
  }, {});
}

export function getFinancialPeriodSummary(expenses, income, fromDate, toDate) {
  const expenseRecords = expenses.filter((record) =>
    (!fromDate || record.date >= fromDate) && (!toDate || record.date <= toDate),
  );
  const incomeRecords = income.filter((record) =>
    (!fromDate || record.date >= fromDate) && (!toDate || record.date <= toDate),
  );
  const expensePaise = expenseRecords.reduce((sum, record) => sum + (Number(record.amountPaise) || 0), 0);
  const incomePaise = incomeRecords.reduce((sum, record) => sum + (Number(record.amountPaise) || 0), 0);
  const dailyTotals = expenseRecords.reduce((totals, expense) => {
    totals[expense.date] = (totals[expense.date] || 0) + (Number(expense.amountPaise) || 0);
    return totals;
  }, {});
  const categoryTotals = expenseRecords.reduce((totals, expense) => {
    const key = expense.categoryId || 'other';
    totals[key] = (totals[key] || 0) + (Number(expense.amountPaise) || 0);
    return totals;
  }, {});
  const merchants = expenseRecords.reduce((totals, expense) => {
    const key = expense.merchant?.trim();
    if (key) totals[key] = (totals[key] || 0) + (Number(expense.amountPaise) || 0);
    return totals;
  }, {});
  const sortedByAmount = (value) => Object.entries(value).sort((left, right) => right[1] - left[1]);
  return {
    expensePaise,
    incomePaise,
    netSavingsPaise: incomePaise - expensePaise,
    savingsRate: incomePaise > 0 ? ((incomePaise - expensePaise) / incomePaise) * 100 : 0,
    transactionCount: expenseRecords.length,
    averageTransactionPaise: expenseRecords.length ? Math.round(expensePaise / expenseRecords.length) : 0,
    averageDailyPaise: Object.keys(dailyTotals).length ? Math.round(expensePaise / Object.keys(dailyTotals).length) : 0,
    highestSpendingDay: sortedByAmount(dailyTotals)[0] || null,
    highestCategory: sortedByAmount(categoryTotals)[0] || null,
    topMerchants: sortedByAmount(merchants).slice(0, 5),
    categoryTotals,
    dailyTotals,
  };
}

export function filterMonthRecords(records, month, dateField = 'date') {
  const monthString = format(month, 'yyyy-MM');
  return records.filter((record) => record[dateField]?.startsWith(monthString));
}

export function getMonthDatesRange(date) {
  return {
    startDate: toDateKey(startOfMonth(date)),
    endDate: toDateKey(endOfMonth(date)),
  };
}
