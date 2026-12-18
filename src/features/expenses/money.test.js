import { describe, expect, it } from 'vitest';
import {
  calculatePerPersonAmount,
  paiseToRupees,
  rupeesToPaise,
  splitAmountEqually,
} from './money';
import {
  calculateBudgetProgress,
  calculateDailyAverage,
  calculateSavings,
} from './financeUtils';

describe('finance calculations', () => {
  it('converts rupees and paise without losing decimal precision', () => {
    expect(rupeesToPaise('123.45')).toBe(12345);
    expect(paiseToRupees(12345)).toBe(123.45);
    expect(() => rupeesToPaise('12.345')).toThrow('Enter an amount with at most two decimal places.');
    expect(() => rupeesToPaise('90071992547410')).toThrow('Amount is too large to represent safely.');
  });

  it('splits a total exactly and allocates remainder paise deterministically', () => {
    expect(splitAmountEqually(100, 3)).toEqual([34, 33, 33]);
    expect(calculatePerPersonAmount(100, 3)).toBe(34);
    expect(splitAmountEqually(0, 2)).toEqual([0, 0]);
  });

  it('calculates savings, daily average, and budget overage in paise', () => {
    expect(calculateSavings(10000, 7250)).toMatchObject({ netSavings: 2750 });
    expect(calculateSavings(10000, 7250).savingsRate).toBeCloseTo(27.5);
    expect(calculateDailyAverage([{ amountPaise: 1000 }, { amountPaise: 2000 }], new Date(2026, 0, 3))).toBe(1000);
    expect(calculateBudgetProgress(5000, 5500)).toMatchObject({
      remainingPaise: -500,
      utilization: 110,
      overspent: true,
    });
  });
});
