import { addDays, format, startOfWeek, subWeeks } from 'date-fns';
import { getHabitPeriodRate } from '../habits/habitUtils';

function pearsonCorrelation(left, right) {
  const leftAverage = left.reduce((sum, value) => sum + value, 0) / left.length;
  const rightAverage = right.reduce((sum, value) => sum + value, 0) / right.length;
  let numerator = 0;
  let leftVariance = 0;
  let rightVariance = 0;
  for (let index = 0; index < left.length; index += 1) {
    const leftDiff = left[index] - leftAverage;
    const rightDiff = right[index] - rightAverage;
    numerator += leftDiff * rightDiff;
    leftVariance += leftDiff * leftDiff;
    rightVariance += rightDiff * rightDiff;
  }
  const denominator = Math.sqrt(leftVariance * rightVariance);
  return denominator ? numerator / denominator : null;
}

function weeklyPairs(habits, completions, expenses, income, expenseMatcher, valueType, today) {
  if (!habits.length) return [];
  const currentWeek = startOfWeek(today, { weekStartsOn: 1 });
  const lastCompleteWeek = addDays(currentWeek, -1);
  const firstWeek = subWeeks(startOfWeek(lastCompleteWeek, { weekStartsOn: 1 }), 11);
  const pairs = [];
  for (let index = 0; index < 12; index += 1) {
    const start = addDays(firstWeek, index * 7);
    const end = addDays(start, 6);
    const habitRate = getHabitPeriodRate(habits, completions, start, end);
    if (habitRate.scheduled < 4) continue;
    const startKey = format(start, 'yyyy-MM-dd');
    const endKey = format(end, 'yyyy-MM-dd');
    const weeklyExpenses = expenses.filter((item) =>
      item.date >= startKey && item.date <= endKey && expenseMatcher(item),
    );
    const hasFinancialData = valueType === 'no-spend-days'
      ? expenses.some((item) => item.date >= startKey && item.date <= endKey)
      : expenses.some((item) => item.date >= startKey && item.date <= endKey) ||
        income.some((item) => item.date >= startKey && item.date <= endKey);
    if (!hasFinancialData) continue;
    const expensePaise = weeklyExpenses.reduce((sum, item) => sum + (Number(item.amountPaise) || 0), 0);
    let metric = expensePaise;
    if (valueType === 'net-savings') {
      const weeklyIncome = income
        .filter((item) => item.date >= startKey && item.date <= endKey)
        .reduce((sum, item) => sum + (Number(item.amountPaise) || 0), 0);
      metric = weeklyIncome - expensePaise;
    } else if (valueType === 'no-spend-days') {
      const spendDates = new Set(weeklyExpenses.map((item) => item.date));
      metric = Math.max(0, 7 - spendDates.size);
    }
    pairs.push({ habitRate: habitRate.percentage, metric, week: startKey });
  }
  return pairs;
}

function createCorrelation(label, pairs) {
  if (pairs.length < 8) return null;
  const correlation = pearsonCorrelation(
    pairs.map((pair) => pair.habitRate),
    pairs.map((pair) => pair.metric),
  );
  if (correlation === null) return null;
  return {
    label,
    correlation: Math.round(correlation * 100) / 100,
    sampleSize: pairs.length,
    interpretation: Math.abs(correlation) < 0.3 ? 'No notable linear association in this sample.' : 'An association appears in this sample.',
  };
}

export function getHabitFinanceCorrelations(habits, completions, expenses, income = [], today = new Date()) {
  const insights = [];
  const mealHabits = habits.filter((habit) =>
    /meal|cook|prep/i.test(`${habit.name} ${habit.description}`),
  );
  const deliveryPairs = weeklyPairs(
    mealHabits,
    completions,
    expenses,
    income,
    (expense) => /delivery/i.test(`${expense.subcategoryId || ''} ${expense.merchant || ''} ${expense.title || ''}`),
    'expense',
    today,
  );
  const delivery = createCorrelation('Meal-preparation habit completion vs food-delivery spending', deliveryPairs);
  if (delivery) insights.push(delivery);

  const fitnessHabits = habits.filter((habit) =>
    /fitness|health/i.test(habit.category || '') || /gym|workout|fitness/i.test(`${habit.name} ${habit.description}`),
  );
  const fitnessPairs = weeklyPairs(
    fitnessHabits,
    completions,
    expenses,
    income,
    (expense) => expense.categoryId === 'health-fitness' || /gym|fitness/i.test(`${expense.subcategoryId || ''} ${expense.merchant || ''}`),
    'expense',
    today,
  );
  const fitness = createCorrelation('Fitness habit completion vs fitness-related spending', fitnessPairs);
  if (fitness) insights.push(fitness);

  const savingsHabits = habits.filter((habit) =>
    /finance/i.test(habit.category || '') || /saving|save money/i.test(`${habit.name} ${habit.description}`),
  );
  const savingsPairs = weeklyPairs(
    savingsHabits,
    completions,
    expenses,
    income,
    () => true,
    'net-savings',
    today,
  );
  const savingsCorrelation = createCorrelation('Savings-habit completion vs recorded weekly net savings', savingsPairs);
  if (savingsCorrelation) insights.push(savingsCorrelation);

  const noSpendHabits = habits.filter((habit) =>
    /no[- ]spend|spend[- ]free|no shopping/i.test(`${habit.name} ${habit.description}`),
  );
  const noSpendPairs = weeklyPairs(noSpendHabits, completions, expenses, income, () => true, 'no-spend-days', today);
  const noSpend = createCorrelation('No-spend habit completion vs actual no-spending days', noSpendPairs);
  if (noSpend) insights.push(noSpend);
  return insights;
}
