import { describe, expect, it } from 'vitest';
import { toDateKey } from '../shared/dateUtils';
import { getHabitFinanceCorrelations } from './correlationUtils';

describe('habit and finance correlation insights', () => {
  it('does not report correlations with insufficient history', () => {
    const insights = getHabitFinanceCorrelations(
      [{ id: 'cook', name: 'Meal prep', category: 'Health', status: 'active', startDate: '2026-01-01', scheduleType: 'daily' }],
      [],
      [],
      [],
      new Date(2026, 9, 30),
    );
    expect(insights).toEqual([]);
  });

  it('requires sufficient variation and reports only a descriptive association', () => {
    const today = new Date(2026, 9, 30, 12);
    const habit = { id: 'cook', name: 'Meal preparation', category: 'Health', status: 'active', startDate: '2026-06-01', scheduleType: 'daily' };
    const completions = [];
    const expenses = [];
    for (let week = 0; week < 12; week += 1) {
      const monday = new Date(2026, 7, 3 + week * 7);
      for (let day = 0; day < 5; day += 1) {
        const date = new Date(monday);
        date.setDate(monday.getDate() + day);
        const key = toDateKey(date);
        if (week % 2 === 0) completions.push({ habitId: 'cook', date: key });
        expenses.push({
          id: `${week}-${day}`,
          date: key,
          amountPaise: week % 2 === 0 ? 10000 : 1000,
          subcategoryId: 'food-delivery',
          title: 'Food',
        });
      }
    }
    const insights = getHabitFinanceCorrelations([habit], completions, expenses, [], today);
    expect(insights).toHaveLength(1);
    expect(insights[0]).toMatchObject({
      label: 'Meal-preparation habit completion vs food-delivery spending',
      sampleSize: 12,
      interpretation: 'An association appears in this sample.',
    });
  });
});
