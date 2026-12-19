import { describe, expect, it } from 'vitest';
import { validateBackup } from './financeUtils';
import { accountChange, cardChange, goalChange, walletTotals, unlinkedSavings, validateWalletEdit } from './wallet';

const bank = { id: 'salary', type: 'Salary account', status: 'active', balanceReliable: true, currentBalancePaise: 6000000, reservedPaise: 2000000 };
const other = { ...bank, id: 'other', currentBalancePaise: 2000000, reservedPaise: 1000000 };
const card = { id: 'card', limitPaise: 10000000, outstandingPaise: 2500000 };
const goal = { id: 'goa', savedPaise: 700000, targetPaise: 2000000, allocations: { other: 700000 } };

describe('wallet', () => {
  it('separates spendable funds, credit and net worth, excluding foreign, archived and unconfirmed balances', () => {
    expect(walletTotals([bank, other, { ...bank, currency: 'USD' }, { ...bank, status: 'archived' },
      { ...bank, balanceReliable: false }, { ...bank, type: 'Credit card' }],
    [card, { ...card, currency: 'EUR' }, { ...card, status: 'archived' }])).toMatchObject({
      bank: 8000000, reserved: 3000000, available: 5000000, credit: 7500000, owed: 2500000, net: 5500000,
    });
  });

  it('limits each card separately and includes the full liability', () => {
    expect(walletTotals([], [card, { limitPaise: 100, outstandingPaise: 400 }])).toMatchObject({ credit: 7500000, net: -2500400 });
  });

  it('reserves and releases only against the chosen debit account', () => {
    const added = goalChange(goal, bank, 100000, 'contribution');
    expect(added).toEqual({ savedPaise: 800000, allocations: { other: 700000, salary: 100000 }, reservedPaise: 2100000 });
    const updated = { ...goal, ...added };
    const source = { ...bank, reservedPaise: added.reservedPaise };
    expect(() => goalChange(updated, source, 110000, 'withdrawal')).toThrow(/account/i);
    expect(goalChange(updated, source, 100000, 'withdrawal')).toEqual({ savedPaise: 700000, allocations: goal.allocations, reservedPaise: 2000000 });
    expect(() => goalChange(updated, null, 1, 'withdrawal')).toThrow(/unlinked/i);
  });

  it('can release legacy savings without inventing an account', () => {
    const old = { ...goal, savedPaise: 800000 };
    expect(unlinkedSavings(old)).toBe(100000);
    expect(goalChange(old, null, 100000, 'withdrawal')).toEqual({ savedPaise: 700000, allocations: goal.allocations });
    expect(() => goalChange(old, null, 100, 'contribution')).toThrow(/account/i);
  });

  it('guards the source, the target and the unreserved balance', () => {
    for (const invalid of [{ currency: 'EUR' }, { balanceReliable: false }, { status: 'archived' }, { type: 'Credit card' }]) {
      expect(() => goalChange(goal, { ...bank, ...invalid }, 100, 'contribution')).toThrow();
    }
    expect(() => goalChange(goal, other, 1000001, 'contribution')).toThrow(/available/i);
    expect(() => goalChange(goal, bank, 1300001, 'contribution')).toThrow(/target/i);
    expect(() => goalChange({ ...goal, status: 'archived' }, bank, 1, 'contribution')).toThrow();
  });

  it('protects reserves on spending, corrections and archival', () => {
    expect(accountChange(bank, -4000000)).toBe(2000000);
    expect(() => accountChange(bank, -4000001)).toThrow(/goal/i);
    expect(() => cardChange(card, 7500001)).toThrow(/credit/i);
    expect(() => validateWalletEdit('accounts', bank, { status: 'archived' })).toThrow(/release/i);
    expect(() => validateWalletEdit('savingsGoals', goal, { status: 'archived' })).toThrow(/release/i);
    expect(() => validateWalletEdit('accounts', bank, { currentBalancePaise: 1 })).toThrow(/release/i);
    expect(() => validateWalletEdit('savingsGoals', goal, { targetPaise: 1 })).toThrow(/saved/i);
  });

  it('checks the merged reservation ledger when restoring a backup', () => {
    const backup = { schemaVersion: 1, collections: { savingsGoals: [goal], accounts: [{ ...other, reservedPaise: 700000 }] } };
    expect(validateBackup(backup).collections.savingsGoals).toHaveLength(1);
    expect(() => validateBackup(backup, { accounts: [other] })).toThrow(/reserv/i);
    backup.collections.accounts = [];
    expect(() => validateBackup(backup)).toThrow(/account/i);
  });
});
