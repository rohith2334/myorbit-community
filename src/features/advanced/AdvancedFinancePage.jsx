import { useMemo, useState } from 'react';
import { addDays, addMonths, format } from 'date-fns';
import { Archive, CreditCard, Plus, WalletCards } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useFirestoreCollection } from '../../hooks/useFirestoreCollection';
import { Badge, Card, EmptyState, ErrorState, IconButton, MetricCard, Modal, PageHeader, ProgressBar, Tabs } from '../../components/ui';
import { rupeesToPaise, formatINR } from '../expenses/money';
import { DEFAULT_EXPENSE_CATEGORIES } from '../expenses/categories';
import { getCalendarToday } from '../shared/dateUtils';
import { createRecord, updateRecord } from '../../services/firestoreService';
import { calculateCreditUtilization, calculateGoalProgress, calculateSubscriptionCost, listDueOccurrences } from './financeUtils';
import { generateDueOccurrences, markRecurringOccurrencePaid, recordCreditCardPayment, recordGoalContribution, recordSubscriptionRenewal, transferBetweenAccounts } from './advancedService';

const sections = [
  { value: 'accounts', label: 'Accounts' },
  { value: 'cards', label: 'Credit cards' },
  { value: 'recurring', label: 'Recurring' },
  { value: 'subscriptions', label: 'Subscriptions' },
  { value: 'goals', label: 'Savings goals' },
];
const frequencies = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'];
const accountTypes = ['Savings account', 'Salary account', 'Cash wallet', 'UPI account', 'Debit card', 'Credit card'];
const currencies = ['INR', 'USD', 'EUR', 'GBP'];

function amountField(name, label, value = '', required = true) {
  return <label className="field"><span className="field__label">{label}</span><input className="input" defaultValue={value !== '' && value != null ? value / 100 : ''} min="0" name={name} required={required} step="0.01" type="number" /></label>;
}

function formatCurrencyAmount(amountPaise, currency = 'INR') {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format((Number(amountPaise) || 0) / 100);
  } catch {
    return formatINR(amountPaise);
  }
}
function selectField(name, label, options, value) {
  const firstOption = options[0];
  const defaultValue = value !== undefined ? value : (typeof firstOption === 'string' ? firstOption : firstOption?.value);
  return <label className="field"><span className="field__label">{label}</span><select className="input" defaultValue={defaultValue} name={name}>{options.map((item) => typeof item === 'string' ? <option key={item}>{item}</option> : <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>;
}

export function AdvancedFinancePage() {
  const { user } = useAuth();
  const accountsState = useFirestoreCollection('accounts');
  const expensesState = useFirestoreCollection('expenses', null);
  const incomeState = useFirestoreCollection('income', null);
  const transfersState = useFirestoreCollection('transfers', null);
  const accountTransactionsState = useFirestoreCollection('accountTransactions', null);
  const cardsState = useFirestoreCollection('creditCards');
  const cardPaymentsState = useFirestoreCollection('creditCardPayments', null);
  const templatesState = useFirestoreCollection('recurringTemplates');
  const occurrencesState = useFirestoreCollection('recurringOccurrences');
  const subscriptionsState = useFirestoreCollection('subscriptions');
  const goalsState = useFirestoreCollection('savingsGoals');
  const contributionsState = useFirestoreCollection('goalContributions', null);
  const [section, setSection] = useState('accounts');
  const [editing, setEditing] = useState(null);
  const [showTransfer, setShowTransfer] = useState(false);
  const [transferCurrency, setTransferCurrency] = useState('INR');
  const [showPayment, setShowPayment] = useState(null);
  const [showContribution, setShowContribution] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const accounts = accountsState.records;
  const activeAccounts = accounts.filter((account) => account.status !== 'archived');
  const expenses = expensesState.records;
  const income = incomeState.records;
  const cards = cardsState.records;
  const templates = templatesState.records;
  const occurrences = occurrencesState.records;
  const subscriptions = subscriptionsState.records;
  const goals = goalsState.records;
  const states = [accountsState, expensesState, incomeState, transfersState, accountTransactionsState, cardsState, cardPaymentsState, templatesState, occurrencesState, subscriptionsState, goalsState, contributionsState];
  const loading = states.some((state) => state.loading);
  const loadError = states.find((state) => state.error)?.error;
  const activeGoals = goals.filter((item) => item.status !== 'archived');
  const upcoming = useMemo(() => templates.flatMap((template) =>
    template.status === 'active' ? listDueOccurrences(template, addDays(getCalendarToday(), 30), new Set(occurrences.map((item) => item.id))) : [],
  ), [templates, occurrences]);

  async function saveRecord(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key) => String(form.get(key) || '').trim();
    const amount = (key) => rupeesToPaise(value(key));
    setError('');
    try {
      let collection;
      let record;
      if (section === 'accounts') {
        collection = 'accounts';
        const openingBalancePaise = amount('openingBalance');
        record = {
          name: value('name'),
          type: value('type'),
          institution: value('institution'),
          currency: value('currency'),
          openingBalancePaise,
          currentBalancePaise: editing?.id ? amount('currentBalance') : openingBalancePaise,
          balanceAsOf: value('balanceAsOf') || format(getCalendarToday(), 'yyyy-MM-dd'),
          balanceReliable: form.get('balanceReliable') === 'on',
          preventOverdraft: form.get('preventOverdraft') === 'on',
          status: editing?.status || 'active',
        };
      } else if (section === 'cards') {
        collection = 'creditCards';
        record = {
          nickname: value('nickname'),
          bankName: value('bankName'),
          limitPaise: amount('limit'),
          outstandingPaise: editing?.outstandingPaise ?? amount('outstanding'),
          billingCycle: value('billingCycle'),
          statementDate: Number(value('statementDate')),
          dueDate: Number(value('dueDate')),
          currency: value('currency'),
          status: editing?.status || 'active',
        };
      } else if (section === 'recurring') {
        collection = 'recurringTemplates';
        record = {
          title: value('title'),
          amountPaise: amount('amount'),
          categoryId: value('categoryId'),
          paymentMethod: value('paymentMethod'),
          accountId: value('paymentMethod') === 'Credit Card' ? '' : value('accountId'),
          creditCardId: value('paymentMethod') === 'Credit Card' ? value('creditCardId') : '',
          frequency: value('frequency'),
          startDate: value('startDate'),
          nextDueDate: value('nextDueDate'),
          scheduleDay: Number(value('nextDueDate').slice(-2)),
          endDate: value('endDate'),
          status: editing?.status || 'active',
        };
      } else if (section === 'subscriptions') {
        collection = 'subscriptions';
        record = {
          name: value('name'),
          amountPaise: amount('amount'),
          frequency: value('frequency'),
          categoryId: value('categoryId'),
          paymentMethod: value('paymentMethod'),
          accountId: value('paymentMethod') === 'Credit Card' ? '' : value('accountId'),
          creditCardId: value('paymentMethod') === 'Credit Card' ? value('creditCardId') : '',
          renewalDate: value('renewalDate'),
          billingDay: Number(value('renewalDate').slice(-2)),
          status: editing?.status || 'active',
        };
      } else {
        collection = 'savingsGoals';
        record = {
          name: value('name'),
          description: value('description'),
          targetPaise: amount('target'),
          savedPaise: editing?.savedPaise ?? amount('saved'),
          targetDate: value('targetDate'),
          color: value('color') || '#A8D5F2',
          monthlyContributionPaise: value('monthlyContribution') ? amount('monthlyContribution') : 0,
          status: editing?.status || 'active',
        };
      }
      if (section === 'recurring' && record.paymentMethod === 'Credit Card' && !record.creditCardId) {
        throw new Error('Select the credit card used for this recurring payment.');
      }
      if (section === 'subscriptions' && record.paymentMethod === 'Credit Card' && !record.creditCardId) {
        throw new Error('Select the credit card used for this subscription.');
      }
      if (editing?.id) await updateRecord(user.uid, collection, editing.id, record);
      else await createRecord(user.uid, collection, record);
      setEditing(null);
      setNotice('Saved successfully.');
    } catch (saveError) {
      setError(`Could not save: ${saveError.message}`);
    }
  }

  async function changeStatus(collection, item, status) {
    try {
      await updateRecord(user.uid, collection, item.id, { status });
      setNotice(status === 'archived' ? 'Archived.' : `${status === 'active' ? 'Resumed' : 'Paused'}.`);
    } catch (statusError) {
      setError(`Could not update status: ${statusError.message}`);
    }
  }

  async function submitTransfer(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await transferBetweenAccounts(user.uid, {
        fromAccountId: form.get('fromAccountId'),
        toAccountId: form.get('toAccountId'),
        amountPaise: rupeesToPaise(form.get('amount')),
        date: form.get('date'),
        notes: form.get('notes'),
      });
      setShowTransfer(false);
      setNotice('Transfer recorded. It is not counted as income or an expense.');
    } catch (transferError) {
      setError(`Could not transfer funds: ${transferError.message}`);
    }
  }

  function openTransfer() {
    setTransferCurrency(activeAccounts[0]?.currency || 'INR');
    setShowTransfer(true);
  }

  async function submitCardPayment(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const card = cards.find((item) => item.id === showPayment.cardId);
      const account = activeAccounts.find((item) => item.id === form.get('accountId'));
      await recordCreditCardPayment(user.uid, card, account, rupeesToPaise(form.get('amount')), form.get('date'));
      setShowPayment(null);
      setNotice('Card payment recorded; no second expense was created.');
    } catch (paymentError) {
      setError(`Could not record card payment: ${paymentError.message}`);
    }
  }

  async function submitContribution(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await recordGoalContribution(user.uid, showContribution.goal, rupeesToPaise(form.get('amount')), form.get('date'), form.get('kind'));
      setShowContribution(null);
      setNotice('Goal activity recorded separately from account balances and expenses.');
    } catch (contributionError) {
      setError(`Could not update savings goal: ${contributionError.message}`);
    }
  }

  async function renewSubscription(subscription) {
    try {
      await recordSubscriptionRenewal(user.uid, subscription);
      setNotice(`Renewal recorded for ${subscription.name} as an expense.`);
    } catch (renewalError) {
      setError(`Could not record subscription renewal: ${renewalError.message}`);
    }
  }

  async function refreshOccurrences(showResult = true) {
    try {
      const generated = await generateDueOccurrences(
        user.uid,
        templates.map((template) => ({ ...template })),
        occurrences,
        getCalendarToday(),
      );
      if (showResult) setNotice(generated ? `${generated} scheduled occurrence(s) added.` : 'No new recurring occurrences are due.');
    } catch (generationError) {
      setError(`Could not prepare scheduled items: ${generationError.message}`);
    }
  }

  async function markPaid(occurrence) {
    const template = templates.find((item) => item.id === occurrence.templateId);
    if (!template) return;
    try {
      await markRecurringOccurrencePaid(user.uid, occurrence.id, template, {
        paidByPersonId: 'current-user',
        accountId: template.accountId || '',
        creditCardId: template.creditCardId || '',
        membersPresent: 1,
        participants: [],
        participantShares: [],
        unidentifiedAttendees: 1,
        unidentifiedSharePaise: template.amountPaise,
      });
      setNotice('Payment recorded as an actual expense.');
    } catch (payError) {
      setError(`Could not record payment: ${payError.message}`);
    }
  }

  const heading = sections.find((item) => item.value === section)?.label;
  return (
    <>
      <PageHeader action={section === 'accounts' ? <button className="button button--primary" onClick={openTransfer} type="button">Transfer</button> : null} description="Accounts, credit cards, scheduled payments, subscriptions, and savings goals." title="Financial tools" />
      <Tabs items={sections} label="Financial tools" onChange={setSection} value={section} />
      <div className="feature-content feature-stack">
        {error && <ErrorState message={error} />}
        {loadError && <ErrorState message={loadError} />}
        {notice && <p className="hint-text" role="status">{notice}</p>}
        {loading ? <Card className="feature-empty-card"><div className="loading-inline">Loading financial tools…</div></Card> : (
          <>
            <div className="section-toolbar">
              <div><h2>{heading}</h2><p>{section === 'accounts' ? 'Balances are marked reliable only when you confirm the history is complete.' : 'Manage actual records without double-counting transfers or goal contributions.'}</p></div>
              <button className="button button--primary" onClick={() => setEditing({})} type="button"><Plus size={15} /> Add {section === 'cards' ? 'card' : section === 'goals' ? 'goal' : section === 'recurring' ? 'template' : section.slice(0, -1)}</button>
            </div>
            {section === 'accounts' && <AccountsView accounts={accounts} accountTransactions={accountTransactionsState.records} expenses={expenses} income={income} transfers={transfersState.records} onArchive={(item) => changeStatus('accounts', item, 'archived')} onEdit={setEditing} onRestore={(item) => changeStatus('accounts', item, 'active')} />}
            {section === 'cards' && <CardsView cards={cards} accounts={activeAccounts} expenses={expenses} payments={cardPaymentsState.records} onArchive={(item) => changeStatus('creditCards', item, 'archived')} onEdit={setEditing} onPayment={setShowPayment} onRestore={(item) => changeStatus('creditCards', item, 'active')} />}
            {section === 'recurring' && <RecurringView templates={templates} occurrences={occurrences} due={upcoming} onArchive={(item) => changeStatus('recurringTemplates', item, 'cancelled')} onEdit={(item) => setEditing(item)} onRefresh={refreshOccurrences} onToggle={(item) => changeStatus('recurringTemplates', item, item.status === 'active' ? 'paused' : 'active')} onPaid={markPaid} />}
            {section === 'subscriptions' && <SubscriptionsView expenses={expenses} subscriptions={subscriptions} onEdit={setEditing} onRenew={renewSubscription} onToggle={(item) => changeStatus('subscriptions', item, item.status === 'active' ? 'paused' : 'active')} onCancel={(item) => changeStatus('subscriptions', item, 'cancelled')} />}
            {section === 'goals' && <GoalsView goals={activeGoals} contributions={contributionsState.records} onEdit={setEditing} onContribution={setShowContribution} onArchive={(item) => changeStatus('savingsGoals', item, 'archived')} />}
          </>
        )}
      </div>
      <Modal onClose={() => setEditing(null)} open={editing !== null} title={`${editing?.id ? 'Edit' : 'Add'} ${heading?.toLowerCase().replace(/s$/, '')}`}>
        {editing !== null && <FinanceForm accounts={activeAccounts} cards={cards.filter((item) => item.status !== 'archived')} categories={DEFAULT_EXPENSE_CATEGORIES} editing={editing} onCancel={() => setEditing(null)} onSave={saveRecord} section={section} />}
      </Modal>
      <Modal onClose={() => setShowTransfer(false)} open={showTransfer} title="Transfer between accounts">
        {showTransfer && <form className="form-stack" onSubmit={submitTransfer}>
          <label className="field"><span className="field__label">From account</span><select className="input" defaultValue="" name="fromAccountId" onChange={(event) => setTransferCurrency(activeAccounts.find((item) => item.id === event.target.value)?.currency || 'INR')} required><option disabled value="">Choose account</option>{activeAccounts.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.currency || 'INR'}</option>)}</select></label>
          <label className="field"><span className="field__label">To account ({transferCurrency})</span><select className="input" defaultValue="" name="toAccountId" required><option disabled value="">Choose account</option>{activeAccounts.filter((item) => (item.currency || 'INR') === transferCurrency).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          {amountField('amount', `Amount (${transferCurrency})`)}
          <label className="field"><span className="field__label">Date</span><input className="input" defaultValue={format(getCalendarToday(), 'yyyy-MM-dd')} name="date" required type="date" /></label>
          <label className="field"><span className="field__label">Notes</span><input className="input" name="notes" /></label>
          <FormActions onCancel={() => setShowTransfer(false)} />
        </form>}
      </Modal>
      <Modal onClose={() => setShowPayment(null)} open={showPayment !== null} title="Pay credit card">
        {showPayment && <form className="form-stack" onSubmit={submitCardPayment}>
          <p>Card payment reduces account balance and card liability; it does not create an expense.</p>
          {selectField('accountId', 'Pay from account', activeAccounts.filter((item) => item.currency === (cards.find((card) => card.id === showPayment.cardId)?.currency || 'INR')).map((item) => ({ value: item.id, label: item.name })))}
          {amountField('amount', `Amount (${cards.find((card) => card.id === showPayment.cardId)?.currency || 'INR'})`)}
          <label className="field"><span className="field__label">Date</span><input className="input" defaultValue={format(getCalendarToday(), 'yyyy-MM-dd')} name="date" required type="date" /></label>
          <FormActions onCancel={() => setShowPayment(null)} />
        </form>}
      </Modal>
      <Modal onClose={() => setShowContribution(null)} open={showContribution !== null} title="Goal activity">
        {showContribution && <form className="form-stack" onSubmit={submitContribution}>
          {selectField('kind', 'Activity', ['contribution', 'withdrawal'])}
          {amountField('amount', 'Amount (INR)')}
          <label className="field"><span className="field__label">Date</span><input className="input" defaultValue={format(getCalendarToday(), 'yyyy-MM-dd')} name="date" required type="date" /></label>
          <p className="hint-text">This changes the goal tracker only, not an account balance.</p>
          <FormActions onCancel={() => setShowContribution(null)} />
        </form>}
      </Modal>
    </>
  );
}

function FinanceForm({ section, editing, accounts, cards, categories, onCancel, onSave }) {
  const inrAccounts = accounts.filter((item) => (item.currency || 'INR') === 'INR');
  const inrCards = cards.filter((item) => (item.currency || 'INR') === 'INR');
  return (
    <form className="form-stack" onSubmit={onSave}>
      {section === 'accounts' && <>
        <label className="field"><span className="field__label">Account name</span><input className="input" defaultValue={editing.name || ''} name="name" required /></label>
        {selectField('type', 'Account type', accountTypes, editing.type)}
        <label className="field"><span className="field__label">Institution name</span><input className="input" defaultValue={editing.institution || ''} name="institution" /></label>
        {selectField('currency', 'Currency', currencies, editing.currency || 'INR')}
        {amountField('openingBalance', `Opening balance (${editing.currency || 'selected currency'})`, editing.openingBalancePaise)}
        <label className="field"><span className="field__label">Balance as of</span><input className="input" defaultValue={editing.balanceAsOf || format(getCalendarToday(), 'yyyy-MM-dd')} name="balanceAsOf" required type="date" /></label>
        {editing.id && amountField('currentBalance', `Current balance (${editing.currency || 'selected currency'})`, editing.currentBalancePaise)}
        <label className="check-choice"><input defaultChecked={editing.balanceReliable || false} name="balanceReliable" type="checkbox" /> I have complete transaction history from this date</label>
        <label className="check-choice"><input defaultChecked={editing.preventOverdraft || false} name="preventOverdraft" type="checkbox" /> Prevent transfers that exceed the reliable balance</label>
      </>}
      {section === 'cards' && <>
        <label className="field"><span className="field__label">Card nickname (no card number)</span><input className="input" defaultValue={editing.nickname || ''} name="nickname" required /></label>
        <label className="field"><span className="field__label">Bank name</span><input className="input" defaultValue={editing.bankName || ''} name="bankName" required /></label>
        {amountField('limit', 'Credit limit', editing.limitPaise)}
        {!editing.id && amountField('outstanding', 'Current outstanding', editing.outstandingPaise)}
        <label className="field"><span className="field__label">Billing cycle</span><input className="input" defaultValue={editing.billingCycle || 'Monthly'} name="billingCycle" /></label>
        <label className="field"><span className="field__label">Statement day</span><input className="input" defaultValue={editing.statementDate || 1} max="31" min="1" name="statementDate" required type="number" /></label>
        <label className="field"><span className="field__label">Due day</span><input className="input" defaultValue={editing.dueDate || 15} max="31" min="1" name="dueDate" required type="number" /></label>
        {selectField('currency', 'Currency', currencies, editing.currency || 'INR')}
        <p className="hint-text">Never enter a full card number, CVV, PIN, or password.</p>
      </>}
      {section === 'recurring' && <>
        <label className="field"><span className="field__label">Title</span><input className="input" defaultValue={editing.title || ''} name="title" required /></label>
        {amountField('amount', 'Amount (INR)', editing.amountPaise)}
        {selectField('categoryId', 'Category', categories.map((item) => ({ value: item.id, label: item.name })), editing.categoryId)}
        {selectField('paymentMethod', 'Payment method', ['Cash', 'UPI', 'Credit Card', 'Debit Card', 'Bank Transfer', 'Other'], editing.paymentMethod)}
        {selectField('accountId', 'Account (INR only)', [{ value: '', label: 'No account linked' }, ...inrAccounts.map((item) => ({ value: item.id, label: item.name }))], editing.accountId)}
        {selectField('creditCardId', 'Credit card (INR only)', [{ value: '', label: 'No credit card linked' }, ...inrCards.map((item) => ({ value: item.id, label: item.nickname }))], editing.creditCardId)}
        {selectField('frequency', 'Frequency', ['daily', 'weekly', 'monthly', 'yearly'], editing.frequency || 'monthly')}
        <label className="field"><span className="field__label">Start date</span><input className="input" defaultValue={editing.startDate || format(getCalendarToday(), 'yyyy-MM-dd')} name="startDate" required type="date" /></label>
        <label className="field"><span className="field__label">Next due date</span><input className="input" defaultValue={editing.nextDueDate || format(getCalendarToday(), 'yyyy-MM-dd')} name="nextDueDate" required type="date" /></label>
        <label className="field"><span className="field__label">End date (optional)</span><input className="input" defaultValue={editing.endDate || ''} name="endDate" type="date" /></label>
      </>}
      {section === 'subscriptions' && <>
        <label className="field"><span className="field__label">Subscription name</span><input className="input" defaultValue={editing.name || ''} name="name" required /></label>
        {amountField('amount', 'Billing amount (INR)', editing.amountPaise)}
        {selectField('frequency', 'Billing frequency', frequencies, editing.frequency || 'monthly')}
        {selectField('categoryId', 'Category', categories.map((item) => ({ value: item.id, label: item.name })), editing.categoryId)}
        {selectField('paymentMethod', 'Payment method', ['Cash', 'UPI', 'Credit Card', 'Debit Card', 'Bank Transfer', 'Other'], editing.paymentMethod)}
        {selectField('accountId', 'Account (INR only)', [{ value: '', label: 'No account linked' }, ...inrAccounts.map((item) => ({ value: item.id, label: item.name }))], editing.accountId)}
        {selectField('creditCardId', 'Credit card (INR only)', [{ value: '', label: 'No credit card linked' }, ...inrCards.map((item) => ({ value: item.id, label: item.nickname }))], editing.creditCardId)}
        <label className="field"><span className="field__label">Next renewal</span><input className="input" defaultValue={editing.renewalDate || format(getCalendarToday(), 'yyyy-MM-dd')} name="renewalDate" required type="date" /></label>
      </>}
      {section === 'goals' && <>
        <label className="field"><span className="field__label">Goal name</span><input className="input" defaultValue={editing.name || ''} name="name" required /></label>
        <label className="field"><span className="field__label">Description</span><textarea className="input textarea" defaultValue={editing.description || ''} name="description" /></label>
        {amountField('target', 'Target amount (INR)', editing.targetPaise)}
        {!editing.id && amountField('saved', 'Already saved (INR)', editing.savedPaise)}
        {amountField('monthlyContribution', 'Planned monthly contribution (optional)', editing.monthlyContributionPaise, false)}
        <label className="field"><span className="field__label">Target date</span><input className="input" defaultValue={editing.targetDate || ''} name="targetDate" type="date" /></label>
        <label className="field"><span className="field__label">Color</span><input className="input" defaultValue={editing.color || '#A8D5F2'} name="color" type="color" /></label>
      </>}
      <FormActions onCancel={onCancel} />
    </form>
  );
}

function FormActions({ onCancel }) {
  return <div className="modal__actions"><button className="button button--secondary" onClick={onCancel} type="button">Cancel</button><button className="button button--primary" type="submit">Save</button></div>;
}

function AccountsView({ accounts, accountTransactions, expenses, income, transfers, onArchive, onEdit, onRestore }) {
  if (!accounts.length) return <Card className="feature-empty-card"><EmptyState description="Add accounts to track balances and account-linked transactions." icon={WalletCards} title="No accounts yet" /></Card>;
  return <div className="budget-grid">{accounts.map((account) => {
    const accountExpenses = expenses.filter((item) => item.accountId === account.id);
    const accountIncome = income.filter((item) => item.accountId === account.id);
    const accountTransfers = transfers.filter((item) => item.fromAccountId === account.id || item.toAccountId === account.id);
    const history = [
      ...accountExpenses.map((item) => ({ id: item.id, date: item.date, title: item.title, amountPaise: item.amountPaise, kind: 'Expense' })),
      ...accountIncome.map((item) => ({ id: item.id, date: item.date, title: item.title, amountPaise: item.amountPaise, kind: 'Income' })),
      ...accountTransactions.filter((item) => item.accountId === account.id).map((item) => ({ id: item.id, date: item.date, title: item.transferId ? 'Account transfer' : item.creditCardPaymentId ? 'Credit card payment' : 'Account activity', amountPaise: item.amountPaise, kind: item.direction === 'credit' ? 'Credit' : 'Debit' })),
    ].sort((left, right) => right.date.localeCompare(left.date));
    return <Card className="budget-card" key={account.id}>
      <div className="budget-card__top"><div><span className="budget-card__eyebrow">{account.institution || account.type}</span><h3>{account.name}</h3></div><div className="row-actions"><IconButton label={`Edit ${account.name}`} onClick={() => onEdit(account)}>✎</IconButton>{account.status === 'archived' ? <button className="button button--secondary" onClick={() => onRestore(account)} type="button">Restore</button> : <IconButton label={`Archive ${account.name}`} onClick={() => onArchive(account)}><Archive size={14} /></IconButton>}</div></div>
      <div className="budget-card__numbers"><strong>{account.balanceReliable ? formatCurrencyAmount(account.currentBalancePaise, account.currency) : 'Not reconciled'}</strong></div>
      <p className="hint-text">{account.type} · {account.currency} · {account.status || 'active'}</p>
      {!account.balanceReliable && <p className="hint-text">Balance is not estimated: complete history was not confirmed.</p>}
      <div className="person-stat-grid"><div><span>Expenses</span><strong>{formatCurrencyAmount(accountExpenses.reduce((sum, item) => sum + item.amountPaise, 0), account.currency)}</strong></div><div><span>Income</span><strong>{formatCurrencyAmount(accountIncome.reduce((sum, item) => sum + item.amountPaise, 0), account.currency)}</strong></div><div><span>Transfers</span><strong>{accountTransfers.length}</strong></div></div>
      <details><summary>Transaction history ({history.length})</summary>{history.length ? history.map((item) => <div className="person-expense-row" key={item.id}><span>{item.date} · {item.kind} · {item.title}</span><strong>{formatCurrencyAmount(item.amountPaise, account.currency)}</strong></div>) : <p className="hint-text">No account-linked transaction history.</p>}</details>
    </Card>;
  })}</div>;
}

function CardsView({ cards, accounts, expenses, payments, onArchive, onEdit, onPayment, onRestore }) {
  return cards.length ? <div className="budget-grid">{cards.map((card) => {
    const utilization = calculateCreditUtilization(card.outstandingPaise, card.limitPaise);
    const history = payments.filter((payment) => payment.cardId === card.id);
    const purchases = expenses.filter((item) => item.creditCardId === card.id);
    const monthlySpend = purchases.filter((item) => item.date?.startsWith(format(getCalendarToday(), 'yyyy-MM'))).reduce((sum, item) => sum + (Number(item.amountPaise) || 0), 0);
    const paymentsAndPurchases = [
      ...purchases.map((item) => ({ id: item.id, date: item.date, title: item.title, amountPaise: item.amountPaise, kind: 'Purchase' })),
      ...history.map((item) => ({ id: item.id, date: item.date, title: 'Card payment', amountPaise: item.amountPaise, kind: 'Payment' })),
    ].sort((left, right) => right.date.localeCompare(left.date));
    return <Card className="budget-card" key={card.id}><div className="budget-card__top"><div><span className="budget-card__eyebrow">{card.bankName} · {card.status || 'active'}</span><h3>{card.nickname}</h3></div><div className="row-actions"><IconButton label={`Edit ${card.nickname}`} onClick={() => onEdit(card)}>✎</IconButton>{card.status === 'archived' ? <button className="button button--secondary" onClick={() => onRestore(card)} type="button">Restore</button> : <IconButton label={`Archive ${card.nickname}`} onClick={() => onArchive(card)}><Archive size={14} /></IconButton>}</div></div><div className="budget-card__numbers"><strong>{formatCurrencyAmount(card.outstandingPaise, card.currency)}</strong><span>of {formatCurrencyAmount(card.limitPaise, card.currency)} outstanding</span></div><ProgressBar label={`${card.nickname} utilization`} value={utilization} /><p className="hint-text">{utilization}% utilization · statement day {card.statementDate} · due day {card.dueDate}</p><p className="hint-text">Purchases this month: {formatCurrencyAmount(monthlySpend, card.currency)} · {purchases.length} purchase(s)</p><button className="button button--secondary" disabled={!accounts.length || !card.outstandingPaise || card.status === 'archived'} onClick={() => onPayment({ cardId: card.id })} type="button">Record payment</button><details><summary>Payment and purchase history ({paymentsAndPurchases.length})</summary>{paymentsAndPurchases.length ? paymentsAndPurchases.map((item) => <div className="person-expense-row" key={item.id}><span>{item.date} · {item.kind} · {item.title}</span><strong>{formatCurrencyAmount(item.amountPaise, card.currency)}</strong></div>) : <p className="hint-text">No card history yet.</p>}</details></Card>;
  })}</div> : <EmptyState description="Track card limits and outstanding amounts without storing sensitive card credentials." icon={CreditCard} title="No credit cards" />;
}

function RecurringView({ templates, occurrences, due, onArchive, onEdit, onRefresh, onToggle, onPaid }) {
  const history = [...occurrences].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20);
  return <div className="feature-stack"><Card className="data-card"><div className="section-toolbar"><div><h3>Due scheduled items</h3><p>Scheduled items are not expenses until marked paid. Generation uses deterministic IDs.</p></div><button className="button button--secondary" onClick={onRefresh} type="button">Check due items</button></div>{due.length ? due.map((item) => {const template = templates.find((record) => record.id === item.templateId); return <div className="person-expense-row" key={item.id}><span>{template?.title} · {item.date} · {formatINR(template?.amountPaise || 0)}</span><button className="button button--primary" onClick={() => onPaid(item)} type="button">Mark paid</button></div>;}) : <p className="chart-empty">No due scheduled occurrences. Use Check due items after creating a template.</p>}</Card><Card className="data-card"><h3>Recurring templates</h3>{templates.length ? templates.map((item) => <div className="person-expense-row" key={item.id}><span><strong>{item.title}</strong><small>{formatINR(item.amountPaise)} · {item.frequency} · next {item.nextDueDate} · {item.status}</small></span><span className="row-actions"><button className="button button--secondary" onClick={() => onToggle(item)} type="button">{item.status === 'active' ? 'Pause' : 'Resume'}</button><button className="button button--secondary" onClick={() => onEdit(item)} type="button">Edit</button><button className="button button--secondary" onClick={() => onArchive(item)} type="button">Cancel</button></span></div>) : <p className="chart-empty">No recurring templates yet.</p>}</Card><Card className="data-card"><h3>Occurrence history</h3>{history.length ? history.map((item) => <div className="person-expense-row" key={item.id}><span>{templates.find((template) => template.id === item.templateId)?.title || 'Scheduled payment'} · {item.date}</span><Badge tone={item.status === 'paid' ? 'success' : 'neutral'}>{item.status}</Badge></div>) : <p className="chart-empty">No occurrences generated.</p>}</Card></div>;
}

function SubscriptionsView({ subscriptions, expenses, onEdit, onRenew, onToggle, onCancel }) {
  const active = subscriptions.filter((item) => item.status === 'active');
  const monthly = active.reduce((sum, item) => sum + calculateSubscriptionCost(item.amountPaise, item.frequency).monthlyPaise, 0);
  const annual = active.reduce((sum, item) => sum + calculateSubscriptionCost(item.amountPaise, item.frequency).annualPaise, 0);
  return <>
    <div className="metric-grid metric-grid--three">
      <MetricCard icon={CreditCard} label="Active subscriptions" value={active.length} tone="lavender" />
      <MetricCard icon={WalletCards} label="Monthly equivalent" value={formatINR(monthly)} tone="peach" />
      <MetricCard icon={WalletCards} label="Annualized cost" value={formatINR(annual)} tone="mint" />
    </div>
    <Card className="data-card">{subscriptions.length ? subscriptions.map((item) => {
      const cost = calculateSubscriptionCost(item.amountPaise, item.frequency);
      const history = expenses.filter((expense) => expense.subscriptionId === item.id).sort((left, right) => right.date.localeCompare(left.date));
      return <div className="feature-stack" key={item.id}>
        <div className="person-expense-row">
          <span><strong>{item.name}</strong><small>{formatINR(item.amountPaise)} / {item.frequency} · {formatINR(cost.monthlyPaise)}/mo · renews {item.renewalDate} · {item.status}</small></span>
          <span className="row-actions">
            {item.status === 'active' && <button className="button button--primary" onClick={() => onRenew(item)} type="button">Record renewal</button>}
            <button className="button button--secondary" onClick={() => onToggle(item)} type="button">{item.status === 'active' ? 'Pause' : 'Resume'}</button>
            <button className="button button--secondary" onClick={() => onEdit(item)} type="button">Edit</button>
            {item.status !== 'cancelled' && <button className="button button--secondary" onClick={() => onCancel(item)} type="button">Cancel</button>}
          </span>
        </div>
        <details><summary>Payment history ({history.length})</summary>
          {history.length ? history.map((expense) => <div className="person-expense-row" key={expense.id}><span>{expense.date} · {expense.title}</span><strong>{formatINR(expense.amountPaise)}</strong></div>) : <p className="hint-text">No renewal payments recorded yet.</p>}
        </details>
      </div>;
    }) : <EmptyState description="Add recurring subscriptions to track renewals and equivalent costs." icon={CreditCard} title="No subscriptions" />}</Card>
  </>;
}

function GoalsView({ goals, contributions, onEdit, onContribution, onArchive }) {
  return goals.length ? <div className="budget-grid">{goals.map((goal) => {
    const progress = calculateGoalProgress(goal);
    const history = contributions.filter((item) => item.goalId === goal.id).sort((left, right) => right.date.localeCompare(left.date));
    const estimateDate = progress.estimatedCompletionMonths ? format(addMonths(getCalendarToday(), progress.estimatedCompletionMonths), 'MMM yyyy') : null;
    return <Card className="budget-card" key={goal.id}>
      <div className="budget-card__top"><div><span className="budget-card__eyebrow">Target {goal.targetDate || 'No target date'}</span><h3>{goal.name}</h3></div><span className="row-actions"><button className="button button--secondary" onClick={() => onEdit(goal)} type="button">Edit</button><button className="button button--secondary" onClick={() => onArchive(goal)} type="button">Archive</button></span></div>
      <div className="budget-card__numbers"><strong>{formatINR(progress.savedPaise)}</strong><span>of {formatINR(progress.targetPaise)}</span></div>
      <ProgressBar label={`${goal.name}: ${progress.progress}%`} value={progress.progress} />
      <p className="hint-text">{progress.progress}% · {formatINR(progress.remainingPaise)} remaining{estimateDate ? ` · estimated completion ${estimateDate}` : ''}</p>
      <button className="button button--primary" onClick={() => onContribution({ goal })} type="button">Add / withdraw contribution</button>
      <details><summary>Contribution history ({history.length})</summary>{history.length ? history.map((item) => <div className="person-expense-row" key={item.id}><span>{item.date} · {item.kind === 'withdrawal' ? 'Withdrawal' : 'Contribution'}</span><strong>{formatINR(item.amountPaise)}</strong></div>) : <p className="hint-text">No contributions recorded yet.</p>}</details>
      <p className="hint-text">Goal savings are not account balances.</p>
    </Card>;
  })}</div> : <EmptyState description="Create goals and record contributions without treating them as expenses." icon={WalletCards} title="No savings goals" />;
}
