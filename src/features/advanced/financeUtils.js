import { addDays, addMonths, addWeeks, addYears, endOfMonth, format, parseISO, setDate } from 'date-fns';
import { validateReservations } from './wallet';
import { Timestamp } from 'firebase/firestore';

export const DATA_VERSION = 1;
export const BACKUP_SCHEMA_VERSION = 1;
export const BACKUP_COLLECTIONS = [
  'habits',
  'completions',
  'expenses',
  'income',
  'budgets',
  'categories',
  'people',
  'settlements',
  'accounts',
  'accountTransactions',
  'transfers',
  'creditCards',
  'creditCardPayments',
  'recurringTemplates',
  'recurringOccurrences',
  'subscriptions',
  'savingsGoals',
  'goalContributions',
];

export function calculateAccountBalance(account, transactions = []) {
  const start = account.balanceAsOf || account.createdDate || '';
  return transactions
    .filter((record) => record.accountId === account.id && (!start || record.date >= start))
    .reduce((balance, record) => {
      const amount = Number(record.amountPaise) || 0;
      return balance + (record.direction === 'credit' ? amount : -amount);
    }, Number(account.openingBalancePaise) || 0);
}

export function calculateCreditUtilization(outstandingPaise, limitPaise) {
  return limitPaise > 0 ? Math.round((outstandingPaise / limitPaise) * 100) : 0;
}

export function calculateSubscriptionCost(amountPaise, frequency) {
  const monthlyMultipliers = { monthly: 1, quarterly: 1 / 3, yearly: 1 / 12, weekly: 52 / 12, daily: 365 / 12 };
  const annualMultipliers = { monthly: 12, quarterly: 4, yearly: 1, weekly: 52, daily: 365 };
  const monthlyPaise = Math.round(amountPaise * (monthlyMultipliers[frequency] || 1));
  const annualPaise = Math.round(amountPaise * (annualMultipliers[frequency] || 12));
  return { monthlyPaise, annualPaise };
}

export function calculateGoalProgress(goal) {
  const targetPaise = Math.max(0, Number(goal.targetPaise) || 0);
  const savedPaise = Math.max(0, Number(goal.savedPaise) || 0);
  const remainingPaise = Math.max(0, targetPaise - savedPaise);
  const progress = targetPaise ? Math.min(100, Math.round(savedPaise / targetPaise * 100)) : 0;
  const contributions = goal.monthlyContributionPaise > 0
    ? Math.ceil(remainingPaise / goal.monthlyContributionPaise)
    : null;
  return { targetPaise, savedPaise, remainingPaise, progress, estimatedCompletionMonths: contributions };
}

export function addRecurrenceInterval(dateKey, frequency, anchorDay = parseISO(dateKey).getDate()) {
  const date = parseISO(dateKey);
  const next = {
    daily: addDays,
    weekly: addWeeks,
    monthly: addMonths,
    quarterly: (value) => addMonths(value, 3),
    yearly: addYears,
  }[frequency];
  if (!next) throw new Error('Choose a supported recurrence interval.');
  const result = next(date, 1);
  if (['monthly', 'quarterly', 'yearly'].includes(frequency)) {
    return format(setDate(result, Math.min(anchorDay, endOfMonth(result).getDate())), 'yyyy-MM-dd');
  }
  return format(result, 'yyyy-MM-dd');
}

export function listDueOccurrences(template, throughDate, existingIds = new Set()) {
  const occurrences = [];
  const todayKey = format(throughDate, 'yyyy-MM-dd');
  let dueDate = template.nextDueDate || template.startDate;
  for (let count = 0; count < 10000 && dueDate && dueDate <= todayKey; count += 1) {
    if (template.endDate && dueDate > template.endDate) break;
    const id = `${template.id}_${dueDate}`;
    if (!existingIds.has(id)) occurrences.push({ id, templateId: template.id, date: dueDate, status: 'scheduled' });
    const anchorDay = template.scheduleDay || parseISO(template.nextDueDate || template.startDate).getDate();
    dueDate = addRecurrenceInterval(dueDate, template.frequency, anchorDay);
  }
  if (dueDate && dueDate <= todayKey && (!template.endDate || dueDate <= template.endDate)) {
    throw new Error(`Recurring template "${template.title || template.id}" has more than 10,000 missed occurrences. Update its schedule before generating items.`);
  }
  return occurrences;
}

export function createBackup(collections, now = new Date(), preferences = {}) {
  const serialize = (value) => {
    if (value && typeof value.toDate === 'function') {
      return { __myorbitTimestamp: true, seconds: value.seconds, nanoseconds: value.nanoseconds };
    }
    if (Array.isArray(value)) return value.map(serialize);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, serialize(item)]));
    }
    return value;
  };
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    dataVersion: DATA_VERSION,
    exportedAt: now.toISOString(),
    preferences,
    collections: Object.fromEntries(BACKUP_COLLECTIONS.map((name) => [
      name,
      (collections[name] || []).map((record) => serialize(record)),
    ])),
  };
}

export function validateBackup(input, existingCollections = {}) {
  if (!input || input.schemaVersion !== BACKUP_SCHEMA_VERSION || !input.collections || typeof input.collections !== 'object') {
    throw new Error('Unsupported or invalid backup file.');
  }
  const collections = {};
  const conflicts = [];
  const records = {};
  const revive = (value) => {
    if (Array.isArray(value)) return value.map(revive);
    if (value && typeof value === 'object') {
      if (value.__myorbitTimestamp === true) {
        const seconds = Number(value.seconds);
        const nanoseconds = Number(value.nanoseconds);
        if (!Number.isInteger(seconds) || !Number.isInteger(nanoseconds) || nanoseconds < 0 || nanoseconds >= 1e9) {
          throw new Error('Backup contains an invalid timestamp.');
        }
        return Timestamp.fromMillis(seconds * 1000 + nanoseconds / 1e6);
      }
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, revive(item)]));
    }
    return value;
  };
  for (const name of BACKUP_COLLECTIONS) {
    const rawIncoming = input.collections[name] ?? [];
    const incoming = revive(rawIncoming);
    if (!Array.isArray(incoming)) throw new Error(`Backup collection "${name}" must be an array.`);
    const existing = existingCollections[name] || [];
    const ids = new Set(existing.map((record) => record.id));
    const seen = new Set();
    records[name] = incoming;
    collections[name] = incoming.filter((record) => {
      if (!record || typeof record.id !== 'string' || !record.id.trim() || record.id.includes('/')) {
        throw new Error(`Every ${name} record must have a non-empty ID.`);
      }
      if (seen.has(record.id)) throw new Error(`Duplicate ID "${record.id}" in ${name} backup records.`);
      seen.add(record.id);
      for (const field of ['amountPaise', 'reservedPaise', 'balanceTargetPaise', 'openingBalancePaise', 'limitPaise', 'outstandingPaise', 'targetPaise', 'savedPaise', 'monthlyContributionPaise']) {
        if (record[field] !== undefined && (!Number.isSafeInteger(record[field]) || record[field] < 0)) {
          throw new Error(`${name} record "${record.id}" has an invalid ${field}.`);
        }
      }
      if (record.currentBalancePaise !== undefined && !Number.isSafeInteger(record.currentBalancePaise)) {
        throw new Error(`${name} record "${record.id}" has an invalid currentBalancePaise.`);
      }
      if (!ids.has(record.id)) return true;
      conflicts.push({ collection: name, id: record.id });
      return false;
    });
  }
  const peopleIds = new Set((existingCollections.people || []).map((record) => record.id));
  for (const person of records.people) peopleIds.add(person.id);
  const accountIds = new Set((existingCollections.accounts || []).map((record) => record.id));
  for (const account of records.accounts) accountIds.add(account.id);
  const accountRecords = new Map([...records.accounts, ...(existingCollections.accounts || [])].map((record) => [record.id, record]));
  const cardIds = new Set((existingCollections.creditCards || []).map((record) => record.id));
  for (const card of records.creditCards) cardIds.add(card.id);
  const cardRecords = new Map([...records.creditCards, ...(existingCollections.creditCards || [])].map((record) => [record.id, record]));
  const requireReference = (set, id, label, owner) => {
    if (id && !set.has(id)) throw new Error(`${owner} references a missing ${label}.`);
  };
  const incomingReferences = Object.fromEntries(Object.entries(records).map(([name, items]) => [
    name,
    new Set([...(existingCollections[name] || []).map((item) => item.id), ...items.map((item) => item.id)]),
  ]));
  for (const expense of records.expenses) {
    if (expense.paidByPersonId && !peopleIds.has(expense.paidByPersonId)) {
      throw new Error(`Expense "${expense.id}" references a missing payer.`);
    }
    if (expense.accountId && !accountIds.has(expense.accountId)) {
      throw new Error(`Expense "${expense.id}" references a missing account.`);
    }
    if (expense.creditCardId && !cardIds.has(expense.creditCardId)) {
      throw new Error(`Expense "${expense.id}" references a missing credit card.`);
    }
    if (expense.accountId && expense.creditCardId) {
      throw new Error(`Expense "${expense.id}" cannot be linked to both an account and a credit card.`);
    }
    if (expense.paidByPersonId && expense.paidByPersonId !== 'current-user' && (expense.accountId || expense.creditCardId)) {
      throw new Error(`Expense "${expense.id}" links an external payer to the current user's account or credit card.`);
    }
    if (expense.accountId && (accountRecords.get(expense.accountId).currency || 'INR') !== 'INR') {
      throw new Error(`Expense "${expense.id}" links to a non-INR account.`);
    }
    if (expense.creditCardId && (cardRecords.get(expense.creditCardId).currency || 'INR') !== 'INR') {
      throw new Error(`Expense "${expense.id}" links to a non-INR credit card.`);
    }
    requireReference(incomingReferences.subscriptions, expense.subscriptionId, 'subscription', `Expense "${expense.id}"`);
    requireReference(incomingReferences.recurringTemplates, expense.recurringTemplateId, 'recurring template', `Expense "${expense.id}"`);
    for (const share of expense.participantShares || []) {
      if (share.personId && !peopleIds.has(share.personId)) throw new Error(`Expense "${expense.id}" references a missing participant.`);
    }
  }
  for (const income of records.income) {
    requireReference(accountIds, income.accountId, 'account', `Income "${income.id}"`);
    if (income.accountId && (accountRecords.get(income.accountId).currency || 'INR') !== 'INR') {
      throw new Error(`Income "${income.id}" links to a non-INR account.`);
    }
  }
  for (const record of [...records.recurringTemplates, ...records.subscriptions]) {
    requireReference(accountIds, record.accountId, 'account', `Record "${record.id}"`);
    if (record.accountId && (accountRecords.get(record.accountId).currency || 'INR') !== 'INR') {
      throw new Error(`Record "${record.id}" links to a non-INR account.`);
    }
    requireReference(cardIds, record.creditCardId, 'credit card', `Record "${record.id}"`);
    if (record.creditCardId && (cardRecords.get(record.creditCardId).currency || 'INR') !== 'INR') {
      throw new Error(`Record "${record.id}" links to a non-INR credit card.`);
    }
  }
  for (const transfer of records.transfers) {
    requireReference(accountIds, transfer.fromAccountId, 'source account', `Transfer "${transfer.id}"`);
    requireReference(accountIds, transfer.toAccountId, 'destination account', `Transfer "${transfer.id}"`);
    if (transfer.fromAccountId === transfer.toAccountId) throw new Error(`Transfer "${transfer.id}" uses the same source and destination account.`);
    const source = accountRecords.get(transfer.fromAccountId);
    const destination = accountRecords.get(transfer.toAccountId);
    if ((source.currency || 'INR') !== (destination.currency || 'INR')) {
      throw new Error(`Transfer "${transfer.id}" uses accounts with different currencies.`);
    }
  }
  for (const payment of records.creditCardPayments) {
    requireReference(cardIds, payment.cardId, 'credit card', `Payment "${payment.id}"`);
    requireReference(accountIds, payment.accountId, 'account', `Payment "${payment.id}"`);
    if ((cardRecords.get(payment.cardId).currency || 'INR') !== (accountRecords.get(payment.accountId).currency || 'INR')) {
      throw new Error(`Payment "${payment.id}" uses mismatched card and account currencies.`);
    }
  }
  for (const activity of records.accountTransactions) {
    requireReference(accountIds, activity.accountId, 'account', `Account activity "${activity.id}"`);
    requireReference(incomingReferences.transfers, activity.transferId, 'transfer', `Account activity "${activity.id}"`);
    requireReference(incomingReferences.creditCardPayments, activity.creditCardPaymentId, 'credit card payment', `Account activity "${activity.id}"`);
    if (!['debit', 'credit'].includes(activity.direction)) {
      throw new Error(`Account activity "${activity.id}" has an invalid direction.`);
    }
  }
  for (const settlement of records.settlements) {
    requireReference(peopleIds, settlement.fromPersonId, 'payer', `Settlement "${settlement.id}"`);
    requireReference(peopleIds, settlement.toPersonId, 'receiver', `Settlement "${settlement.id}"`);
  }
  for (const occurrence of records.recurringOccurrences) {
    if (!incomingReferences.recurringTemplates.has(occurrence.templateId)) throw new Error(`Occurrence "${occurrence.id}" references a missing recurring template.`);
  }
  for (const completion of records.completions) {
    if (!incomingReferences.habits.has(completion.habitId)) throw new Error(`Completion "${completion.id}" references a missing habit.`);
  }
  validateReservations(accountRecords, [...(existingCollections.savingsGoals || []), ...collections.savingsGoals]);
  for (const contribution of records.goalContributions) {
    requireReference(accountIds, contribution.accountId, 'account', `Goal contribution "${contribution.id}"`);
    if (!incomingReferences.savingsGoals.has(contribution.goalId)) throw new Error(`Goal contribution "${contribution.id}" references a missing savings goal.`);
  }
  return {
    collections,
    conflicts,
    schemaVersion: input.schemaVersion,
    dataVersion: input.dataVersion,
    preferences: input.preferences && typeof input.preferences === 'object' && !Array.isArray(input.preferences)
      ? { inApp: input.preferences.inApp === true, browser: input.preferences.browser === true }
      : null,
  };
}

export function csvEscape(value) {
  const text = value == null ? '' : String(value);
  const safeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safeText) ? `"${safeText.replaceAll('"', '""')}"` : safeText;
}

export function recordsToCsv(records, columns) {
  return [
    columns.map((column) => csvEscape(column.label)).join(','),
    ...records.map((record) => columns.map((column) => csvEscape(record[column.key])).join(',')),
  ].join('\r\n');
}
