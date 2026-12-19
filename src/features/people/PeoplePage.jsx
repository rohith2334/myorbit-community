import { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { Archive, Download, Pencil, Plus, RotateCcw, Users, WalletCards } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useFirestoreCollection } from '../../hooks/useFirestoreCollection';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  MetricCard,
  Modal,
  PageHeader,
  Tabs,
} from '../../components/ui';
import { formatINR, rupeesToPaise } from '../expenses/money';
import { calculateOutstandingSettlement, calculateSettlementBalances, getKnownGroupShares, getPayerAnalytics, getSettlementTransactions } from '../expenses/groupUtils';
import { personSchema, settlementSchema, parseForm } from '../shared/validation';
import { getCalendarDateKey } from '../shared/dateUtils';
import { ensureCurrentUserPerson, savePerson } from '../expenses/expensesService';
import { saveSettlement, updatePersonStatus } from './peopleService';
import { getPersonAvatar } from './personAvatar';
import { downloadFile } from '../advanced/exportUtils';
import { createSettlementImageSvg } from './settlementExport';

const personColors = ['#FDBA9A', '#F4A6C1', '#C9A7EB', '#A8D5F2', '#A8E6CF', '#FFE29A'];
const sections = [
  { value: 'people', label: 'People' },
  { value: 'settlements', label: 'Settlements' },
];

export function PeoplePage() {
  const { user } = useAuth();
  const peopleState = useFirestoreCollection('people');
  const expensesState = useFirestoreCollection('expenses', null);
  const settlementsState = useFirestoreCollection('settlements', null);
  const [section, setSection] = useState('people');
  const [showArchived, setShowArchived] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [owedPersonId, setOwedPersonId] = useState('');
  const [editingPerson, setEditingPerson] = useState(null);
  const [showSettlement, setShowSettlement] = useState(false);
  const [formError, setFormError] = useState('');
  const ensuredUser = useRef('');
  const people = peopleState.records;
  const expenses = expensesState.records;
  const activePeople = people.filter((person) => person.status !== 'archived');
  const displayedPeople = people.filter((person) => showArchived ? person.status === 'archived' : person.status !== 'archived');
  const selectedPerson = people.find((person) => person.id === selectedId);
  const payerAnalytics = getPayerAnalytics(expenses, people);
  const currentPersonId = people.find((person) => person.isCurrentUser)?.id || 'current-user';
  const totalPaid = expenses.reduce((sum, expense) => sum + (Number(expense.amountPaise) || 0), 0);
  const shares = getKnownGroupShares(expenses);
  const totalKnownShares = shares.reduce((sum, share) => sum + share.amountPaise, 0);
  const openBalances = useMemo(
    () => calculateSettlementBalances(expenses, people, currentPersonId),
    [expenses, people, currentPersonId],
  );
  const settlements = settlementsState.records;
  const peopleOweMe = openBalances
    .filter((balance) => balance.toPersonId === currentPersonId)
    .sort((left, right) => right.amountPaise - left.amountPaise);
  const selectedOwedBalance = peopleOweMe.find((balance) => balance.fromPersonId === owedPersonId) || peopleOweMe[0];
  const selectedOwedPerson = people.find((person) => person.id === selectedOwedBalance?.fromPersonId);
  const owedTransactions = selectedOwedBalance
    ? getSettlementTransactions(expenses, people, selectedOwedBalance.fromPersonId, currentPersonId)
    : [];
  const loading = peopleState.loading || expensesState.loading || settlementsState.loading;
  const error = peopleState.error || expensesState.error || settlementsState.error;

  useEffect(() => {
    if (!user?.uid || ensuredUser.current === user.uid) return;
    ensuredUser.current = user.uid;
    ensureCurrentUserPerson(user.uid, user).catch((ensureError) => {
      setFormError(`Could not prepare your person profile: ${ensureError.message}`);
    });
  }, [user]);

  async function handleSavePerson(values) {
    const result = parseForm(personSchema, values);
    if (!result.data) {
      setFormError(Object.values(result.errors)[0] || 'Check the person details.');
      return;
    }
    try {
      await savePerson(user.uid, editingPerson?.id, result.data);
      setEditingPerson(null);
      setFormError('');
    } catch (saveError) {
      setFormError(`Could not save person: ${saveError.message}`);
    }
  }

  async function handlePersonStatus(person, status) {
    try {
      await updatePersonStatus(user.uid, person.id, status);
      setFormError('');
    } catch (statusError) {
      setFormError(`Could not update person: ${statusError.message}`);
    }
  }

  async function handleSaveSettlement(values) {
    const amountPaise = rupeesToPaise(values.amount);
    const settledPaise = rupeesToPaise(values.settled);
    const result = parseForm(settlementSchema, { ...values, amountPaise, settledPaise });
    if (!result.data) {
      setFormError(Object.values(result.errors)[0] || 'Check settlement details.');
      return;
    }
    try {
      await saveSettlement(user.uid, result.data);
      setShowSettlement(false);
      setFormError('');
    } catch (saveError) {
      setFormError(`Could not record settlement: ${saveError.message}`);
    }
  }

  function handleExportOwedImage() {
    if (!selectedOwedPerson || !selectedOwedBalance) return;
    try {
      const svg = createSettlementImageSvg(selectedOwedPerson.name, selectedOwedBalance.amountPaise, owedTransactions);
      const filename = `${selectedOwedPerson.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-owes-you.svg`;
      downloadFile(filename, svg, 'image/svg+xml');
      setFormError('');
    } catch (exportError) {
      setFormError(`Could not export balance image: ${exportError.message}`);
    }
  }

  if (loading) {
    return <><PageHeader description="Manage people and record settlements separately from expenses." title="People" /><Card className="feature-empty-card"><div className="loading-inline">Loading people and group records…</div></Card></>;
  }

  return (
    <>
      <PageHeader
        action={section === 'people'
          ? <button className="button button--primary" onClick={() => { setEditingPerson({}); setFormError(''); }} type="button"><Plus size={15} /> Add person</button>
          : <button className="button button--primary" onClick={() => { setShowSettlement(true); setFormError(''); }} type="button"><Plus size={15} /> Record settlement</button>}
        description="People can be tracked without creating accounts for them."
        title="People & settlements"
      />
      {error && <ErrorState message={error} />}
      {formError && <p className="inline-error inline-error--local" role="alert">{formError}</p>}
      <Tabs items={sections} label="People sections" onChange={setSection} value={section} />
      {section === 'people' ? (
        <div className="feature-stack">
          <div className="metric-grid metric-grid--three">
            <MetricCard icon={Users} label="People" note="Active payer profiles" tone="lavender" value={activePeople.length} />
            <MetricCard icon={WalletCards} label="Expenses paid" note="All recorded group and personal bills" tone="peach" value={formatINR(totalPaid)} />
            <MetricCard icon={Users} label="Known participant shares" note="Not the same as amount paid" tone="mint" value={formatINR(totalKnownShares)} />
          </div>
          <div className="people-layout">
            <Card className="people-list-card">
              <div className="section-toolbar">
                <div><h2>{showArchived ? 'Archived people' : 'People'}</h2><p>Payers and expense participants</p></div>
                <label className="check-choice"><input checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} type="checkbox" /> Show archived</label>
              </div>
              {displayedPeople.length ? displayedPeople.map((person) => (
                <button className={`person-row${selectedId === person.id ? ' is-selected' : ''}`} key={person.id} onClick={() => setSelectedId(person.id)} type="button">
                  <PersonAvatar className="person-avatar" person={person} />
                  <span className="person-row__copy"><strong>{person.name}</strong><small>{person.nickname || (person.isCurrentUser ? 'You' : 'Person')}</small></span>
                  {person.isCurrentUser && <Badge tone="success">You</Badge>}
                </button>
              )) : <EmptyState description="Add a person to record who paid or participated." icon={Users} title="No people yet" />}
            </Card>
            <Card className="person-detail-card">
              {selectedPerson ? (
                <PersonDetails
                  expenses={expenses}
                  onEdit={() => { setEditingPerson(selectedPerson); setFormError(''); }}
                  onStatus={(status) => handlePersonStatus(selectedPerson, status)}
                  payerAnalytics={payerAnalytics}
                  person={selectedPerson}
                  shares={shares}
                />
              ) : <EmptyState description="Select a person to view payer totals, shares, and associated expenses." icon={Users} title="Person details" />}
            </Card>
          </div>
          <Card className="data-card">
            <div className="card-heading"><div><h2>Payer analytics</h2><p>Payment amount is separate from participant share amounts.</p></div></div>
            {payerAnalytics.length ? <div className="table-scroll"><table className="transaction-table"><thead><tr><th>Payer</th><th>Transactions</th><th>Paid total</th><th>Average transaction</th></tr></thead><tbody>{payerAnalytics.map((payer) => <tr key={payer.personId}><td>{payer.name}</td><td>{payer.transactions}</td><td>{formatINR(payer.totalPaidPaise)}</td><td>{formatINR(payer.averagePaise)}</td></tr>)}</tbody></table></div> : <p className="chart-empty">No payer data yet.</p>}
          </Card>
        </div>
      ) : (
        <div className="feature-stack">
          <Card className="data-card">
            <div className="card-heading"><div><h2>People who owe you</h2><p>Net balances from fully identified group expenses. Recorded settlements do not change these suggested balances.</p></div></div>
            {peopleOweMe.length ? (
              <div className="people-layout settlement-debt-layout">
                <div aria-label="People who owe you" className="settlement-debtor-list">
                  {peopleOweMe.map((balance) => {
                    const person = people.find((entry) => entry.id === balance.fromPersonId);
                    if (!person) return null;
                    const selected = selectedOwedBalance?.fromPersonId === person.id;
                    return (
                      <button
                        aria-pressed={selected}
                        className={`person-row${selected ? ' is-selected' : ''}`}
                        key={person.id}
                        onClick={() => setOwedPersonId(person.id)}
                        type="button"
                      >
                        <PersonAvatar className="person-avatar" person={person} />
                        <span className="person-row__copy"><strong>{person.name}</strong><small>{person.nickname || 'Person'}</small></span>
                        <strong className="settlement-debtor-amount">{formatINR(balance.amountPaise)}</strong>
                      </button>
                    );
                  })}
                </div>
                {selectedOwedPerson && selectedOwedBalance && (
                  <div className="settlement-debt-detail">
                    <div className="settlement-debt-header">
                      <div><h3>{selectedOwedPerson.name}</h3><p>Net amount they owe you</p></div>
                      <strong>{formatINR(selectedOwedBalance.amountPaise)}</strong>
                    </div>
                    <div className="settlement-transaction-heading">
                      <h4>Transactions</h4>
                      <button className="button button--secondary" onClick={handleExportOwedImage} type="button"><Download size={15} /> Export image</button>
                    </div>
                    {owedTransactions.length ? (
                      <div className="person-transaction-list">
                        {owedTransactions.map((transaction) => (
                          <div className="person-expense-row settlement-transaction-row" key={transaction.expenseId}>
                            <span><strong>{transaction.title}</strong><small>{transaction.date} · {transaction.amountPaise > 0 ? 'They owe you' : 'You owe them'}</small></span>
                            <strong className={transaction.amountPaise > 0 ? 'settlement-credit' : 'settlement-debit'}>{formatINR(Math.abs(transaction.amountPaise))}</strong>
                          </div>
                        ))}
                      </div>
                    ) : <p className="hint-text">No matching transactions were found for this balance.</p>}
                  </div>
                )}
              </div>
            ) : <EmptyState description="Fully identified group expenses will show people who owe you here." icon={Users} title="No one owes you right now" />}
          </Card>
          <Card className="data-card">
            <div className="card-heading"><div><h2>Possible balances from known shares</h2><p>Suggestions only; expenses do not automatically create debt. Only fully identified and balanced shares are included.</p></div></div>
            {openBalances.length ? <div className="settlement-suggestions">{openBalances.map((balance, index) => {
              const from = people.find((person) => person.id === balance.fromPersonId)?.name || 'Unknown';
              const to = people.find((person) => person.id === balance.toPersonId)?.name || 'Unknown';
              return <div className="settlement-row" key={`${balance.fromPersonId}-${balance.toPersonId}-${index}`}><span>{from} owes {to}</span><strong>{formatINR(balance.amountPaise)}</strong></div>;
            })}</div> : <p className="chart-empty">No fully identified group expense shares to calculate. Add known participants and exact shares first.</p>}
          </Card>
          <Card className="data-card">
            <div className="card-heading"><div><h2>Recorded settlements</h2><p>Recording a settlement does not change account balances.</p></div></div>
            {settlements.length ? <div className="table-scroll"><table className="transaction-table"><thead><tr><th>Date</th><th>From</th><th>To</th><th>Amount</th><th>Settled</th><th>Outstanding</th><th>Method</th></tr></thead><tbody>{settlements.map((settlement) => {
              const progress = calculateOutstandingSettlement(settlement);
              return <tr key={settlement.id}><td>{format(new Date(`${settlement.date}T00:00:00`), 'MMM d, yyyy')}</td><td>{people.find((person) => person.id === settlement.fromPersonId)?.name || 'Unknown'}</td><td>{people.find((person) => person.id === settlement.toPersonId)?.name || 'Unknown'}</td><td>{formatINR(progress.amountPaise)}</td><td>{formatINR(progress.settledPaise)}</td><td>{formatINR(progress.outstandingPaise)}</td><td>{settlement.method}</td></tr>;
            })}</tbody></table></div> : <p className="chart-empty">No settlements recorded.</p>}
          </Card>
        </div>
      )}
      <Modal onClose={() => setEditingPerson(null)} open={editingPerson !== null} title={editingPerson?.id ? 'Edit person' : 'Add person'}>
        {editingPerson !== null && <PersonForm initial={editingPerson} onCancel={() => setEditingPerson(null)} onSave={handleSavePerson} />}
      </Modal>
      <Modal onClose={() => setShowSettlement(false)} open={showSettlement} title="Record settlement">
        {showSettlement && <SettlementForm onCancel={() => setShowSettlement(false)} onSave={handleSaveSettlement} people={activePeople} />}
      </Modal>
    </>
  );
}

function PersonDetails({ person, expenses, shares, payerAnalytics, onEdit, onStatus }) {
  const payerTotal = payerAnalytics.find((payer) => payer.personId === person.id)?.totalPaidPaise || 0;
  const personShares = shares.filter((share) => share.personId === person.id);
  const shareTotal = personShares.reduce((sum, share) => sum + share.amountPaise, 0);
  const transactionRows = expenses.filter((expense) =>
    expense.paidByPersonId === person.id ||
    (expense.participantShares || []).some((share) => share.personId === person.id),
  );
  return (
    <div className="person-detail">
      <div className="person-detail__header">
        <PersonAvatar className="person-avatar person-avatar--large" person={person} />
        <div><h2>{person.name}</h2><p>{person.nickname || (person.isCurrentUser ? 'You' : 'Person')}</p></div>
        <div className="row-actions">
          <IconButton label={`Edit ${person.name}`} onClick={onEdit}><Pencil size={14} /></IconButton>
          {!person.isCurrentUser && <IconButton label={`${person.status === 'archived' ? 'Restore' : 'Archive'} ${person.name}`} onClick={() => onStatus(person.status === 'archived' ? 'active' : 'archived')}>{person.status === 'archived' ? <RotateCcw size={14} /> : <Archive size={14} />}</IconButton>}
        </div>
      </div>
      <div className="person-stat-grid"><div><span>Total paid</span><strong>{formatINR(payerTotal)}</strong></div><div><span>Total recorded shares</span><strong>{formatINR(shareTotal)}</strong></div><div><span>Transactions</span><strong>{transactionRows.length}</strong></div></div>
      {person.email && <p className="person-contact">{person.email}</p>}
      {person.phone && <p className="person-contact">{person.phone}</p>}
      <h3>Associated expenses</h3>
      {transactionRows.length ? <div className="person-transaction-list">{transactionRows.slice(0, 12).map((expense) => <div className="person-expense-row" key={expense.id}><span><strong>{expense.title}</strong><small>{expense.date} · {expense.paidByPersonId === person.id ? 'Paid by this person' : 'Participant share'}</small></span><strong>{formatINR(expense.amountPaise)}</strong></div>)}</div> : <p className="hint-text">No associated transactions.</p>}
    </div>
  );
}

function PersonAvatar({ person, className }) {
  const avatar = getPersonAvatar(person);
  return (
    <span aria-label={`${person.name} avatar`} className={className} role="img" style={{ backgroundColor: avatar.backgroundColor }}>
      {avatar.emoji}
    </span>
  );
}

function PersonForm({ initial, onSave, onCancel }) {
  const [values, setValues] = useState({
    name: initial.name || '',
    nickname: initial.nickname || '',
    phone: initial.phone || '',
    email: initial.email || '',
    color: initial.color || personColors[3],
    status: initial.status || 'active',
  });
  return (
    <form className="form-stack" onSubmit={(event) => { event.preventDefault(); onSave(values); }}>
      <label className="field"><span className="field__label">Name</span><input autoFocus className="input" onChange={(event) => setValues({ ...values, name: event.target.value })} value={values.name} /></label>
      <label className="field"><span className="field__label">Nickname (optional)</span><input className="input" onChange={(event) => setValues({ ...values, nickname: event.target.value })} value={values.nickname} /></label>
      <div className="form-row"><label className="field"><span className="field__label">Email (optional)</span><input className="input" onChange={(event) => setValues({ ...values, email: event.target.value })} type="email" value={values.email} /></label><label className="field"><span className="field__label">Phone (optional)</span><input className="input" onChange={(event) => setValues({ ...values, phone: event.target.value })} type="tel" value={values.phone} /></label></div>
      <label className="field"><span className="field__label">Color</span><input className="input color-input" onChange={(event) => setValues({ ...values, color: event.target.value })} type="color" value={values.color} /></label>
      <div className="modal__actions"><button className="button button--secondary" onClick={onCancel} type="button">Cancel</button><button className="button button--primary" type="submit">Save person</button></div>
    </form>
  );
}

function SettlementForm({ people, onSave, onCancel }) {
  const [values, setValues] = useState({ fromPersonId: '', toPersonId: '', amount: '', settled: '0.00', date: getCalendarDateKey(), method: 'UPI', notes: '' });
  return (
    <form className="form-stack" onSubmit={(event) => { event.preventDefault(); onSave(values); }}>
      <div className="form-row"><label className="field"><span className="field__label">From</span><select className="input" onChange={(event) => setValues({ ...values, fromPersonId: event.target.value })} value={values.fromPersonId}><option value="">Select person</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label><label className="field"><span className="field__label">To</span><select className="input" onChange={(event) => setValues({ ...values, toPersonId: event.target.value })} value={values.toPersonId}><option value="">Select person</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label></div>
      <div className="form-row"><label className="field"><span className="field__label">Amount (INR)</span><input className="input" min="0.01" onChange={(event) => setValues({ ...values, amount: event.target.value })} step="0.01" type="number" value={values.amount} /></label><label className="field"><span className="field__label">Amount settled (INR)</span><input className="input" min="0" onChange={(event) => setValues({ ...values, settled: event.target.value })} step="0.01" type="number" value={values.settled} /></label></div>
      <div className="form-row"><label className="field"><span className="field__label">Settlement date</span><input className="input" onChange={(event) => setValues({ ...values, date: event.target.value })} type="date" value={values.date} /></label><label className="field"><span className="field__label">Method</span><select className="input" onChange={(event) => setValues({ ...values, method: event.target.value })} value={values.method}>{['UPI', 'Cash', 'Bank Transfer', 'Other'].map((method) => <option key={method}>{method}</option>)}</select></label></div>
      <label className="field"><span className="field__label">Notes (optional)</span><textarea className="input textarea" onChange={(event) => setValues({ ...values, notes: event.target.value })} value={values.notes} /></label>
      <p className="hint-text">This manually records a settlement; it does not change any account balance.</p>
      <div className="modal__actions"><button className="button button--secondary" onClick={onCancel} type="button">Cancel</button><button className="button button--primary" type="submit">Record settlement</button></div>
    </form>
  );
}
