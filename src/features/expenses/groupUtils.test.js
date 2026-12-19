import { describe, expect, it } from 'vitest';
import {
  buildExpenseShares,
  calculateOutstandingSettlement,
  calculateSettlementBalances,
  getKnownGroupShares,
  getPayerAnalytics,
  getSettlementTransactions,
  splitAmountByPercentages,
  validateParticipants,
} from './groupUtils';

describe('group expense calculations', () => {
  it('splits equal shares over members and tracks unidentified attendee shares', () => {
    expect(buildExpenseShares(240000, 'equal', [{ personId: 'me' }, { personId: 'a' }, { personId: 'b' }], 4)).toEqual({
      participantShares: [
        { personId: 'me', amountPaise: 60000 },
        { personId: 'a', amountPaise: 60000 },
        { personId: 'b', amountPaise: 60000 },
      ],
      unidentifiedAttendees: 1,
      unidentifiedSharePaise: 60000,
      unidentifiedSharePercentage: 25,
    });
  });

  it('handles very large member counts without allocating an array per attendee', () => {
    const split = buildExpenseShares(1001, 'equal', [{ personId: 'known' }], 1000000000);
    expect(split.participantShares).toEqual([{ personId: 'known', amountPaise: 1 }]);
    expect(split.unidentifiedAttendees).toBe(999999999);
    expect(split.unidentifiedSharePaise).toBe(1000);
  });

  it('validates participant count and prevents duplicate identities', () => {
    expect(validateParticipants(3, [{ personId: 'a' }])).toMatchObject({
      participantsKnown: 1,
      unidentifiedAttendees: 2,
      sharesKnown: false,
    });
    expect(() => validateParticipants(1, [{ personId: 'a' }, { personId: 'b' }])).toThrow('Selected participants cannot exceed');
    expect(() => buildExpenseShares(100, 'custom', [{ personId: 'a', amountPaise: 50 }, { personId: 'a', amountPaise: 50 }], 2)).toThrow('A participant can only be selected once.');
  });

  it('validates custom amounts against the amount due and leaves unknown share explicit', () => {
    expect(buildExpenseShares(1001, 'custom', [
      { personId: 'a', amountPaise: 500 },
      { personId: 'b', amountPaise: 300 },
    ], 3)).toMatchObject({
      unidentifiedAttendees: 1,
      unidentifiedSharePaise: 201,
    });
    expect(() => buildExpenseShares(1000, 'custom', [
      { personId: 'a', amountPaise: 500 },
      { personId: 'b', amountPaise: 400 },
    ], 2)).toThrow('Custom shares must add up');
  });

  it('keeps shares fully unassigned when no historical participant identities were recorded', () => {
    expect(buildExpenseShares(1001, 'equal', [], 3)).toMatchObject({
      participantShares: [],
      unidentifiedAttendees: 3,
      unidentifiedSharePaise: 1001,
    });
    expect(getKnownGroupShares([
      { id: 'personal', membersPresent: 1, participants: [{ personId: 'me' }], participantShares: [{ personId: 'me', amountPaise: 500 }] },
      { id: 'group', membersPresent: 2, participants: [{ personId: 'me' }, { personId: 'alex' }], participantShares: [{ personId: 'me', amountPaise: 500 }, { personId: 'alex', amountPaise: 500 }] },
    ])).toHaveLength(2);
  });

  it('allocates percentage remainder paise deterministically', () => {
    expect(splitAmountByPercentages(101, [
      { personId: 'a', percentage: 33.33 },
      { personId: 'b', percentage: 33.33 },
      { personId: 'c', percentage: 33.34 },
    ]).map((share) => share.amountPaise)).toEqual([34, 33, 34]);
    expect(buildExpenseShares(101, 'percentage', [
      { personId: 'a', percentage: 33.33 },
      { personId: 'b', percentage: 33.33 },
    ], 3).unidentifiedSharePaise).toBe(34);
    expect(() => splitAmountByPercentages(100, [
      { personId: 'a', percentage: 40 },
      { personId: 'b', percentage: 50 },
    ])).toThrow('exactly 100%');
  });

  it('separates payer totals from known participant shares', () => {
    const payerStats = getPayerAnalytics([
      { id: '1', amountPaise: 900, date: '2026-01-01', paidByPersonId: 'me', categoryId: 'food' },
      { id: '2', amountPaise: 300, date: '2026-01-02', paidByPersonId: 'other', categoryId: 'food' },
    ], [{ id: 'me', name: 'Me' }, { id: 'other', name: 'Alex' }]);
    expect(payerStats[0]).toMatchObject({ name: 'Me', totalPaidPaise: 900, transactions: 1, averagePaise: 900 });
  });

  it('calculates only explicit, fully identified balances and tracks partial settlement', () => {
    const people = [{ id: 'me' }, { id: 'alex' }];
    const expenses = [{
      amountPaise: 1000,
      membersPresent: 2,
      paidByPersonId: 'me',
      participantShares: [{ personId: 'me', amountPaise: 500 }, { personId: 'alex', amountPaise: 500 }],
      unidentifiedAttendees: 0,
    }];
    expect(calculateSettlementBalances(expenses, people, 'me')).toMatchObject([
      { fromPersonId: 'alex', toPersonId: 'me', amountPaise: 500 },
    ]);
    expect(calculateSettlementBalances([{ ...expenses[0], unidentifiedAttendees: 1 }], people, 'me')).toEqual([]);
    expect(calculateOutstandingSettlement({ amountPaise: 1000, settledPaise: 350 })).toEqual({
      amountPaise: 1000,
      settledPaise: 350,
      outstandingPaise: 650,
    });
  });

  it('lists signed transactions that reconcile to a person’s net balance', () => {
    const people = [{ id: 'me' }, { id: 'alex' }];
    const expenses = [
      {
        id: 'lunch',
        title: 'Lunch',
        date: '2026-01-01',
        amountPaise: 1000,
        membersPresent: 2,
        paidByPersonId: 'me',
        participantShares: [{ personId: 'me', amountPaise: 500 }, { personId: 'alex', amountPaise: 500 }],
      },
      {
        id: 'coffee',
        title: 'Coffee',
        date: '2026-01-02',
        amountPaise: 400,
        membersPresent: 2,
        paidByPersonId: 'alex',
        participantShares: [{ personId: 'me', amountPaise: 200 }, { personId: 'alex', amountPaise: 200 }],
      },
    ];
    const transactions = getSettlementTransactions(expenses, people, 'alex', 'me');
    expect(transactions.map((transaction) => transaction.amountPaise)).toEqual([-200, 500]);
    expect(transactions.reduce((sum, transaction) => sum + transaction.amountPaise, 0)).toBe(
      calculateSettlementBalances(expenses, people, 'me')[0].amountPaise,
    );
  });
});
