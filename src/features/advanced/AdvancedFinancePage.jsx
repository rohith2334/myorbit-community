import { useState } from 'react';
import { format } from 'date-fns';
import { CreditCard, Plus, WalletCards, LockKeyhole } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useFirestoreCollection } from '../../hooks/useFirestoreCollection';
import { Badge, Card, EmptyState, ErrorState, Button, MetricCard, Modal, PageHeader, Tabs } from '../../components/ui';
import { rupeesToPaise, formatINR } from '../expenses/money';
import { DEFAULT_EXPENSE_CATEGORIES, PAYMENT_METHODS } from '../expenses/categories';
import { PaymentChips } from '../expenses/PaymentChips';
import { paymentChoices, paymentFields } from '../expenses/payment';
import { getCalendarToday } from '../shared/dateUtils';
import { createRecord, updateRecord } from '../../services/firestoreService';
import { calculateSubscriptionCost } from './financeUtils';
import { generateDueOccurrences, markRecurringOccurrencePaid, recordSubscriptionRenewal } from './advancedService';
import { WalletPrivacy } from './WalletPrivacy';
import { WalletOverview } from './WalletOverview';

const sections = [
  { value: 'recurring', label: 'Recurring' },
  { value: 'subscriptions', label: 'Subscriptions' },
];
const unlinkedMethods = PAYMENT_METHODS.filter((method) => method !== 'Credit Card');
const frequencies = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'];

function amountField(name, label, value = '', required = true) {
  return <label className="field"><span className="field__label">{label}</span><input className="input" defaultValue={value !== '' && value != null ? value / 100 : ''} min="0" name={name} required={required} step="0.01" type="number" /></label>;
}

function selectField(name, label, options, value) {
  const firstOption = options[0];
  const defaultValue = value !== undefined ? value : (typeof firstOption === 'string' ? firstOption : firstOption?.value);
  return <label className="field"><span className="field__label">{label}</span><select className="input" defaultValue={defaultValue} name={name}>{options.map((item) => typeof item === 'string' ? <option key={item}>{item}</option> : <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>;
}

export function AdvancedFinancePage() {
  return (
    <WalletPrivacy>
      {({ visible, ready, privacyButton, eye, protectedByPin, toggle }) => {
        if (!ready) return <PageHeader title="Accounts & goals" />;
        if (!visible) return (
          <>
            <PageHeader title="Accounts & goals" action={privacyButton} />
            <Card className="wallet-locked">
              <LockKeyhole size={24} />
              <h2>Balances hidden</h2>
              <Button onClick={toggle}>Reveal accounts &amp; goals</Button>
            </Card>
          </>
        );
        return (
          <WalletOverview privacyButton={privacyButton} lockButton={protectedByPin && eye}>
            <ScheduledTools />
          </WalletOverview>
        );
      }}
    </WalletPrivacy>
  );
}

function ScheduledTools() {
  const { user } = useAuth();
  const accountsState = useFirestoreCollection('accounts', null);
  const expensesState = useFirestoreCollection('expenses', null);
  const cardsState = useFirestoreCollection('creditCards', null);
  const templatesState = useFirestoreCollection('recurringTemplates');
  const occurrencesState = useFirestoreCollection('recurringOccurrences');
  const subscriptionsState = useFirestoreCollection('subscriptions');
  const [section, setSection] = useState('recurring');
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const accounts = accountsState.records;
  const expenses = expensesState.records;
  const cards = cardsState.records;
  const templates = templatesState.records;
  const occurrences = occurrencesState.records;
  const subscriptions = subscriptionsState.records;
  const states = [accountsState, expensesState, cardsState, templatesState, occurrencesState, subscriptionsState];
  const loading = states.some((state) => state.loading);
  const loadError = states.find((state) => state.error)?.error;
  const upcoming = occurrences.filter((item) => item.status === 'scheduled' &&
    templates.some((template) => template.id === item.templateId && template.status === 'active'))
    .sort((a, b) => a.date.localeCompare(b.date));

  async function saveRecord(event, payment) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key) => String(form.get(key) || '').trim();
    const amount = (key) => rupeesToPaise(value(key));
    setError('');
    try {
      let collection;
      let record;
      if (section === 'recurring') {
        collection = 'recurringTemplates';
        record = {
          title: value('title'),
          amountPaise: amount('amount'),
          categoryId: value('categoryId'),
          ...payment,
          frequency: value('frequency'),
          startDate: value('startDate'),
          nextDueDate: value('nextDueDate'),
          scheduleDay: Number(value('nextDueDate').slice(-2)),
          endDate: value('endDate'),
          status: editing?.status || 'active',
        };
      } else {
        collection = 'subscriptions';
        record = {
          name: value('name'),
          amountPaise: amount('amount'),
          frequency: value('frequency'),
          categoryId: value('categoryId'),
          ...payment,
          renewalDate: value('renewalDate'),
          billingDay: Number(value('renewalDate').slice(-2)),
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
      });
      setNotice('Payment recorded as an actual expense.');
    } catch (payError) {
      setError(`Could not record payment: ${payError.message}`);
    }
  }

  const heading = sections.find((item) => item.value === section)?.label;
  return (
    <>
      <Tabs items={sections} label="Scheduled payments" onChange={setSection} value={section} />
      <div className="feature-content feature-stack">
        {error && <ErrorState message={error} />}
        {loadError && <ErrorState message={loadError} />}
        {notice && <p className="hint-text" role="status">{notice}</p>}
        {loading ? <Card className="feature-empty-card"><div className="loading-inline">Loading financial tools…</div></Card> : (
          <>
            <div className="section-toolbar">
              <div><h2>{heading}</h2></div>
              <button className="button button--primary" onClick={() => setEditing({})} type="button"><Plus size={15} /> Add {section === 'recurring' ? 'template' : section.slice(0, -1)}</button>
            </div>
            {section === 'recurring' && <RecurringView templates={templates} occurrences={occurrences} due={upcoming} onArchive={(item) => changeStatus('recurringTemplates', item, 'cancelled')} onEdit={(item) => setEditing(item)} onRefresh={refreshOccurrences} onToggle={(item) => changeStatus('recurringTemplates', item, item.status === 'active' ? 'paused' : 'active')} onPaid={markPaid} />}
            {section === 'subscriptions' && <SubscriptionsView expenses={expenses} subscriptions={subscriptions} onEdit={setEditing} onRenew={renewSubscription} onToggle={(item) => changeStatus('subscriptions', item, item.status === 'active' ? 'paused' : 'active')} onCancel={(item) => changeStatus('subscriptions', item, 'cancelled')} />}
          </>
        )}
      </div>
      <Modal onClose={() => setEditing(null)} open={editing !== null} title={`${editing?.id ? 'Edit' : 'Add'} ${heading?.toLowerCase().replace(/s$/, '')}`}>
        {editing !== null && <FinanceForm accounts={accounts} cards={cards} categories={DEFAULT_EXPENSE_CATEGORIES} editing={editing} onCancel={() => setEditing(null)} onSave={saveRecord} section={section} />}
      </Modal>
    </>
  );
}

function FinanceForm({ section, editing, accounts, cards, categories, onCancel, onSave }) {
  const [payment, setPayment] = useState(() => paymentFields(editing, accounts, 'Cash'));
  const choices = paymentChoices(payment, accounts, cards);
  return (
    <form className="form-stack" onSubmit={(event) => onSave(event, payment)}>
      {section === 'recurring' && <>
        <label className="field"><span className="field__label">Title</span><input className="input" defaultValue={editing.title || ''} name="title" required /></label>
        {amountField('amount', 'Amount (INR)', editing.amountPaise)}
        {selectField('categoryId', 'Category', categories.map((item) => ({ value: item.id, label: item.name })), editing.categoryId)}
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
        <label className="field"><span className="field__label">Next renewal</span><input className="input" defaultValue={editing.renewalDate || format(getCalendarToday(), 'yyyy-MM-dd')} name="renewalDate" required type="date" /></label>
      </>}
      <PaymentChips choices={choices}
        unlinkedMethods={unlinkedMethods} onChange={setPayment} />
      <FormActions onCancel={onCancel} disabled={choices.unavailable} />
    </form>
  );
}

function FormActions({ onCancel, disabled }) {
  return <div className="modal__actions"><button className="button button--secondary" onClick={onCancel} type="button">Cancel</button><button className="button button--primary" disabled={disabled} type="submit">Save</button></div>;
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
