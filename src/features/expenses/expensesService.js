import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { createRecord, setRecord, updateRecord } from '../../services/firestoreService';
import { DEFAULT_EXPENSE_CATEGORIES } from './categories';
import { accountChange, cardChange } from '../advanced/wallet';
import { addRecurrenceInterval } from '../advanced/financeUtils';

export function saveExpense(uid, expenseId, values) {
  return saveAccountLinkedTransaction(uid, 'expenses', expenseId, values, 'debit');
}

export function saveIncome(uid, incomeId, values) {
  return saveAccountLinkedTransaction(uid, 'income', incomeId, values, 'credit');
}

async function saveAccountLinkedTransaction(uid, collectionName, recordId, values, direction) {
  if (!db) throw new Error('Firestore is not configured.');
  if (collectionName === 'expenses' &&
    values.paidByPersonId &&
    values.paidByPersonId !== 'current-user' &&
    (values.accountId || values.creditCardId)) {
    throw new Error('An expense paid by another person cannot be linked to your account or credit card.');
  }
  if (values.accountId && values.creditCardId) {
    throw new Error('Choose either an account or a credit card for a transaction, not both.');
  }
  if (collectionName === 'income' && values.creditCardId) {
    throw new Error('Income cannot be linked to a credit card.');
  }
  const recordReference = recordId
    ? doc(db, 'users', uid, collectionName, recordId)
    : doc(collection(db, 'users', uid, collectionName));
  const linkedAccountIds = [...new Set([values.accountId].filter(Boolean))];
  const linkedCardIds = [...new Set([values.creditCardId].filter(Boolean))];
  await runTransaction(db, async (transaction) => {
    const oldSnapshot = recordId ? await transaction.get(recordReference) : null;
    if (recordId && !oldSnapshot.exists()) throw new Error('This transaction no longer exists.');
    const oldRecord = oldSnapshot?.data() || {};
    const accountIds = [...new Set([oldRecord.accountId, ...linkedAccountIds].filter(Boolean))];
    const cardIds = [...new Set([oldRecord.creditCardId, ...linkedCardIds].filter(Boolean))];
    const accountReferences = accountIds.map((id) => doc(db, 'users', uid, 'accounts', id));
    const cardReferences = cardIds.map((id) => doc(db, 'users', uid, 'creditCards', id));
    const accountSnapshots = await Promise.all(accountReferences.map((reference) => transaction.get(reference)));
    const cardSnapshots = await Promise.all(cardReferences.map((reference) => transaction.get(reference)));
    const accountData = new Map(accountIds.map((id, index) => [id, accountSnapshots[index].exists() ? accountSnapshots[index].data() : null]));
    const cardData = new Map(cardIds.map((id, index) => [id, cardSnapshots[index].exists() ? cardSnapshots[index].data() : null]));
    if (values.accountId && !accountData.get(values.accountId)) throw new Error('The selected account does not exist.');
    if (values.accountId && accountData.get(values.accountId).status && accountData.get(values.accountId).status !== 'active') {
      throw new Error('The selected account is not active.');
    }
    if (values.creditCardId && !cardData.get(values.creditCardId)) throw new Error('The selected credit card does not exist.');
    if (values.creditCardId && cardData.get(values.creditCardId).status && cardData.get(values.creditCardId).status !== 'active') {
      throw new Error('The selected credit card is not active.');
    }
    if (values.accountId && (accountData.get(values.accountId).currency || 'INR') !== 'INR') {
      throw new Error('INR transactions can only be linked to INR accounts.');
    }
    if (values.creditCardId && (cardData.get(values.creditCardId).currency || 'INR') !== 'INR') {
      throw new Error('INR transactions can only be linked to INR credit cards.');
    }
    for (const id of accountIds) {
      const account = accountData.get(id);
      if (!account?.balanceReliable) continue;
      const oldInRange = !account.balanceAsOf || (oldRecord.date && oldRecord.date >= account.balanceAsOf);
      const newInRange = !account.balanceAsOf || values.date >= account.balanceAsOf;
      const oldAmount = oldRecord.accountId === id && oldInRange ? Number(oldRecord.amountPaise) || 0 : 0;
      const newAmount = values.accountId === id && newInRange ? Number(values.amountPaise) || 0 : 0;
      const delta = direction === 'debit' ? oldAmount - newAmount : newAmount - oldAmount;
      if (delta) transaction.update(accountReferences[accountIds.indexOf(id)], {
        currentBalancePaise: accountChange(account, delta),
        updatedAt: serverTimestamp(),
      });
    }
    for (const id of cardIds) {
      const card = cardData.get(id);
      if (!card) continue;
      const oldAmount = oldRecord.creditCardId === id ? Number(oldRecord.amountPaise) || 0 : 0;
      const newAmount = values.creditCardId === id ? Number(values.amountPaise) || 0 : 0;
      const delta = newAmount - oldAmount;
      if (delta) transaction.update(cardReferences[cardIds.indexOf(id)], {
        outstandingPaise: cardChange(card, delta),
        updatedAt: serverTimestamp(),
      });
    }
    transaction.set(recordReference, {
      ...values,
      ...(collectionName === 'expenses' ? { type: 'expense' } : {}),
      ...(recordId
        ? { updatedAt: serverTimestamp() }
        : { createdAt: serverTimestamp(), updatedAt: serverTimestamp() }),
    }, { merge: Boolean(recordId) });
  });
  return recordReference.id;
}

export function saveBudget(uid, budgetId, values) {
  return budgetId
    ? updateRecord(uid, 'budgets', budgetId, values)
    : createRecord(uid, 'budgets', values);
}

export function saveCategory(uid, values, categoryId) {
  return categoryId
    ? setRecord(uid, 'categories', categoryId, values)
    : createRecord(uid, 'categories', values);
}

export async function deleteCategory(uid, categoryId) {
  if (!db) throw new Error('Firestore is not configured.');
  if (!categoryId || categoryId === 'other') throw new Error('The Other category cannot be deleted.');

  const expensesReference = collection(db, 'users', uid, 'expenses');
  const matchingExpenses = await getDocs(query(
    expensesReference,
    where('categoryId', '==', categoryId),
  ));
  const categoryReference = doc(db, 'users', uid, 'categories', categoryId);
  const isDefault = DEFAULT_EXPENSE_CATEGORIES.some((category) => category.id === categoryId);
  const expenses = matchingExpenses.docs;
  const batchSize = 450;

  if (!expenses.length) {
    const batch = writeBatch(db);
    if (isDefault) {
      batch.set(categoryReference, { isArchived: true, updatedAt: serverTimestamp() }, { merge: true });
    } else {
      batch.delete(categoryReference);
    }
    await batch.commit();
    return 0;
  }

  for (let start = 0; start < expenses.length; start += batchSize) {
    const batch = writeBatch(db);
    const batchExpenses = expenses.slice(start, start + batchSize);
    batchExpenses.forEach((expense) => batch.update(expense.ref, {
      categoryId: 'other',
      subcategoryId: '',
      updatedAt: serverTimestamp(),
    }));

    if (start + batchSize >= expenses.length) {
      if (isDefault) {
        batch.set(categoryReference, { isArchived: true, updatedAt: serverTimestamp() }, { merge: true });
      } else {
        batch.delete(categoryReference);
      }
    }
    await batch.commit();
  }

  return expenses.length;
}

export async function savePerson(uid, personId, values) {
  if (personId) {
    await updateRecord(uid, 'people', personId, values);
    return personId;
  }
  return createRecord(uid, 'people', values);
}

export async function ensureCurrentUserPerson(uid, user) {
  if (!db) throw new Error('Firestore is not configured.');
  const personReference = doc(db, 'users', uid, 'people', 'current-user');
  const existing = await getDoc(personReference);
  if (!existing.exists()) {
    await setDoc(personReference, {
      name: user.displayName || user.email || 'Me',
      email: user.email || '',
      isCurrentUser: true,
      nickname: '',
      color: '#A8D5F2',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
}

export async function removeTransaction(uid, collectionName, id) {
  if (!db) throw new Error('Firestore is not configured.');
  if (!['expenses', 'income'].includes(collectionName)) throw new Error('Unsupported transaction type.');
  const recordReference = doc(db, 'users', uid, collectionName, id);
  await runTransaction(db, async (transaction) => {
    const recordSnapshot = await transaction.get(recordReference);
    if (!recordSnapshot.exists()) throw new Error('This transaction no longer exists.');
    const record = recordSnapshot.data();
    const accountReference = record.accountId ? doc(db, 'users', uid, 'accounts', record.accountId) : null;
    const cardReference = collectionName === 'expenses' && record.creditCardId
      ? doc(db, 'users', uid, 'creditCards', record.creditCardId)
      : null;
    const occurrenceReference = record.recurringOccurrenceId
      ? doc(db, 'users', uid, 'recurringOccurrences', record.recurringOccurrenceId)
      : null;
    const subscriptionReference = record.subscriptionId
      ? doc(db, 'users', uid, 'subscriptions', record.subscriptionId)
      : null;
    const [accountSnapshot, cardSnapshot, occurrenceSnapshot, subscriptionSnapshot] = await Promise.all([
      accountReference ? transaction.get(accountReference) : null,
      cardReference ? transaction.get(cardReference) : null,
      occurrenceReference ? transaction.get(occurrenceReference) : null,
      subscriptionReference ? transaction.get(subscriptionReference) : null,
    ]);
    if (accountSnapshot?.exists()) {
      const account = accountSnapshot.data();
      const inRange = !account.balanceAsOf || record.date >= account.balanceAsOf;
      if (account.balanceReliable && inRange) {
        const amount = Number(record.amountPaise) || 0;
        const delta = collectionName === 'expenses' ? amount : -amount;
        transaction.update(accountReference, {
          currentBalancePaise: accountChange(account, delta),
          updatedAt: serverTimestamp(),
        });
      }
    }
    if (cardSnapshot?.exists()) {
      const card = cardSnapshot.data();
      transaction.update(cardReference, {
        outstandingPaise: Math.max(0, (Number(card.outstandingPaise) || 0) - (Number(record.amountPaise) || 0)),
        updatedAt: serverTimestamp(),
      });
    }
    if (occurrenceSnapshot?.exists() && occurrenceSnapshot.data().expenseId === id) {
      transaction.update(occurrenceReference, { status: 'scheduled', expenseId: null, updatedAt: serverTimestamp() });
    }
    if (subscriptionSnapshot?.exists()) {
      const subscription = subscriptionSnapshot.data();
      const nextDueDate = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'].includes(subscription.frequency)
        ? addRecurrenceInterval(record.date, subscription.frequency, subscription.billingDay)
        : null;
      if (subscription.lastPaidDate === record.date && subscription.renewalDate === nextDueDate) {
        transaction.update(subscriptionReference, { renewalDate: record.date, lastPaidDate: null, updatedAt: serverTimestamp() });
      }
    }
    transaction.delete(recordReference);
  });
}
