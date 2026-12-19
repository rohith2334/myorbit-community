export function splitAmountByPercentages(totalPaise, percentages) {
  if (!Number.isInteger(totalPaise) || totalPaise < 0) {
    throw new Error('Total amount must be a non-negative integer number of paise.');
  }
  if (!percentages.length) throw new Error('Select at least one participant.');
  const totalBasisPoints = percentages.reduce((sum, item) => {
    const basisPoints = Math.round(Number(item.percentage) * 100);
    if (!Number.isInteger(basisPoints) || basisPoints < 0) {
      throw new Error('Participant percentages must be non-negative.');
    }
    return sum + basisPoints;
  }, 0);
  if (totalBasisPoints !== 10000) {
    throw new Error('Participant percentages must add up to exactly 100%.');
  }
  const allocations = percentages.map((item, index) => {
    const exact = (totalPaise * Math.round(Number(item.percentage) * 100)) / 10000;
    return { ...item, index, amountPaise: Math.floor(exact), fraction: exact % 1 };
  });
  let remainder = totalPaise - allocations.reduce((sum, item) => sum + item.amountPaise, 0);
  const remainderOrder = [...allocations].sort((left, right) => right.fraction - left.fraction || left.index - right.index);
  for (let index = 0; index < remainder; index += 1) {
    remainderOrder[index].amountPaise += 1;
  }
  return allocations.map((item) => {
    const result = { ...item };
    delete result.index;
    delete result.fraction;
    return result;
  });
}

export function validateParticipants(membersPresent, participants) {
  const count = Number(membersPresent);
  if (!Number.isInteger(count) || count < 1) {
    throw new Error('Members present must be a positive whole number.');
  }
  const ids = participants.map((participant) => participant.personId);
  if (new Set(ids).size !== ids.length) {
    throw new Error('A participant can only be selected once.');
  }
  if (participants.length > count) {
    throw new Error('Selected participants cannot exceed the number of members present.');
  }
  if (participants.some((participant) => !participant.personId)) {
    throw new Error('Every participant must be an existing person.');
  }
  return {
    membersPresent: count,
    participantsKnown: participants.length,
    unidentifiedAttendees: count - participants.length,
    sharesKnown: participants.length === count,
  };
}

export function buildExpenseShares(totalPaise, splitType, participants, membersPresent = participants.length) {
  if (!Number.isInteger(totalPaise) || totalPaise < 0) {
    throw new Error('Total amount must be a non-negative integer number of paise.');
  }
  if (new Set(participants.map((participant) => participant.personId)).size !== participants.length) {
    throw new Error('A participant can only be selected once.');
  }
  const memberCount = Number(membersPresent);
  if (!Number.isInteger(memberCount) || memberCount < 1 || participants.length > memberCount) {
    throw new Error('Known participants cannot exceed the number of members present.');
  }
  const unidentifiedAttendees = memberCount - participants.length;
  if (splitType === 'equal') {
    const baseShare = Math.floor(totalPaise / memberCount);
    const remainder = totalPaise % memberCount;
    const participantShares = participants.map((participant, index) => ({
      personId: participant.personId,
      amountPaise: baseShare + (index < remainder ? 1 : 0),
    }));
    const identifiedTotal = participantShares.reduce((sum, share) => sum + share.amountPaise, 0);
    return {
      participantShares,
      unidentifiedAttendees,
      unidentifiedSharePaise: totalPaise - identifiedTotal,
      unidentifiedSharePercentage: memberCount
        ? Math.round((unidentifiedAttendees / memberCount) * 10000) / 100
        : 0,
    };
  }
  if (splitType === 'custom') {
    const participantShares = participants.map((participant) => ({
      personId: participant.personId,
      amountPaise: Number(participant.amountPaise),
    }));
    if (participantShares.some((share) => !Number.isInteger(share.amountPaise) || share.amountPaise < 0)) {
      throw new Error('Each custom share must be a non-negative whole number of paise.');
    }
    const knownTotal = participantShares.reduce((sum, share) => sum + share.amountPaise, 0);
    if (knownTotal > totalPaise || (!unidentifiedAttendees && knownTotal !== totalPaise)) {
      throw new Error('Custom shares must add up to the total expense amount.');
    }
    return {
      participantShares,
      unidentifiedAttendees,
      unidentifiedSharePaise: totalPaise - knownTotal,
      unidentifiedSharePercentage: totalPaise
        ? Math.round(((totalPaise - knownTotal) / totalPaise) * 10000) / 100
        : 0,
    };
  }
  if (splitType === 'percentage') {
    const knownPercentage = participants.reduce((sum, participant) => sum + Number(participant.percentage || 0), 0);
    if (knownPercentage > 100 || (!unidentifiedAttendees && Math.round(knownPercentage * 100) !== 10000)) {
      throw new Error('Participant percentages must add up to 100% when all participants are identified.');
    }
    const unknownPercentage = Math.round((100 - knownPercentage) * 100) / 100;
    const shares = splitAmountByPercentages(totalPaise, [
      ...participants,
      ...(unidentifiedAttendees ? [{ personId: '__unidentified__', percentage: unknownPercentage }] : []),
    ]);
    return {
      participantShares: shares
        .filter((share) => share.personId !== '__unidentified__')
        .map((share) => ({
          personId: share.personId,
          amountPaise: share.amountPaise,
          percentage: Number(share.percentage),
        })),
      unidentifiedAttendees,
      unidentifiedSharePaise: shares.find((share) => share.personId === '__unidentified__')?.amountPaise || 0,
      unidentifiedSharePercentage: unidentifiedAttendees ? unknownPercentage : 0,
    };
  }
  throw new Error('Choose a supported split type.');
}

export function getPayerAnalytics(expenses, people, fromDate = '', toDate = '') {
  const scoped = expenses.filter((expense) =>
    (!fromDate || expense.date >= fromDate) &&
    (!toDate || expense.date <= toDate),
  );
  const totals = new Map();
  for (const expense of scoped) {
    const payerId = expense.paidByPersonId || 'unknown';
    const payer = totals.get(payerId) || {
      personId: payerId,
      name: people.find((person) => person.id === payerId)?.name || 'Unknown payer',
      totalPaidPaise: 0,
      transactions: 0,
      categories: {},
    };
    payer.totalPaidPaise += Number(expense.amountPaise) || 0;
    payer.transactions += 1;
    payer.categories[expense.categoryId || 'other'] =
      (payer.categories[expense.categoryId || 'other'] || 0) + (Number(expense.amountPaise) || 0);
    totals.set(payerId, payer);
  }
  return [...totals.values()]
    .map((payer) => ({
      ...payer,
      averagePaise: payer.transactions ? Math.round(payer.totalPaidPaise / payer.transactions) : 0,
    }))
    .sort((left, right) => right.totalPaidPaise - left.totalPaidPaise);
}

export function getKnownGroupShares(expenses) {
  return expenses.flatMap((expense) =>
    (isGroupExpense(expense) ? expense.participantShares || [] : []).map((share) => ({
      expenseId: expense.id,
      date: expense.date,
      title: expense.title,
      payerId: expense.paidByPersonId || '',
      personId: share.personId,
      amountPaise: share.amountPaise,
    })),
  );
}

export function isGroupExpense(expense) {
  const participants = expense.participants || [];
  return Number(expense.membersPresent || 1) > 1 ||
    participants.length > 1 ||
    Boolean(expense.paidByPersonId && participants.some((participant) =>
      participant.personId !== expense.paidByPersonId,
    ));
}

function getValidSettlementShares(expense, people) {
  const shares = expense.participantShares;
  if (!Array.isArray(shares) || shares.length === 0) return null;
  if (
    Number(expense.unidentifiedAttendees || 0) > 0 ||
    shares.length !== Number(expense.membersPresent || shares.length)
  ) return null;
  if (shares.some((share) => !share.personId || !Number.isInteger(share.amountPaise))) return null;
  if (new Set(shares.map((share) => share.personId)).size !== shares.length) return null;
  if (shares.reduce((sum, share) => sum + share.amountPaise, 0) !== expense.amountPaise) return null;
  const payerId = expense.paidByPersonId;
  if (!payerId || !people.some((person) => person.id === payerId) ||
    shares.some((share) => !people.some((person) => person.id === share.personId))) return null;
  return shares;
}

export function getSettlementTransactions(expenses, people, personId, currentUserId) {
  return expenses.flatMap((expense) => {
    const shares = getValidSettlementShares(expense, people);
    if (!shares) return [];
    const payerId = expense.paidByPersonId;
    let counterpartyShare;
    let direction;
    if (payerId === currentUserId) {
      counterpartyShare = shares.find((share) => share.personId === personId);
      direction = 1;
    } else if (payerId === personId) {
      counterpartyShare = shares.find((share) => share.personId === currentUserId);
      direction = -1;
    }
    if (!counterpartyShare || counterpartyShare.amountPaise === 0) return [];
    return [{
      expenseId: expense.id,
      date: expense.date,
      title: expense.title,
      amountPaise: direction * counterpartyShare.amountPaise,
    }];
  }).sort((left, right) => right.date.localeCompare(left.date));
}

export function calculateSettlementBalances(expenses, people, currentUserId) {
  const balances = new Map();
  for (const expense of expenses) {
    const shares = getValidSettlementShares(expense, people);
    if (!shares) continue;
    const payerId = expense.paidByPersonId;
    for (const share of shares) {
      if (share.personId === payerId) continue;
      const key = [share.personId, payerId].sort().join(':');
      const direction = share.personId === key.split(':')[0] ? 1 : -1;
      const entry = balances.get(key) || {
        personAId: key.split(':')[0],
        personBId: key.split(':')[1],
        amountPaise: 0,
      };
      entry.amountPaise += direction * share.amountPaise;
      balances.set(key, entry);
    }
  }
  return [...balances.values()]
    .filter((entry) => entry.amountPaise !== 0)
    .map((entry) => ({
      ...entry,
      fromPersonId: entry.amountPaise > 0 ? entry.personAId : entry.personBId,
      toPersonId: entry.amountPaise > 0 ? entry.personBId : entry.personAId,
      amountPaise: Math.abs(entry.amountPaise),
      involvesCurrentUser: entry.personAId === currentUserId || entry.personBId === currentUserId,
    }));
}

export function calculateOutstandingSettlement(settlement) {
  const amountPaise = Math.max(0, Number(settlement.amountPaise) || 0);
  const settledPaise = Math.min(amountPaise, Math.max(0, Number(settlement.settledPaise) || 0));
  return { amountPaise, settledPaise, outstandingPaise: amountPaise - settledPaise };
}
