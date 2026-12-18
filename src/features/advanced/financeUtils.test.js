import { describe, expect, it } from 'vitest';
import { Timestamp } from 'firebase/firestore';
import {
  calculateAccountBalance,
  calculateCreditUtilization,
  calculateGoalProgress,
  calculateSubscriptionCost,
  addRecurrenceInterval,
  createBackup,
  listDueOccurrences,
  recordsToCsv,
  validateBackup,
} from './financeUtils';

describe('advanced finance calculations and data tools', () => {
  it('calculates recorded account activity only from the reconciliation date', () => {
    expect(calculateAccountBalance(
      { id: 'savings', openingBalancePaise: 10000, balanceAsOf: '2026-01-01' },
      [
        { accountId: 'savings', date: '2025-12-31', direction: 'credit', amountPaise: 5000 },
        { accountId: 'savings', date: '2026-01-03', direction: 'credit', amountPaise: 2500 },
        { accountId: 'savings', date: '2026-01-05', direction: 'debit', amountPaise: 500 },
      ],
    )).toBe(12000);
  });

  it('calculates credit utilization, subscription equivalents, and goal estimates safely', () => {
    expect(calculateCreditUtilization(2500, 10000)).toBe(25);
    expect(calculateCreditUtilization(12000, 10000)).toBe(120);
    expect(calculateCreditUtilization(10, 0)).toBe(0);
    expect(calculateSubscriptionCost(12000, 'yearly')).toEqual({ monthlyPaise: 1000, annualPaise: 12000 });
    expect(calculateSubscriptionCost(500, 'weekly')).toEqual({ monthlyPaise: 2167, annualPaise: 26000 });
    expect(calculateGoalProgress({ targetPaise: 10000, savedPaise: 3500, monthlyContributionPaise: 2000 })).toMatchObject({
      remainingPaise: 6500,
      progress: 35,
      estimatedCompletionMonths: 4,
    });
  });

  it('generates stable non-duplicate recurring occurrences and respects end dates', () => {
    const template = { id: 'rent', startDate: '2026-01-01', nextDueDate: '2026-01-31', frequency: 'monthly', endDate: '2026-03-31' };
    const existing = new Set(['rent_2026-01-31']);
    expect(listDueOccurrences(template, new Date('2026-03-31T12:00:00'), existing).map((item) => item.date))
      .toEqual(['2026-02-28', '2026-03-31']);
  });

  it('preserves end-of-month recurrence anchors across short months and leap years', () => {
    expect(addRecurrenceInterval('2026-01-31', 'monthly', 31)).toBe('2026-02-28');
    expect(addRecurrenceInterval('2026-02-28', 'monthly', 31)).toBe('2026-03-31');
    expect(addRecurrenceInterval('2024-02-29', 'yearly', 29)).toBe('2025-02-28');
    expect(addRecurrenceInterval('2025-02-28', 'yearly', 29)).toBe('2026-02-28');
  });

  it('backs up version metadata and restores Firestore timestamps', () => {
    const timestamp = Timestamp.fromDate(new Date('2026-01-02T03:04:05Z'));
    const backup = createBackup({
      habits: [{ id: 'h1', archivedAt: timestamp }],
      accounts: [{ id: 'cash' }, { id: 'savings' }],
      creditCards: [{ id: 'card' }],
      transfers: [{ id: 'transfer', fromAccountId: 'cash', toAccountId: 'savings' }],
      accountTransactions: [{ id: 'transfer_out', accountId: 'cash', transferId: 'transfer', direction: 'debit', amountPaise: 100 }],
      creditCardPayments: [{ id: 'payment1', cardId: 'card', accountId: 'cash', amountPaise: 100 }],
    }, new Date('2026-01-03T00:00:00Z'), { inApp: true, browser: false });
    expect(backup).toMatchObject({ schemaVersion: 1, dataVersion: 1, exportedAt: '2026-01-03T00:00:00.000Z' });
    const restored = validateBackup(backup);
    expect(restored.collections.habits[0].archivedAt).toBeInstanceOf(Timestamp);
    expect(restored.collections.habits[0].archivedAt.toMillis()).toBe(timestamp.toMillis());
    expect(restored.collections.accountTransactions).toHaveLength(1);
    expect(restored.collections.creditCardPayments).toHaveLength(1);
    expect(restored.preferences).toEqual({ inApp: true, browser: false });
  });

  it('rejects invalid references and duplicate IDs, and leaves conflicts out of merge imports', () => {
    const backup = {
      schemaVersion: 1,
      collections: {
        people: [{ id: 'me' }, { id: 'current-user' }],
        accounts: [{ id: 'cash' }],
        expenses: [
          { id: 'existing', paidByPersonId: 'current-user', accountId: 'cash' },
          { id: 'new', paidByPersonId: 'current-user', accountId: 'cash' },
        ],
      },
    };
    const preview = validateBackup(backup, { expenses: [{ id: 'existing' }] });
    expect(preview.collections.expenses.map((item) => item.id)).toEqual(['new']);
    expect(preview.conflicts).toEqual([{ collection: 'expenses', id: 'existing' }]);
    expect(() => validateBackup({
      schemaVersion: 1,
      collections: { expenses: [{ id: 'bad', paidByPersonId: 'missing' }] },
    })).toThrow(/missing payer/);
    expect(() => validateBackup({
      schemaVersion: 1,
      collections: { habits: [{ id: 'same' }, { id: 'same' }] },
    })).toThrow(/Duplicate ID/);
    expect(() => validateBackup({
      schemaVersion: 1,
      collections: { expenses: [{ id: 'bad', amountPaise: 1.5 }] },
    })).toThrow(/invalid amountPaise/);
    expect(() => validateBackup({
      schemaVersion: 1,
      collections: {
        accounts: [{ id: 'cash', currency: 'USD' }],
        expenses: [{ id: 'foreign', accountId: 'cash' }],
      },
    })).toThrow(/non-INR account/);
    expect(() => validateBackup({
      schemaVersion: 1,
      collections: {
        people: [{ id: 'friend' }],
        accounts: [{ id: 'cash' }],
        expenses: [{ id: 'external-payer', paidByPersonId: 'friend', accountId: 'cash' }],
      },
    })).toThrow(/external payer/);
    expect(() => validateBackup({
      schemaVersion: 1,
      collections: { habits: [{ id: 'folder/record' }] },
    })).toThrow(/non-empty ID/);
  });

  it('quotes CSV and neutralizes spreadsheet formulas', () => {
    expect(recordsToCsv([{ name: '=2+2', memo: 'hello, "world"' }], [
      { key: 'name', label: 'Name' },
      { key: 'memo', label: 'Memo' },
    ])).toBe('Name,Memo\r\n\'=2+2,"hello, ""world"""');
  });
});
