import { useState } from 'react';
import { CreditCard, Landmark, PiggyBank } from 'lucide-react';
import { Button, Modal } from '../../components/ui';
import { useAuth } from '../../hooks/useAuth';
import { createRecord } from '../../services/firestoreService';
import { paymentChoices } from '../expenses/payment';
import { PaymentChips } from '../expenses/PaymentChips';
import { rupeesToPaise } from '../expenses/money';
import { getCalendarDateKey } from '../shared/dateUtils';
import { recordCreditCardPayment, recordGoalContribution, transferBetweenAccounts, updateWalletRecord } from './advancedService';
import { availableDebit, canReserve, goalChange, isDebit, unlinkedSavings, walletMoney, walletTotals } from './wallet';

const accountTypes = ['Savings account', 'Salary account', 'Cash wallet', 'UPI account', 'Debit card'];
const covers = ['Car', 'Beach', 'Rainy day', 'Gift', 'Home', 'Education', 'Phone', 'Health', 'Travel', 'Other'];

function Field({ label, children, ...props }) {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      {children || <input className="input" {...props} />}
    </label>
  );
}

function Money({ label, name, initial, optional = false, ...props }) {
  return <Field label={label} name={name} type="number" inputMode="decimal" min="0" step="0.01"
    required={!optional} defaultValue={initial == null ? undefined : initial / 100} {...props} />;
}

function Choice({ label, name, options, initial }) {
  return <Field label={label}>
    <select className="input" name={name} defaultValue={initial}>
      {options.map((option) => <option key={option}>{option}</option>)}
    </select>
  </Field>;
}

function WalletForm({ title, onClose, onSubmit, submitLabel, disabled, children }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    if (busy || disabled) return;
    setBusy(true);
    try {
      await onSubmit(Object.fromEntries(new FormData(event.currentTarget)));
      onClose();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <Modal open title={title} onClose={() => { if (!busy) onClose(); }}>
      <form className="form-stack wallet-form" onSubmit={submit}>
        {children}
        {error && <p className="inline-error" role="alert">{error}</p>}
        <Button type="submit" disabled={busy || disabled}>{busy ? 'Saving…' : submitLabel}</Button>
      </form>
    </Modal>
  );
}

function cardDetails(item) {
  const day = (value) => Number.isInteger(Number(value)) && value >= 1 && value <= 31 ? Number(value) : null;
  return {
    nickname: item.nickname || item.name || '',
    bankName: item.bankName || '',
    billingCycle: item.billingCycle ?? 'Monthly',
    statementDate: day(item.statementDate),
    dueDate: day(item.dueDate),
  };
}

function accountFields(form, item, credit, editedCredit) {
  const name = form.name.trim();
  if (!name) throw new Error('Enter a name.');
  const currency = item.currency || form.currency || 'INR';
  if (credit) {
    const details = {
      nickname: name, bankName: form.bankName.trim(), billingCycle: form.billingCycle.trim(),
      statementDate: Number(form.statementDate) || null, dueDate: Number(form.dueDate) || null,
    };
    const original = cardDetails(item);
    const changes = item.id
      ? Object.fromEntries(Object.entries(details).filter(([key, value]) => original[key] !== value))
      : details;
    // A name or billing edit must not overwrite a payment recorded while the form was open.
    const originalLimit = item.limitPaise == null ? '' : String(item.limitPaise / 100);
    if (item.id && !editedCredit && form.limit === originalLimit) return changes;
    const limitPaise = rupeesToPaise(form.limit);
    const outstandingPaise = rupeesToPaise(form.balance);
    if (!limitPaise || outstandingPaise > limitPaise) throw new Error('Outstanding balance must fit within a positive credit limit.');
    if (limitPaise < outstandingPaise && limitPaise !== item.limitPaise) {
      throw new Error('The limit cannot be lower than the outstanding balance.');
    }
    return { ...changes, currency, limitPaise, outstandingPaise };
  }
  if (!isDebit(item)) return { name, institution: form.institution.trim() };
  const balance = rupeesToPaise(form.balance);
  return {
    name, currency, type: form.type, institution: form.institution.trim(),
    currentBalancePaise: balance,
    openingBalancePaise: item.openingBalancePaise ?? balance,
    balanceAsOf: form.balanceAsOf, balanceReliable: true,
    preventOverdraft: form.preventOverdraft === 'on',
    balanceTargetPaise: rupeesToPaise(form.target || '0'),
  };
}

function goalFields(form, item) {
  const name = form.name.trim();
  if (!name) throw new Error('Enter a goal name.');
  const targetPaise = rupeesToPaise(form.target);
  if (!targetPaise) throw new Error('Enter a positive target.');
  return {
    name, targetPaise, cover: form.cover, description: form.description.trim(),
    monthlyContributionPaise: rupeesToPaise(form.monthly || '0'), targetDate: form.targetDate,
    ...(!item.id && { savedPaise: 0 }),
  };
}

export function WalletEditor({ collection, item = {}, onClose }) {
  const { user } = useAuth();
  const [credit, setCredit] = useState(collection === 'creditCards');
  const [limit, setLimit] = useState(item.limitPaise == null ? '' : String(item.limitPaise / 100));
  const [creditBalance, setCreditBalance] = useState(null);
  const currentCreditBalance = credit && item.id ? (item.outstandingPaise ?? 0) / 100 : '';
  const details = cardDetails(item);
  const legacy = collection === 'accounts' && !isDebit(item);
  const missingLimit = !!item.id && !item.limitPaise;
  const goal = collection === 'savingsGoals';
  const target = goal ? collection : credit ? 'creditCards' : 'accounts';
  const title = goal ? (item.id ? 'Edit goal' : 'New goal')
    : !item.id ? 'Add account' : credit || legacy ? 'Edit credit card' : 'Edit account';
  async function save(form) {
    const fields = goal ? goalFields(form, item) : accountFields(form, item, credit, creditBalance !== null);
    if (item.id) {
      if (Object.keys(fields).length) await updateWalletRecord(user.uid, target, item, fields);
    } else await createRecord(user.uid, target, { ...fields, status: 'active' });
  }
  return (
    <WalletForm title={title} onClose={onClose} onSubmit={save}
      submitLabel={goal ? (item.id ? 'Save goal' : 'Create goal') : 'Save account'}>
      {!goal && !item.id && <div className="wallet-switch">
        <Button aria-pressed={!credit} onClick={() => setCredit(false)}><Landmark size={16} />Debit</Button>
        <Button aria-pressed={credit} onClick={() => setCredit(true)}><CreditCard size={16} />Credit</Button>
      </div>}
      <Field label={goal ? 'Saving for' : credit || legacy ? 'Card nickname' : 'Account name'} name="name"
        required maxLength={60} defaultValue={credit ? details.nickname : item.name}
        placeholder={goal ? 'e.g. New laptop' : credit ? 'e.g. Travel card' : 'e.g. Salary account'} />
      {legacy ? <>
        <Field label="Bank name" name="institution" defaultValue={item.institution} />
        <p className="hint-text">This older entry stays separate from your tracked credit limit and payments.</p>
      </> : goal ? <>
        <Money name="target" label="Target amount (INR)" initial={item.targetPaise} min="0.01" />
        <Choice label="Cover" name="cover" options={covers} initial={item.cover || 'Other'} />
        {!item.id && <p className="hint-text">Start at zero, then add money from one or more debit accounts.</p>}
        <details><summary>Goal details</summary><div className="form-stack">
          <Field label="Description"><textarea className="input textarea" name="description" defaultValue={item.description} /></Field>
          <Field label="Target date" name="targetDate" type="date" defaultValue={item.targetDate} />
          <Money name="monthly" label="Monthly contribution (INR)" optional initial={item.monthlyContributionPaise || null} />
        </div></details>
      </> : <>
        {credit ? <>
          <Money key="limit" label="Credit limit" name="limit" value={limit} onChange={(event) => setLimit(event.target.value)} min={missingLimit ? '0' : '0.01'} optional={missingLimit} />
          <Money key="balance" label="Outstanding balance" name="balance" optional={missingLimit} value={creditBalance ?? currentCreditBalance} onChange={(event) => setCreditBalance(event.target.value)} />
          <p className="hint-text">Enter what you currently owe; available credit is calculated from your limit. Never enter a card number, CVV or card PIN.</p>
        </> : <>
          <Money label="Current bank balance" name="balance" initial={item.currentBalancePaise} />
          <Money label="Balance target (optional)" name="target" initial={item.balanceTargetPaise || null} optional />
          <p className="hint-text">Confirm your full balance, including goal savings. Linked activity from the balance date updates this amount.</p>
        </>}
        <details open={credit && !!item.id}><summary>{credit ? 'Card' : 'Account'} details · {item.currency || 'INR'}</summary><div className="form-stack">
          {!item.id && <Choice label="Currency" name="currency" options={['INR', 'USD', 'EUR', 'GBP']} />}
          {credit ? <>
            <Field label="Bank name" name="bankName" defaultValue={details.bankName} />
            <Field label="Billing cycle" name="billingCycle" defaultValue={details.billingCycle} />
            <Field label="Statement day" name="statementDate" type="number" min="1" max="31" defaultValue={details.statementDate ?? ''} />
            <Field label="Due day" name="dueDate" type="number" min="1" max="31" defaultValue={details.dueDate ?? ''} />
          </> : <>
            <Choice label="Account type" name="type" initial={item.type || 'Debit card'} options={accountTypes} />
            <Field label="Institution" name="institution" defaultValue={item.institution} />
            <Field label="Balance as of" name="balanceAsOf" type="date" required max={getCalendarDateKey()}
              defaultValue={(item.balanceReliable && item.balanceAsOf) || getCalendarDateKey()} />
            <label className="check-choice"><input name="preventOverdraft" type="checkbox" defaultChecked={item.preventOverdraft ?? true} />Prevent overdrafts</label>
          </>}
        </div></details>
      </>}
    </WalletForm>
  );
}

function previewChange(goal, source, text, kind) {
  if (!text) return {};
  try {
    const amountPaise = rupeesToPaise(text);
    const { savedPaise, reservedPaise } = goalChange(goal, source, amountPaise, kind);
    return { amountPaise, savedPaise, reservedPaise };
  } catch (e) {
    return { error: e.message };
  }
}

export function GoalFunding({ goal, accounts, release, onClose }) {
  const { user } = useAuth();
  const unlinked = unlinkedSavings(goal);
  const sources = accounts.filter((account) => canReserve(account) &&
    (release ? goal.allocations?.[account.id] > 0 : availableDebit(account) > 0));
  const [accountId, setAccountId] = useState(sources[0]?.id || '');
  const [text, setText] = useState('');
  const source = sources.find((account) => account.id === accountId);
  const kind = release ? 'withdrawal' : 'contribution';
  const canReleaseUnlinked = release && unlinked > 0;
  const validSource = source || (!accountId && canReleaseUnlinked);
  const preview = previewChange(goal, source, text, kind);
  const delta = source && preview.amountPaise ? preview.amountPaise * (release ? -1 : 1) : 0;
  const action = release ? 'Release' : 'Set aside';

  return (
    <WalletForm title={(release ? 'Release from ' : 'Add to ') + goal.name} onClose={onClose}
      disabled={!validSource || !preview.amountPaise}
      onSubmit={() => recordGoalContribution(user.uid, goal.id, accountId, preview.amountPaise, getCalendarDateKey(), kind)}
      submitLabel={preview.amountPaise ? action + ' ' + walletMoney(preview.amountPaise) : action}>
      {!sources.length && !canReleaseUnlinked ? <p className="hint-text">Add or confirm an INR debit account with money available first.</p> : <>
        <Field label={release ? 'Release back to' : 'Set aside from'}>
          <select className="input" value={accountId} onChange={(event) => setAccountId(event.target.value)}>
            {sources.map((account) => <option key={account.id} value={account.id}>
              {account.name} · {walletMoney(release ? goal.allocations[account.id] : availableDebit(account))} {release ? 'saved' : 'left'}
            </option>)}
            {canReleaseUnlinked && <option value="">Unlinked savings · {walletMoney(unlinked)}</option>}
          </select>
        </Field>
        <Money label="Amount (INR)" name="amount" min="0.01" value={text} onChange={(event) => setText(event.target.value)} />
        <div className="wallet-actions wallet-quick">
          {[500, 1000, 5000].map((amount) => <Button key={amount} variant="secondary" onClick={() => setText(String(amount))}>{walletMoney(amount * 100)}</Button>)}
        </div>
        <div className="wallet-preview" aria-live="polite">
          {source && <>
            <div>Bank balance <b>{walletMoney(source.currentBalancePaise)}</b></div>
            <div>Left in this account <b>{walletMoney(availableDebit(source) - delta)}</b></div>
            {accounts.filter(canReserve).length > 1 &&
              <div>Left across accounts <b>{walletMoney(walletTotals(accounts, []).available - delta)}</b></div>}
          </>}
          <div>Saved for this goal <b>{walletMoney(preview.savedPaise ?? goal.savedPaise)} of {walletMoney(goal.targetPaise)}</b></div>
        </div>
        {preview.error && <p className="inline-error" role="alert">{preview.error}</p>}
        <p className="wallet-note"><PiggyBank size={18} />{!source ? 'Releasing earlier unlinked savings only changes this goal.'
          : release ? 'This money becomes available to spend again.' : 'The money stays in your bank. You can release it anytime.'}</p>
      </>}
    </WalletForm>
  );
}

export function WalletPayment({ accounts, card, onClose }) {
  const { user } = useAuth();
  const [sourceId, setSourceId] = useState('');
  const source = accounts.find((item) => item.id === sourceId &&
    (!card || (item.currency || 'INR') === (card.currency || 'INR')));
  const currency = card ? card.currency || 'INR' : source?.currency || 'INR';
  async function save(form) {
    const amountPaise = rupeesToPaise(form.amount);
    if (card) await recordCreditCardPayment(user.uid, card, source, amountPaise, form.date);
    else await transferBetweenAccounts(user.uid, { fromAccountId: sourceId, toAccountId: form.to, date: form.date, notes: form.notes, amountPaise });
  }

  return (
    <WalletForm title={card ? 'Pay ' + card.nickname : 'Transfer between accounts'} onClose={onClose} onSubmit={save}
      submitLabel={card ? 'Record payment' : 'Record transfer'} disabled={!source}>
      <p className="hint-text">Records a balance change without adding an expense. No money is sent.</p>
      {card ? (
        <PaymentChips choices={paymentChoices({ accountId: sourceId }, accounts, [], currency)}
          required onChange={({ accountId }) => setSourceId(accountId)} />
      ) : <Field label="From account">
        <select className="input" required value={sourceId} onChange={(event) => setSourceId(event.target.value)}>
          <option disabled value="">Choose account</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name} · {a.currency || 'INR'}</option>
          ))}
        </select>
      </Field>}
      {!card && <Field label="To account">
        <select className="input" key={sourceId} name="to" defaultValue="" required>
          <option value="" disabled>Choose account</option>
          {accounts.filter((a) => a.id !== sourceId && (a.currency || 'INR') === currency).map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
      </Field>}
      <Money label={'Amount (' + currency + ')'} name="amount" min="0.01" />
      <Field label="Date" type="date" name="date" defaultValue={getCalendarDateKey()} required />
      {!card && <Field label="Notes" name="notes" />}
    </WalletForm>
  );
}
