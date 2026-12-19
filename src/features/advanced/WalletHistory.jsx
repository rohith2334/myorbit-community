import { useState } from 'react';
import { addMonths, format } from 'date-fns';
import { Archive } from 'lucide-react';
import { Button, Modal } from '../../components/ui';
import { useAuth } from '../../hooks/useAuth';
import { useFirestoreCollections } from '../../hooks/useFirestoreCollections';
import { getCalendarToday } from '../shared/dateUtils';
import { calculateCreditUtilization, calculateGoalProgress } from './financeUtils';
import { updateWalletRecord } from './advancedService';
import { walletMoney } from './wallet';

const historySources = {
  accounts: ['expenses', 'income', 'accountTransactions'],
  creditCards: ['expenses', 'creditCardPayments'],
  savingsGoals: ['goalContributions'],
};

function entries(collection, id, data, accounts) {
  const rows = [];
  for (const name of historySources[collection]) {
    for (const entry of data[name] || []) {
      let label;
      if (collection === 'savingsGoals') {
        if (entry.goalId !== id) continue;
        const account = accounts.find((a) => a.id === entry.accountId);
        label = (entry.kind === 'withdrawal' ? 'Release' : 'Contribution') + ' · ' + (account?.name || (entry.accountId ? 'Archived account' : 'Unlinked'));
      } else if (collection === 'creditCards') {
        if ((entry.creditCardId || entry.cardId) !== id) continue;
        label = name === 'expenses' ? entry.title : 'Card payment';
      } else {
        if (entry.accountId !== id) continue;
        const direction = entry.direction === 'credit' ? 'in' : 'out';
        label = name === 'accountTransactions'
          ? (entry.transferId ? 'Transfer ' + direction : 'Card payment')
          : (name === 'expenses' ? 'Expense' : 'Income') + ' · ' + entry.title;
      }
      rows.push({ ...entry, label, key: name + entry.id });
    }
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date));
}

export function WalletHistory({ collection, item, accounts, onClose }) {
  const { user } = useAuth();
  const { loading, records, errors } = useFirestoreCollections(historySources[collection]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const rows = entries(collection, item.id, records, accounts);
  const loadError = Object.values(errors).find(Boolean);
  const { remainingPaise, estimatedCompletionMonths } = calculateGoalProgress(item);
  const money = (amount) => walletMoney(amount, item.currency);
  async function archive() {
    setBusy(true);
    try {
      await updateWalletRecord(user.uid, collection, item, { status: 'archived' });
      onClose();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <Modal open title={(collection === 'creditCards' ? item.nickname || item.name : item.name) + ' · History'} onClose={onClose}>
      <div className="form-stack">
        {collection === 'savingsGoals' && <div className="wallet-preview">
          {item.description && <span>{item.description}</span>}
          <div>Remaining <b>{money(remainingPaise)}</b></div>
          {item.targetDate && <div>Target date <b>{item.targetDate}</b></div>}
          {estimatedCompletionMonths > 0 && <div>Estimated completion <b>{format(addMonths(getCalendarToday(), estimatedCompletionMonths), 'MMM yyyy')}</b></div>}
          {Object.entries(item.allocations || {}).map(([id, amount]) =>
            <div key={id}>{accounts.find((a) => a.id === id)?.name || 'Account'}<b>{money(amount)}</b></div>)}
        </div>}
        {collection === 'creditCards' && <div className="wallet-preview">
          <div>Utilization <b>{calculateCreditUtilization(item.outstandingPaise, item.limitPaise)}%</b></div>
          {item.statementDate && <div>Statement day <b>{item.statementDate}</b></div>}
          {item.dueDate && <div>Due day <b>{item.dueDate}</b></div>}
        </div>}
        {loading ? 'Loading history…' : loadError || (!rows.length && 'No activity yet.')}
        {rows.map((row) => <div className="person-expense-row" key={row.key}>
          <span>{row.date} · {row.label}</span><strong>{money(row.amountPaise)}</strong>
        </div>)}
        {error && <p role="alert" className="inline-error">{error}</p>}
        <Button variant="secondary" disabled={busy} onClick={archive}><Archive size={15} />Archive</Button>
      </div>
    </Modal>
  );
}
