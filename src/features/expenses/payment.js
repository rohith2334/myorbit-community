import { isActive, isDebit } from '../advanced/wallet';

function debitMethod(account) {
  const type = (account?.type || '').toLowerCase();
  if (type.includes('cash')) return 'Cash';
  if (type.includes('upi')) return 'UPI';
  if (type.includes('debit')) return 'Debit Card';
  return 'Bank Transfer';
}

export function paymentFields(record, accounts = [], defaultMethod = 'Other') {
  if (record?.creditCardId) {
    return { accountId: '', creditCardId: record.creditCardId, paymentMethod: 'Credit Card' };
  }
  const accountId = record?.accountId || '';
  const paymentMethod = record?.paymentMethod ||
    (accountId ? debitMethod(accounts.find((item) => item.id === accountId)) : defaultMethod);
  return { accountId, creditCardId: '', paymentMethod };
}

export function paymentChoices(value, accounts, creditCards = [], currency = 'INR') {
  const currencyNote = ({ currency: unit = 'INR' }) => unit === currency ? '' : unit + ' only';
  const sources = [
    ...accounts.filter(isActive).map((account) => ({
      key: 'account:' + account.id,
      name: account.name,
      kind: isDebit(account) ? 'Debit' : 'Credit',
      reason: isDebit(account) ? currencyNote(account) : 'Legacy entry',
      payment: { accountId: account.id, creditCardId: '', paymentMethod: debitMethod(account) },
    })),
    ...creditCards.filter(isActive).map((card) => ({
      key: 'card:' + card.id,
      name: card.nickname || card.name || card.bankName,
      kind: 'Credit',
      reason: currencyNote(card),
      payment: paymentFields({ creditCardId: card.id }),
    })),
  ];
  const selected = value.accountId ? 'account:' + value.accountId : value.creditCardId ? 'card:' + value.creditCardId : '';
  const unavailable = !!selected && !sources.some((item) => item.key === selected && !item.reason);
  return { sources, selected, unavailable, currency, paymentMethod: value.paymentMethod };
}
