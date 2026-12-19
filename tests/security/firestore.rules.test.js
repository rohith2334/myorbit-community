import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, collection, getDocs } from 'firebase/firestore';
import { importBackupRecords, recordGoalContribution, updateWalletRecord } from '../../src/features/advanced/advancedService';
import { saveExpense } from '../../src/features/expenses/expensesService';
import { applyWalletPin } from '../../src/features/advanced/walletPin';

let walletDb;
vi.mock('../../src/lib/firebase', () => ({ get db() { return walletDb; } }));

const projectId = 'myorbit-rules-test';
let testEnvironment;
let configuredOwnerEmail;

beforeAll(async () => {
  const rules = await readFile(resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const ownerMatch = rules.match(/request\.auth\.token\.email\s*==\s*'([^']+)'/);
  if (!ownerMatch) {
    throw new Error('Could not find the owner email in firestore.rules.');
  }
  configuredOwnerEmail = ownerMatch[1];

  testEnvironment = await initializeTestEnvironment({
    projectId,
    firestore: { rules },
  });
});

afterAll(async () => {
  await testEnvironment?.cleanup();
});

describe('Firestore owner-only rules', () => {
  it('denies access to unauthenticated users', async () => {
    const firestore = testEnvironment.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(firestore, 'users/someone/preferences/main')));
  });

  it('allows the configured owner to access only their own documents', async () => {
    const ownerUid = 'owner-user';
    const firestore = testEnvironment.authenticatedContext(ownerUid, {
      email: configuredOwnerEmail,
      email_verified: true,
    }).firestore();
    await assertSucceeds(setDoc(doc(firestore, `users/${ownerUid}/settings/preferences`), {
      timezone: 'Asia/Kolkata',
      currency: 'INR',
    }));
    await assertFails(setDoc(doc(firestore, 'users/another-user/settings/preferences'), {
      timezone: 'Asia/Kolkata',
    }));
  });

  it('denies a different authenticated Firebase user even on their own path', async () => {
    const outsiderUid = 'another-authenticated-user';
    const firestore = testEnvironment.authenticatedContext(outsiderUid, {
      email: 'not-the-configured-owner@example.invalid',
      email_verified: true,
    }).firestore();
    await assertFails(setDoc(doc(firestore, `users/${outsiderUid}/expenses/private`), {
      amountPaise: 100,
    }));
    await assertFails(getDoc(doc(firestore, 'users/owner-user/expenses/private')));
  });

  it('allows the configured owner when the email is not verified', async () => {
    const firestore = testEnvironment.authenticatedContext('owner-user', {
      email: configuredOwnerEmail,
      email_verified: false,
    }).firestore();
    await assertSucceeds(setDoc(doc(firestore, 'users/owner-user/settings/preferences'), {
      timezone: 'Asia/Kolkata',
    }));
  });
});

describe('wallet transactions', () => {
  const uid = 'wallet-owner';
  const date = '2026-12-16';
  const ref = (path) => doc(walletDb, 'users/' + uid + '/' + path);

  beforeAll(() => {
    walletDb = testEnvironment.authenticatedContext(uid, { email: configuredOwnerEmail }).firestore();
  });

  it('prevents two simultaneous goals from reserving the same money and keeps the bank balance intact', async () => {
    const account = { status: 'active', balanceReliable: true, currentBalancePaise: 10000 };
    await setDoc(ref('accounts/bank'), account);
    const goals = ['goa', 'car'];
    for (const id of goals) await setDoc(ref('savingsGoals/' + id), { savedPaise: 0, targetPaise: 10000 });
    const results = await Promise.allSettled(goals.map((id) =>
      recordGoalContribution(uid, id, 'bank', 6000, date, 'contribution')));
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((result) => result.status === 'rejected').reason.message).toMatch(/available/i);
    const funded = goals[results.findIndex((result) => result.status === 'fulfilled')];
    expect((await getDoc(ref('accounts/bank'))).data()).toMatchObject({ currentBalancePaise: 10000, reservedPaise: 6000 });
    expect((await getDoc(ref('savingsGoals/' + funded))).data()).toMatchObject({ savedPaise: 6000, allocations: { bank: 6000 } });
    await expect(updateWalletRecord(uid, 'accounts', { ...account, id: 'bank' }, { status: 'archived' })).rejects.toThrow(/release/i);
    await expect(saveExpense(uid, null, { date, accountId: 'bank', amountPaise: 4001 })).rejects.toThrow(/reserved/i);
    expect((await getDocs(collection(walletDb, 'users', uid, 'expenses'))).empty).toBe(true);
    await recordGoalContribution(uid, funded, 'bank', 1000, date, 'withdrawal');
    const id = await saveExpense(uid, null, { date, accountId: 'bank', amountPaise: 4500 });
    await saveExpense(uid, id, { date, accountId: 'bank', amountPaise: 5000 });
    expect((await getDoc(ref('accounts/bank'))).data()).toMatchObject({ currentBalancePaise: 5000, reservedPaise: 5000 });
    await recordGoalContribution(uid, funded, 'bank', 5000, date, 'withdrawal');
    expect((await getDoc(ref('savingsGoals/' + funded))).data()).toMatchObject({ savedPaise: 0, allocations: {} });
    expect((await getDoc(ref('accounts/bank'))).data()).toMatchObject({ currentBalancePaise: 5000, reservedPaise: 0 });
  }, 15000);

  it('keeps the latest outstanding balance when editing a card name and billing details', async () => {
    const original = { id: 'card', nickname: 'Everyday', limitPaise: 1000000, outstandingPaise: 120000 };
    const card = ref('creditCards/card');
    await setDoc(card, { ...original, outstandingPaise: 140000 });
    await updateWalletRecord(uid, 'creditCards', original, {
      nickname: 'Rewards', bankName: 'Bank', statementDate: 10, dueDate: 28, billingCycle: 'Monthly',
    });
    expect((await getDoc(card)).data()).toMatchObject({
      nickname: 'Rewards', bankName: 'Bank', statementDate: 10, dueDate: 28, billingCycle: 'Monthly',
      limitPaise: 1000000, outstandingPaise: 140000,
    });
    await expect(updateWalletRecord(uid, 'creditCards', original, { outstandingPaise: 90000 })).rejects.toThrow(/balance changed/i);
  });

  it('rejects a late goal conflict without stranding a reservation on an imported account', async () => {
    await setDoc(ref('savingsGoals/existing'), { savedPaise: 0 });
    const backup = {
      accounts: [{ id: 'incoming', balanceReliable: true, currentBalancePaise: 1000, reservedPaise: 500 }],
      savingsGoals: [{ id: 'existing', savedPaise: 500, allocations: { incoming: 500 } }],
    };
    await expect(importBackupRecords(uid, backup)).rejects.toThrow(/conflict/i);
    expect((await getDoc(ref('accounts/incoming'))).exists()).toBe(false);
  });

  it('persists only a wallet PIN verifier and checks the current PIN before disabling', async () => {
    const settings = ref('walletSettings/privacy');
    await applyWalletPin(uid, 'setup', '0123');
    const record = (await getDoc(settings)).data();
    expect(Object.keys(record).sort()).toEqual(['hash', 'salt']);
    await expect(applyWalletPin(uid, 'disable', '4444', record.hash)).rejects.toThrow(/incorrect/i);
    await applyWalletPin(uid, 'unlock', '0123', record.hash);
    await applyWalletPin(uid, 'disable', '0123', record.hash);
    expect((await getDoc(settings)).exists()).toBe(false);
  }, 15000);
});
