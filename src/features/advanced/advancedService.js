import {
  collection,
  doc,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { addDays, parseISO } from 'date-fns';
import { db } from '../../lib/firebase';
import { addRecurrenceInterval, BACKUP_COLLECTIONS, listDueOccurrences } from './financeUtils';
import { accountChange, cardChange, goalChange, validateReservations, validateWalletEdit } from './wallet';

function assertDb() {
  if (!db) throw new Error('Firestore is not configured.');
}

export async function transferBetweenAccounts(uid, { fromAccountId, toAccountId, amountPaise, date, notes = '' }) {
  assertDb();
  if (fromAccountId === toAccountId) throw new Error('Choose two different accounts.');
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) throw new Error('Transfer amount must be positive paise.');
  const transferRef = doc(collection(db, 'users', uid, 'transfers'));
  const sourceRef = doc(db, 'users', uid, 'accounts', fromAccountId);
  const destinationRef = doc(db, 'users', uid, 'accounts', toAccountId);
  const sourceEntry = doc(db, 'users', uid, 'accountTransactions', `${transferRef.id}_out`);
  const destinationEntry = doc(db, 'users', uid, 'accountTransactions', `${transferRef.id}_in`);
  await runTransaction(db, async (transaction) => {
    const [sourceSnapshot, destinationSnapshot] = await Promise.all([
      transaction.get(sourceRef),
      transaction.get(destinationRef),
    ]);
    if (!sourceSnapshot.exists() || !destinationSnapshot.exists()) throw new Error('An account no longer exists.');
    const source = sourceSnapshot.data();
    const destination = destinationSnapshot.data();
    if (source.status !== 'active' || destination.status !== 'active') throw new Error('Transfers require active accounts.');
    if ((source.currency || 'INR') !== (destination.currency || 'INR')) throw new Error('Transfers require accounts with the same currency.');
    transaction.set(transferRef, {
      fromAccountId,
      toAccountId,
      amountPaise,
      currency: source.currency || 'INR',
      date,
      notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    transaction.set(sourceEntry, {
      transferId: transferRef.id,
      accountId: fromAccountId,
      direction: 'debit',
      amountPaise,
      date,
      createdAt: serverTimestamp(),
    });
    transaction.set(destinationEntry, {
      transferId: transferRef.id,
      accountId: toAccountId,
      direction: 'credit',
      amountPaise,
      date,
      createdAt: serverTimestamp(),
    });
    if (source.balanceReliable && (!source.balanceAsOf || date >= source.balanceAsOf)) {
      transaction.update(sourceRef, { currentBalancePaise: accountChange(source, -amountPaise), updatedAt: serverTimestamp() });
    }
    if (destination.balanceReliable && (!destination.balanceAsOf || date >= destination.balanceAsOf)) {
      transaction.update(destinationRef, { currentBalancePaise: accountChange(destination, amountPaise), updatedAt: serverTimestamp() });
    }
  });
  return transferRef.id;
}

export async function generateDueOccurrences(uid, templates, existingOccurrences, throughDate) {
  assertDb();
  const existingIds = new Set(existingOccurrences.map((record) => record.id));
  const due = templates.flatMap((template) => {
    if (template.status !== 'active') return [];
    return listDueOccurrences(template, addDays(throughDate, 30), existingIds);
  });
  let created = 0;
  for (let offset = 0; offset < due.length; offset += 200) {
    const chunk = due.slice(offset, offset + 200);
    created += await runTransaction(db, async (transaction) => {
      const references = chunk.map((item) => doc(db, 'users', uid, 'recurringOccurrences', item.id));
      const snapshots = await Promise.all(references.map((reference) => transaction.get(reference)));
      let written = 0;
      snapshots.forEach((snapshot, index) => {
        if (snapshot.exists()) return;
        transaction.set(references[index], {
          ...chunk[index],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        written += 1;
      });
      return written;
    });
  }
  return created;
}

export async function updateWalletRecord(uid, collectionName, original, changes) {
  assertDb();
  const reference = doc(db, 'users', uid, collectionName, original.id);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(reference);
    if (!snapshot.exists()) throw new Error('This record no longer exists.');
    const current = snapshot.data();
    for (const field of ['currentBalancePaise', 'outstandingPaise']) {
      if (field in changes && current[field] !== original[field]) {
        throw new Error('The balance changed. Reopen this form to see the latest amount.');
      }
    }
    validateWalletEdit(collectionName, current, changes);
    transaction.update(reference, { ...changes, updatedAt: serverTimestamp() });
  });
}

export async function recordGoalContribution(uid, goalId, accountId, amountPaise, date, kind) {
  assertDb();
  const goalRef = doc(db, 'users', uid, 'savingsGoals', goalId);
  const accountRef = accountId ? doc(db, 'users', uid, 'accounts', accountId) : null;
  const contributionRef = doc(collection(db, 'users', uid, 'goalContributions'));
  await runTransaction(db, async (transaction) => {
    const [goal, source] = await Promise.all([
      transaction.get(goalRef),
      accountRef && transaction.get(accountRef),
    ]);
    if (!goal.exists()) throw new Error('This goal no longer exists.');
    if (accountRef && !source.exists()) throw new Error('This debit account no longer exists.');
    const account = source && { ...source.data(), id: accountId };
    const { savedPaise, allocations, reservedPaise } = goalChange(goal.data(), account, amountPaise, kind);
    const updatedAt = serverTimestamp();
    transaction.update(goalRef, { savedPaise, allocations, updatedAt });
    if (accountRef) transaction.update(accountRef, { reservedPaise, updatedAt });
    transaction.set(contributionRef, { goalId, accountId: accountId || '', amountPaise, kind, date, createdAt: updatedAt });
  });
  return contributionRef.id;
}

export async function recordCreditCardPayment(uid, card, account, amountPaise, date) {
  assertDb();
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) throw new Error('Payment must be a positive amount.');
  const paymentRef = doc(collection(db, 'users', uid, 'creditCardPayments'));
  const cardRef = doc(db, 'users', uid, 'creditCards', card.id);
  const accountRef = doc(db, 'users', uid, 'accounts', account.id);
  const accountEntryRef = doc(db, 'users', uid, 'accountTransactions', `${paymentRef.id}_out`);
  await runTransaction(db, async (transaction) => {
    const [cardSnapshot, accountSnapshot] = await Promise.all([
      transaction.get(cardRef),
      transaction.get(accountRef),
    ]);
    if (!cardSnapshot.exists() || !accountSnapshot.exists()) throw new Error('The card or account no longer exists.');
    const currentOutstanding = Number(cardSnapshot.data().outstandingPaise) || 0;
    if (amountPaise > currentOutstanding) throw new Error('Payment cannot exceed the outstanding balance.');
    const accountData = accountSnapshot.data();
    if (cardSnapshot.data().status && cardSnapshot.data().status !== 'active') throw new Error('The credit card is not active.');
    if (accountData.status && accountData.status !== 'active') throw new Error('The selected account is not active.');
    if ((cardSnapshot.data().currency || 'INR') !== (accountData.currency || 'INR')) {
      throw new Error('Card payment account currency must match the credit card.');
    }
    transaction.set(paymentRef, {
      cardId: card.id,
      accountId: account.id,
      amountPaise,
      date,
      createdAt: serverTimestamp(),
    });
    transaction.set(accountEntryRef, {
      accountId: account.id,
      creditCardPaymentId: paymentRef.id,
      direction: 'debit',
      amountPaise,
      date,
      createdAt: serverTimestamp(),
    });
    transaction.update(cardRef, { outstandingPaise: currentOutstanding - amountPaise, updatedAt: serverTimestamp() });
    if (accountData.balanceReliable && (!accountData.balanceAsOf || date >= accountData.balanceAsOf)) {
      transaction.update(accountRef, { currentBalancePaise: accountChange(accountData, -amountPaise), updatedAt: serverTimestamp() });
    }
  });
}

export async function recordSubscriptionRenewal(uid, subscription) {
  assertDb();
  const subscriptionRef = doc(db, 'users', uid, 'subscriptions', subscription.id);
  const paymentId = `subscription_${subscription.id}_${subscription.renewalDate}`;
  const expenseRef = doc(db, 'users', uid, 'expenses', paymentId);
  await runTransaction(db, async (transaction) => {
    const [subscriptionSnapshot, expenseSnapshot] = await Promise.all([
      transaction.get(subscriptionRef),
      transaction.get(expenseRef),
    ]);
    if (!subscriptionSnapshot.exists()) throw new Error('This subscription no longer exists.');
    const current = subscriptionSnapshot.data();
    if (current.status !== 'active') throw new Error('Only active subscriptions can be renewed.');
    if (expenseSnapshot.exists()) throw new Error('This renewal has already been recorded.');
    const accountId = current.accountId || '';
    const creditCardId = current.creditCardId || '';
    const accountRef = accountId ? doc(db, 'users', uid, 'accounts', accountId) : null;
    const cardRef = creditCardId ? doc(db, 'users', uid, 'creditCards', creditCardId) : null;
    const accountSnapshot = accountRef ? await transaction.get(accountRef) : null;
    const cardSnapshot = cardRef ? await transaction.get(cardRef) : null;
    if (accountId && !accountSnapshot?.exists()) throw new Error('The linked account no longer exists.');
    if (creditCardId && !cardSnapshot?.exists()) throw new Error('The linked credit card no longer exists.');
    const account = accountSnapshot?.data();
    const card = cardSnapshot?.data();
    if (account && account.status !== 'active') throw new Error('The linked account is archived.');
    if (card && card.status === 'archived') throw new Error('The linked credit card is archived.');
    if (account && (account.currency || 'INR') !== 'INR') throw new Error('Subscription INR expenses can only use INR accounts.');
    if (card && (card.currency || 'INR') !== 'INR') throw new Error('Subscription INR expenses can only use INR credit cards.');
    if (card && account && (card.currency || 'INR') !== (account.currency || 'INR')) {
      throw new Error('The renewal card and account currencies must match.');
    }
    transaction.set(expenseRef, {
      title: current.name,
      amountPaise: current.amountPaise,
      categoryId: current.categoryId || '',
      paymentMethod: current.paymentMethod || '',
      accountId,
      creditCardId,
      subscriptionId: subscription.id,
      date: current.renewalDate,
      type: 'expense',
      paidByPersonId: 'current-user',
      membersPresent: 1,
      participants: [],
      participantShares: [],
      unidentifiedAttendees: 1,
      unidentifiedSharePaise: current.amountPaise,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (account?.balanceReliable && (!account.balanceAsOf || current.renewalDate >= account.balanceAsOf)) {
      transaction.update(accountRef, {
        currentBalancePaise: accountChange(account, -current.amountPaise),
        updatedAt: serverTimestamp(),
      });
    }
    if (card) {
      transaction.update(cardRef, {
        outstandingPaise: cardChange(card, current.amountPaise),
        updatedAt: serverTimestamp(),
      });
    }
    const date = parseISO(current.renewalDate);
    const anchorDay = current.billingDay || date.getDate();
    if (!['daily', 'weekly', 'monthly', 'quarterly', 'yearly'].includes(current.frequency)) {
      throw new Error('This subscription has an unsupported billing frequency.');
    }
    const nextDate = addRecurrenceInterval(current.renewalDate, current.frequency, anchorDay);
    transaction.update(subscriptionRef, {
      lastPaidDate: current.renewalDate,
      renewalDate: nextDate,
      updatedAt: serverTimestamp(),
    });
  });
  return paymentId;
}

export async function markRecurringOccurrencePaid(uid, occurrenceId, template, expenseValues) {
  assertDb();
  const occurrenceRef = doc(db, 'users', uid, 'recurringOccurrences', occurrenceId);
  const expenseRef = doc(db, 'users', uid, 'expenses', `recurring_${occurrenceId}`);
  const templateRef = doc(db, 'users', uid, 'recurringTemplates', template.id);
  await runTransaction(db, async (transaction) => {
    const [occurrenceSnapshot, templateSnapshot] = await Promise.all([
      transaction.get(occurrenceRef),
      transaction.get(templateRef),
    ]);
    if (!occurrenceSnapshot.exists()) throw new Error('This scheduled occurrence no longer exists.');
    if (occurrenceSnapshot.data().status === 'paid') return;
    if (!templateSnapshot.exists()) throw new Error('The recurring template no longer exists.');
    const currentTemplate = templateSnapshot.data();
    const accountId = currentTemplate.accountId || '';
    const creditCardId = currentTemplate.creditCardId || '';
    const accountRef = accountId ? doc(db, 'users', uid, 'accounts', accountId) : null;
    const cardRef = creditCardId ? doc(db, 'users', uid, 'creditCards', creditCardId) : null;
    const accountSnapshot = accountRef ? await transaction.get(accountRef) : null;
    const cardSnapshot = cardRef ? await transaction.get(cardRef) : null;
    if (accountId && !accountSnapshot?.exists()) throw new Error('Choose a valid active account.');
    if (creditCardId && !cardSnapshot?.exists()) throw new Error('Choose a valid credit card.');
    const account = accountSnapshot?.data();
    const card = cardSnapshot?.data();
    if (account && account.status !== 'active') throw new Error('The selected account is archived.');
    if (card && card.status === 'archived') throw new Error('The selected credit card is archived.');
    if (account && (account.currency || 'INR') !== 'INR') throw new Error('Recurring INR expenses can only use INR accounts.');
    if (card && (card.currency || 'INR') !== 'INR') throw new Error('Recurring INR expenses can only use INR credit cards.');
    if (card && account && (card.currency || 'INR') !== (account.currency || 'INR')) throw new Error('The recurring payment card and account currencies must match.');
    const occurrenceDate = occurrenceSnapshot.data().date;
    transaction.set(expenseRef, {
      ...expenseValues,
      title: currentTemplate.title,
      amountPaise: currentTemplate.amountPaise,
      unidentifiedSharePaise: currentTemplate.amountPaise,
      categoryId: currentTemplate.categoryId,
      paymentMethod: currentTemplate.paymentMethod,
      accountId,
      creditCardId,
      date: occurrenceDate,
      recurringTemplateId: template.id,
      recurringOccurrenceId: occurrenceId,
      type: 'expense',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    transaction.update(occurrenceRef, { status: 'paid', expenseId: expenseRef.id, updatedAt: serverTimestamp() });
    if (account?.balanceReliable && (!account.balanceAsOf || occurrenceDate >= account.balanceAsOf)) {
      transaction.update(accountRef, {
        currentBalancePaise: accountChange(account, -currentTemplate.amountPaise),
        updatedAt: serverTimestamp(),
      });
    }
    if (card) {
      transaction.update(cardRef, {
        outstandingPaise: cardChange(card, currentTemplate.amountPaise),
        updatedAt: serverTimestamp(),
      });
    }
    const anchorDay = currentTemplate.scheduleDay || Number((currentTemplate.nextDueDate || currentTemplate.startDate).slice(-2));
    const nextPaidDate = addRecurrenceInterval(occurrenceDate, currentTemplate.frequency, anchorDay);
    const nextDueDate = currentTemplate.nextDueDate > nextPaidDate ? currentTemplate.nextDueDate : nextPaidDate;
    transaction.update(templateRef, {
      lastPaidDate: currentTemplate.lastPaidDate > occurrenceDate ? currentTemplate.lastPaidDate : occurrenceDate,
      nextDueDate,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function importBackupRecords(uid, collections) {
  assertDb();
  // The two sides of a reservation must be restored together, even if an
  // import is interrupted or a document was added since the preview.
  const linked = [];
  const entries = [];
  for (const name of BACKUP_COLLECTIONS) {
    for (const record of collections[name] || []) {
      const hasReservation = (name === 'accounts' && record.reservedPaise > 0) ||
        (name === 'savingsGoals' && Object.keys(record.allocations || {}).length > 0);
      (hasReservation ? linked : entries).push({ name, record });
    }
  }
  const importedAccountIds = new Set((collections.accounts || []).map((record) => record.id));
  const importedCardIds = new Set((collections.creditCards || []).map((record) => record.id));
  let importedCount = 0;
  try {
    if (linked.length) {
      validateReservations(new Map((collections.accounts || []).map((item) => [item.id, item])), collections.savingsGoals || []);
      await runTransaction(db, async (transaction) => {
        const references = linked.map(({ name, record }) => doc(db, 'users', uid, name, record.id));
        const snapshots = await Promise.all(references.map((reference) => transaction.get(reference)));
        if (snapshots.some((snapshot) => snapshot.exists())) {
          throw new Error('A goal or account conflict appeared. Preview the backup again.');
        }
        references.forEach((reference, i) => {
          const { record } = linked[i];
          transaction.set(reference, { ...record, importedAt: serverTimestamp(), updatedAt: record.updatedAt || serverTimestamp() });
        });
      });
      importedCount += linked.length;
    }
    for (let offset = 0; offset < entries.length; offset += 100) {
      const chunk = entries.slice(offset, offset + 100);
      importedCount += await runTransaction(db, async (transaction) => {
        const references = chunk.map(({ name, record }) => doc(db, 'users', uid, name, record.id));
        const snapshots = await Promise.all(references.map((reference) => transaction.get(reference)));
        const accountEffects = [];
        const cardEffects = [];
        snapshots.forEach((snapshot, index) => {
          if (snapshot.exists()) return;
          const { name, record } = chunk[index];
          const amountPaise = Number(record.amountPaise) || 0;
          if (name === 'expenses') {
            if (record.accountId && !importedAccountIds.has(record.accountId)) {
              accountEffects.push({ id: record.accountId, date: record.date, delta: -amountPaise });
            }
            if (record.creditCardId && !importedCardIds.has(record.creditCardId)) {
              cardEffects.push({ id: record.creditCardId, delta: amountPaise });
            }
          } else if (name === 'income' && record.accountId && !importedAccountIds.has(record.accountId)) {
            accountEffects.push({ id: record.accountId, date: record.date, delta: amountPaise });
          } else if (name === 'accountTransactions' && record.accountId && !importedAccountIds.has(record.accountId)) {
            accountEffects.push({
              id: record.accountId,
              date: record.date,
              delta: record.direction === 'credit' ? amountPaise : -amountPaise,
            });
          } else if (name === 'creditCardPayments' && record.cardId && !importedCardIds.has(record.cardId)) {
            cardEffects.push({ id: record.cardId, delta: -amountPaise });
          }
        });
        const accountIds = [...new Set(accountEffects.map((effect) => effect.id))];
        const cardIds = [...new Set(cardEffects.map((effect) => effect.id))];
        const accountReferences = accountIds.map((id) => doc(db, 'users', uid, 'accounts', id));
        const cardReferences = cardIds.map((id) => doc(db, 'users', uid, 'creditCards', id));
        const accountSnapshots = await Promise.all(accountReferences.map((reference) => transaction.get(reference)));
        const cardSnapshots = await Promise.all(cardReferences.map((reference) => transaction.get(reference)));
        const accounts = new Map(accountIds.map((id, index) => [id, accountSnapshots[index].exists() ? accountSnapshots[index].data() : null]));
        const cards = new Map(cardIds.map((id, index) => [id, cardSnapshots[index].exists() ? cardSnapshots[index].data() : null]));
        for (const effect of accountEffects) {
          const account = accounts.get(effect.id);
          if (!account) throw new Error(`Account "${effect.id}" no longer exists.`);
          if ((account.currency || 'INR') !== 'INR') throw new Error('Imported INR transactions cannot update a non-INR account.');
        }
        for (const effect of cardEffects) {
          const card = cards.get(effect.id);
          if (!card) throw new Error(`Credit card "${effect.id}" no longer exists.`);
          if ((card.currency || 'INR') !== 'INR') throw new Error('Imported INR expenses cannot update a non-INR credit card.');
        }
        const accountDeltas = new Map();
        for (const effect of accountEffects) {
          const account = accounts.get(effect.id);
          if (!account.balanceReliable || (account.balanceAsOf && effect.date < account.balanceAsOf)) continue;
          accountDeltas.set(effect.id, (accountDeltas.get(effect.id) || 0) + effect.delta);
        }
        const cardDeltas = new Map();
        for (const effect of cardEffects) cardDeltas.set(effect.id, (cardDeltas.get(effect.id) || 0) + effect.delta);
        let written = 0;
        snapshots.forEach((snapshot, index) => {
          if (snapshot.exists()) return;
          transaction.set(references[index], {
            ...chunk[index].record,
            importedAt: serverTimestamp(),
            ...(chunk[index].record.updatedAt ? {} : { updatedAt: serverTimestamp() }),
          });
          written += 1;
        });
        accountDeltas.forEach((delta, id) => {
          transaction.update(accountReferences[accountIds.indexOf(id)], {
            currentBalancePaise: accountChange(accounts.get(id), delta),
            updatedAt: serverTimestamp(),
          });
        });
        cardDeltas.forEach((delta, id) => {
          transaction.update(cardReferences[cardIds.indexOf(id)], {
            outstandingPaise: cardChange(cards.get(id), delta),
            updatedAt: serverTimestamp(),
          });
        });
        return written;
      });
    }
  } catch (error) {
    throw new Error(`Import stopped after ${importedCount} record(s) were added. Existing IDs were not overwritten. ${error.message}`);
  }
  return importedCount;
}
