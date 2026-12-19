import { formatINR } from '../expenses/money';

export function walletMoney(paise, currency = 'INR') {
  return formatINR(paise, { currency, minimumFractionDigits: paise % 100 ? 2 : 0 });
}

export const isActive = (record) => !record.status || record.status === 'active';
export const isDebit = (account) => account.type !== 'Credit card';
export const isInr = (record) => (record.currency || 'INR') === 'INR';
export const canReserve = (account) => isActive(account) && isDebit(account) && isInr(account) && account.balanceReliable;
export const availableDebit = (account) => account.currentBalancePaise - (account.reservedPaise || 0);
export const availableCredit = (card) => Math.max(0, card.limitPaise - card.outstandingPaise);

const sum = (values) => values.reduce((total, value) => total + value, 0);
export const unlinkedSavings = (goal) => (goal.savedPaise || 0) - sum(Object.values(goal.allocations || {}));

export function walletTotals(accounts, cards) {
  const debit = accounts.filter(canReserve);
  const creditCards = cards.filter((card) => isActive(card) && isInr(card));
  const bank = sum(debit.map((account) => account.currentBalancePaise));
  const reserved = sum(debit.map((account) => account.reservedPaise || 0));
  const owed = sum(creditCards.map((card) => card.outstandingPaise));
  return {
    bank, reserved, owed, available: bank - reserved, net: bank - owed,
    limit: sum(creditCards.map((card) => card.limitPaise)),
    credit: sum(creditCards.map(availableCredit)),
    excluded: accounts.filter(isActive).length + cards.filter(isActive).length - debit.length - creditCards.length,
  };
}

// Check the net change, including reversals of the original amount when editing.
export function accountChange(account, delta) {
  const balance = (account.currentBalancePaise || 0) + delta;
  if (!Number.isSafeInteger(balance)) throw new Error('Invalid account balance.');
  if (delta < 0 && account.reservedPaise > 0 && balance < account.reservedPaise) {
    throw new Error('This would spend money reserved for goals. Release some savings first.');
  }
  if (delta < 0 && account.preventOverdraft && balance < 0) {
    throw new Error('This exceeds the available account balance.');
  }
  return balance;
}

export function cardChange(card, delta) {
  const outstanding = Math.max(0, (card.outstandingPaise || 0) + delta);
  if (!Number.isSafeInteger(outstanding)) throw new Error('Invalid card balance.');
  if (delta > 0 && card.limitPaise > 0 && outstanding > card.limitPaise) {
    throw new Error('This exceeds the available credit on this card.');
  }
  return outstanding;
}

export function validateWalletEdit(collection, current, changes) {
  const next = { ...current, ...changes };
  if (collection === 'accounts' && current.reservedPaise > 0 &&
    (!canReserve(next) || next.currentBalancePaise < current.reservedPaise)) {
    throw new Error('Release the money reserved for goals before making this change.');
  }
  if (collection === 'savingsGoals') {
    if (!isActive(next) && Object.keys(current.allocations || {}).length) {
      throw new Error('Release the money reserved for this goal before archiving it.');
    }
    if (changes.targetPaise !== undefined && next.targetPaise < current.savedPaise) {
      throw new Error('The target cannot be lower than the amount already saved.');
    }
  }
}

// The goal tracks each source. Each account holds its total so simultaneous
// expenses and contributions contend on the same Firestore document.
export function goalChange(goal, account, amountPaise, kind) {
  if (!isActive(goal)) throw new Error('This goal is archived.');
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) throw new Error('Enter a positive amount.');
  if (!['contribution', 'withdrawal'].includes(kind)) throw new Error('Choose a valid goal activity.');
  const adding = kind === 'contribution';
  const delta = adding ? amountPaise : -amountPaise;
  const savedPaise = (goal.savedPaise || 0) + delta;
  const allocations = { ...goal.allocations };
  if (!account) {
    if (adding) throw new Error('Select a debit account.');
    if (amountPaise > unlinkedSavings(goal)) throw new Error('This exceeds the unlinked savings.');
    return { savedPaise, allocations };
  }
  if (!canReserve(account)) throw new Error('Select an active INR debit account with a confirmed balance.');
  if (adding && amountPaise > availableDebit(account)) throw new Error('This exceeds the available debit balance.');
  if (adding && savedPaise > goal.targetPaise) throw new Error('This would exceed your goal target.');
  const held = Object.hasOwn(allocations, account.id) ? allocations[account.id] : 0;
  const reservedPaise = (account.reservedPaise || 0) + delta;
  if (held + delta < 0 || reservedPaise < 0 || savedPaise < 0) throw new Error('This exceeds what this account contributed.');
  if (held + delta) allocations[account.id] = held + delta;
  else delete allocations[account.id];
  return { savedPaise, allocations, reservedPaise };
}

export function validateReservations(accounts, goals) {
  const totals = new Map();
  for (const goal of goals) {
    const allocations = goal.allocations ?? {};
    if (Array.isArray(allocations) || typeof allocations !== 'object') throw new Error('Invalid goal reservations.');
    for (const [id, amount] of Object.entries(allocations)) {
      if (!Number.isSafeInteger(amount) || amount <= 0 || !isActive(goal)) throw new Error('Invalid goal reservation.');
      if (!accounts.has(id) || !canReserve(accounts.get(id))) throw new Error('Missing or ineligible goal account.');
      totals.set(id, (totals.get(id) || 0) + amount);
    }
    if (unlinkedSavings(goal) < 0) throw new Error('Goal reservations exceed the saved amount.');
  }
  for (const [id, account] of accounts) {
    const reserved = totals.get(id) || 0;
    if ((account.reservedPaise ?? 0) !== reserved || (reserved && reserved > account.currentBalancePaise)) {
      throw new Error('Account and goal reservations do not match. Restore the linked accounts and goals together.');
    }
  }
}
