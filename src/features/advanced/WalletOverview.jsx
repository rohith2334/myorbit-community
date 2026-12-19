import { useState } from 'react';
import {
  ArrowLeftRight, CalendarDays, CircleHelp, CreditCard, Gift, GraduationCap, Heart, History,
  Home, Landmark, Pencil, Plane, Plus, Smartphone, Target, WalletCards,
} from 'lucide-react';
import { Button, Card, EmptyState, ErrorState, IconButton, PageHeader, ProgressBar } from '../../components/ui';
import { useAuth } from '../../hooks/useAuth';
import { useFirestoreCollection } from '../../hooks/useFirestoreCollection';
import { updateWalletRecord } from './advancedService';
import { calculateGoalProgress } from './financeUtils';
import { availableCredit, availableDebit, isActive, isDebit, unlinkedSavings, walletMoney, walletTotals } from './wallet';
import { GoalFunding, WalletEditor, WalletPayment } from './WalletForms';
import { WalletHistory } from './WalletHistory';
import car from './covers/car.svg';
import beach from './covers/beach.svg';
import rain from './covers/rain.svg';

const scenes = { Car: car, Beach: beach, 'Rainy day': rain };
const symbols = { Gift, Home, Education: GraduationCap, Phone: Smartphone, Health: Heart, Travel: Plane };
const tones = { Car: 'sky', Beach: 'sand', 'Rainy day': 'mint', Home: 'mint', Gift: 'sand', Health: 'sand', Education: 'sky', Phone: 'sky' };

function BankMark({ item, credit }) {
  const bank = [item.name, item.institution, item.nickname, item.bankName].join(' ');
  if (/\bhdfc\b/i.test(bank)) return (
    <svg viewBox="0 0 28 28" aria-hidden="true">
      <path fill="#e11e35" fillRule="evenodd" d="M2 2H26V26H2ZM7 7V21H21V7Z" />
      <path stroke="white" strokeWidth="2" d="M1 14H27M14 1V27" /><path fill="#034381" d="M10 10H18V18H10Z" />
    </svg>
  );
  if (/\bsbi\b/i.test(bank)) return (
    <svg viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="14" r="12" fill="#00a6df" /><circle cx="14" cy="14" r="3.8" fill="white" />
      <path stroke="white" strokeWidth="2" d="M14 15V28" />
    </svg>
  );
  if (/\bicici\b/i.test(bank)) return (
    <svg viewBox="0 0 28 28" aria-hidden="true">
      <ellipse fill="#a32b25" cx="14" cy="14" rx="9" ry="14" transform="rotate(35 14 14)" />
      <path d="M4 23Q8 2 23 4Q12 6 4 23" fill="#ffb326" /><circle fill="white" cx="18" cy="8" r="2" />
      <path d="M16 11Q7 25 16 20Q11 26 9 22Q8 18 13 12Z" fill="white" />
    </svg>
  );
  return credit ? <CreditCard /> : <Landmark />;
}

function AccountBox({ item, index, credit = false, open }) {
  const name = credit ? item.nickname || item.name || item.bankName : item.name;
  const isCard = credit || !isDebit(item);
  const collection = credit ? 'creditCards' : 'accounts';
  const money = (value) => walletMoney(value, item.currency);
  const confirmed = credit || (isDebit(item) && item.balanceReliable);
  return (
    <Card className={'wallet-account ' + (credit ? 'violet' : index % 2 ? 'mint' : 'sky')}>
      <svg className="wallet-waves" viewBox="0 0 200 180" preserveAspectRatio="none" aria-hidden="true">
        {Array.from({ length: 17 }, (_, i) => (
          <path key={i} d={`M ${60+i*7} -12 C ${205+i*5} 44, ${47+i*7} 130, 230 ${169-i*5}`} stroke="currentColor" opacity={0.28+i*0.024} fill="none" />
        ))}
      </svg>
      <div className="wallet-row">
        <span className="wallet-bank"><BankMark item={item} credit={credit} /></span>
        <div className="wallet-name"><h3>{name}</h3><small>{credit ? [item.bankName, 'Credit card'].filter(Boolean).join(' · ') : isDebit(item) ? 'Debit account' : 'Legacy credit entry'}</small></div>
        <IconButton label={'History for ' + name} onClick={() => open({ type: 'history', collection, item })}><History size={16} /></IconButton>
        {!isCard && <IconButton label={'Edit ' + name} onClick={() => open({ type: 'edit', collection, item })}><Pencil size={16} /></IconButton>}
      </div>
      {confirmed ? <>
        <div className="wallet-available">
          <small>{credit ? 'Available credit' : 'Available to spend'}</small>
          <strong>{money(credit ? availableCredit(item) : availableDebit(item))}</strong>
        </div>
        <div className="wallet-split">
          <div><small>{credit ? 'Credit limit' : 'Bank balance'}</small><b>{money(credit ? item.limitPaise : item.currentBalancePaise)}</b></div>
          <div><small>{credit ? 'Outstanding' : 'Reserved'}</small><b>{money(credit ? item.outstandingPaise : item.reservedPaise || 0)}</b></div>
        </div>
        {!credit && item.balanceTargetPaise > 0 && <small>Balance target · {money(item.balanceTargetPaise)}</small>}
      </> : <p>{isDebit(item) ? 'Edit to confirm the current balance and start tracking.' : 'Excluded from totals. Add this as a credit card, then archive this entry.'}</p>}
      {isCard && <div className="wallet-row">
        {credit && item.outstandingPaise > 0 && <button type="button" className="wallet-link" onClick={() => open({ type: 'payment', item })}>Record payment</button>}
        <button type="button" className="wallet-link wallet-edit-card" aria-label={'Edit ' + name} onClick={() => open({ type: 'edit', collection, item })}>
          <Pencil size={14} />Edit card
        </button>
      </div>}
    </Card>
  );
}

function GoalBox({ goal, open }) {
  const { savedPaise, targetPaise, remainingPaise, progress } = calculateGoalProgress(goal);
  const unlinked = unlinkedSavings(goal);
  const cover = goal.cover || 'Other';
  const Icon = symbols[cover] || Target;
  const edit = { item: goal, collection: 'savingsGoals' };
  return (
    <Card className={'wallet-goal ' + (tones[cover] || 'violet')}>
      <div className="wallet-art">
        {scenes[cover] ? <img src={scenes[cover]} alt="" /> : <Icon size={54} aria-hidden="true" />}
        <IconButton label={'Edit ' + goal.name} onClick={() => open({ ...edit, type: 'edit' })}><Pencil size={15} /></IconButton>
        <IconButton label={'History for ' + goal.name} onClick={() => open({ ...edit, type: 'history' })}><History size={16} /></IconButton>
      </div>
      <div className="wallet-goal-body">
        <div className="wallet-row"><h3>{goal.name}</h3><span>{progress}%</span></div>
        <ProgressBar value={progress} label={goal.name + ' saved'} />
        <div><strong>{walletMoney(savedPaise)}</strong> of {walletMoney(targetPaise)}</div>
        {unlinked > 0 && <small>{walletMoney(unlinked)} in unlinked savings</small>}
        <div className="wallet-actions">
          <Button variant="secondary" aria-label={'Add money to ' + goal.name} disabled={!remainingPaise}
            onClick={() => open({ type: 'fund', item: goal })}>
            {remainingPaise ? <><Plus size={16} />Add money</> : 'Goal reached'}
          </Button>
          <Button variant="secondary" aria-label={'Release money from ' + goal.name} disabled={!savedPaise}
            onClick={() => open({ type: 'release', item: goal })}>Release</Button>
        </div>
      </div>
    </Card>
  );
}

export function WalletOverview({ privacyButton, lockButton, children }) {
  const { user } = useAuth();
  const accounts = useFirestoreCollection('accounts', null);
  const cards = useFirestoreCollection('creditCards', null);
  const goals = useFirestoreCollection('savingsGoals', null);
  const [modal, open] = useState(null);
  const [scheduled, setScheduled] = useState(false);
  const [error, setError] = useState('');
  const close = () => open(null);
  const states = [accounts, cards, goals];
  const loadError = states.find((state) => state.error)?.error;
  if (loadError) return <ErrorState message={loadError} />;
  if (states.some((state) => state.loading)) return <div className="loading-inline">Loading accounts &amp; goals…</div>;

  const active = accounts.records.filter(isActive);
  const debit = active.filter(isDebit);
  const credit = cards.records.filter(isActive);
  const buckets = goals.records.filter(isActive);
  const archived = Object.entries({ accounts, creditCards: cards, savingsGoals: goals }).flatMap(([collection, state]) =>
    state.records.filter((item) => item.status === 'archived').map((item) => ({ item, collection })));
  const { reserved } = walletTotals(debit, credit);
  const currentGoal = buckets.find((goal) => goal.id === modal?.item?.id);

  async function restore(collection, item) {
    setError('');
    try {
      await updateWalletRecord(user.uid, collection, item, { status: 'active' });
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <div className="wallet-page">
      <PageHeader title="Accounts & goals" description="Your bank balances, available credit and savings in one place."
        action={<div className="wallet-actions">
          {lockButton}{privacyButton}
          <Button onClick={() => open({ type: 'edit', collection: 'accounts' })}><Plus size={16} />Add account</Button>
        </div>} />
      <div className="wallet-grid">
        {active.map((item, index) => <AccountBox key={item.id} item={item} index={index} open={open} />)}
        {credit.map((item) => <AccountBox key={item.id} item={item} credit open={open} />)}
      </div>
      {!active.length && !credit.length && <Card><EmptyState title="No accounts yet" description="Add a debit account or credit card to start tracking balances." icon={WalletCards} /></Card>}

      <div className="wallet-row wallet-goal-heading">
        <div><h2>Goal buckets</h2>
          {buckets.length > 0 && <small>{walletMoney(reserved)} reserved across {buckets.length} {buckets.length === 1 ? 'goal' : 'goals'}</small>}
        </div>
        <Button variant="secondary" onClick={() => open({ type: 'edit', collection: 'savingsGoals' })}><Plus size={16} />New goal</Button>
      </div>
      <div className="wallet-grid">
        {buckets.map((goal) => <GoalBox key={goal.id} goal={goal} open={open} />)}
      </div>
      {!buckets.length && <Card><EmptyState title="What are you saving for?" description="Create a goal, then set aside money from your debit accounts." icon={Target} /></Card>}
      <p className="wallet-note"><CircleHelp size={16} />Setting money aside changes what’s available to spend. Your bank balance stays the same.</p>
      <div className="wallet-actions wallet-tools">
        {debit.length > 1 && <Button variant="secondary" onClick={() => open({ type: 'transfer' })}><ArrowLeftRight size={16} />Transfer</Button>}
        <Button variant="secondary" aria-expanded={scheduled} onClick={() => setScheduled(!scheduled)}><CalendarDays size={16} />Recurring &amp; subscriptions</Button>
      </div>
      {scheduled && children}
      {archived.length > 0 && <details className="wallet-archive">
        <summary>Archived ({archived.length})</summary>
        {error && <p role="alert" className="inline-error">{error}</p>}
        {archived.map(({ collection, item }) => <div className="wallet-row" key={collection + item.id}>
          <span>{collection === 'creditCards' ? item.nickname || item.name : item.name}</span>
          <Button variant="secondary" onClick={() => restore(collection, item)}>Restore</Button>
        </div>)}
      </details>}

      {modal?.type === 'edit' && <WalletEditor collection={modal.collection} item={modal.item} onClose={close} />}
      {(modal?.type === 'fund' || modal?.type === 'release') && currentGoal && (
        <GoalFunding goal={currentGoal} accounts={debit} release={modal.type === 'release'} onClose={close} />
      )}
      {(modal?.type === 'transfer' || modal?.type === 'payment') && (
        <WalletPayment accounts={debit} card={modal.item} onClose={close} />
      )}
      {modal?.type === 'history' && <WalletHistory collection={modal.collection} item={modal.item} accounts={active} onClose={close} />}
    </div>
  );
}
