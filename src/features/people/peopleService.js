import { createRecord, updateRecord } from '../../services/firestoreService';

export function saveSettlement(uid, values) {
  return createRecord(uid, 'settlements', {
    ...values,
    status: values.settledPaise <= 0
      ? 'open'
      : values.settledPaise >= values.amountPaise
        ? 'settled'
        : 'partial',
    settledAt: values.settledPaise >= values.amountPaise ? values.date : null,
  });
}

export function updatePersonStatus(uid, personId, status) {
  return updateRecord(uid, 'people', personId, { status });
}
