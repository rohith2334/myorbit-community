import { describe, expect, it } from 'vitest';
import {
  calculateBudgetProjection,
  calculatePercentageChange,
  getFinancialPeriodSummary,
} from './financeUtils';

describe('financial analytics calculations', () => {
  it('handles zero denominators without infinite percentages', () => {
    expect(calculatePercentageChange(100, 0)).toBeNull();
    expect(calculatePercentageChange(0, 0)).toBe(0);
    expect(calculatePercentageChange(150, 100)).toBe(50);
    expect(calculatePercentageChange(50, 100)).toBe(-50);
  });

  it('projects month-end spend from elapsed days as an explicit estimate', () => {
    expect(calculateBudgetProjection(3000, 10, 30)).toEqual({
      projectedPaise: 9000,
      isEstimate: true,
      daysElapsed: 10,
      totalDays: 30,
    });
    expect(calculateBudgetProjection(3000, 0, 30).projectedPaise).toBe(0);
    expect(() => calculateBudgetProjection(-1, 2, 30)).toThrow('Spent amount must be non-negative');
  });

  it('summarizes empty data and returns monthly financial highlights', () => {
    expect(getFinancialPeriodSummary([], [], '', '')).toMatchObject({
      expensePaise: 0,
      incomePaise: 0,
      netSavingsPaise: 0,
      savingsRate: 0,
      highestSpendingDay: null,
      highestCategory: null,
    });
    const summary = getFinancialPeriodSummary([
      { date: '2026-02-01', amountPaise: 1200, categoryId: 'food', merchant: 'Cafe' },
      { date: '2026-02-01', amountPaise: 800, categoryId: 'food', merchant: 'Cafe' },
      { date: '2026-02-02', amountPaise: 3000, categoryId: 'travel', merchant: 'Cab' },
    ], [{ date: '2026-02-03', amountPaise: 10000 }], '2026-02-01', '2026-02-28');
    expect(summary).toMatchObject({
      expensePaise: 5000,
      incomePaise: 10000,
      netSavingsPaise: 5000,
      transactionCount: 3,
      averageTransactionPaise: 1667,
      highestSpendingDay: ['2026-02-02', 3000],
      highestCategory: ['travel', 3000],
      topMerchants: [['Cab', 3000], ['Cafe', 2000]],
    });
  });
});
