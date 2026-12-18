export function rupeesToPaise(value) {
  const normalized = String(value).trim();
  if (!/^\d+(\.\d{0,2})?$/.test(normalized)) {
    throw new Error('Enter an amount with at most two decimal places.');
  }
  const [whole, fraction = ''] = normalized.split('.');
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise)) {
    throw new Error('Amount is too large to represent safely.');
  }
  return paise;
}

export function paiseToRupees(paise) {
  return Number(paise || 0) / 100;
}

export function formatINR(paise, options = {}) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
    ...options,
  }).format(paiseToRupees(paise));
}

export function splitAmountEqually(totalPaise, membersPresent) {
  if (!Number.isInteger(totalPaise) || totalPaise < 0) {
    throw new Error('Total amount must be a non-negative integer number of paise.');
  }
  if (!Number.isInteger(membersPresent) || membersPresent < 1) {
    throw new Error('Members present must be a positive whole number.');
  }
  const baseShare = Math.floor(totalPaise / membersPresent);
  const remainder = totalPaise % membersPresent;
  return Array.from(
    { length: membersPresent },
    (_, index) => baseShare + (index < remainder ? 1 : 0),
  );
}

export function calculatePerPersonAmount(totalPaise, membersPresent) {
  const shares = splitAmountEqually(totalPaise, membersPresent);
  return shares[0] || 0;
}
