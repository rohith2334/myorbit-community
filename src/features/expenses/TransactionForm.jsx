import { useMemo, useRef, useState } from 'react';
import { INCOME_SOURCES, PAYMENT_METHODS } from './categories';
import { paiseToRupees, rupeesToPaise } from './money';
import { buildExpenseShares, validateParticipants } from './groupUtils';
import { expenseSchema, incomeSchema, parseForm } from '../shared/validation';
import { getCalendarDateKey } from '../shared/dateUtils';
import { TodayExpenseForm } from '../today/TodayExpenseForm';

function getDefaultValues(type, initialRecord, currentPersonId, initialDate) {
  const record = initialRecord || {};
  return {
    title: record.title || '',
    amount: record.amountPaise ? paiseToRupees(record.amountPaise).toFixed(2) : '',
    categoryId: record.categoryId || '',
    subcategoryId: record.subcategoryId || '',
    date: record.date || initialDate || getCalendarDateKey(),
    paymentMethod: record.paymentMethod || PAYMENT_METHODS[0],
    accountId: record.accountId || '',
    creditCardId: record.creditCardId || '',
    paidByPersonId: record.paidByPersonId || currentPersonId || '',
    membersPresent: record.membersPresent || 1,
    splitType: record.splitType || 'equal',
    participants: (record.participants || (initialRecord ? [] : [{ personId: currentPersonId || '' }]))
      .filter((item) => item.personId),
    customAmounts: Object.fromEntries(
      (record.participantShares || []).map((share) => [share.personId, String(paiseToRupees(share.amountPaise).toFixed(2))]),
    ),
    percentages: Object.fromEntries(
      (record.participantShares || []).map((share) => [share.personId, String(share.percentage ?? '')]),
    ),
    merchant: record.merchant || '',
    notes: record.notes || '',
    tags: (record.tags || []).join(', '),
    source: record.source || INCOME_SOURCES[0],
  };
}

export function TransactionForm({
  type,
  initialRecord,
  categories,
  accounts = [],
  creditCards = [],
  people,
  currentPersonId,
  initialDate,
  onAddPerson,
  onAddCategory,
  commonPeople = [],
  onSave,
  onCancel,
}) {
  const [values, setValues] = useState(() =>
    getDefaultValues(type, initialRecord, currentPersonId, initialDate),
  );
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [newPersonName, setNewPersonName] = useState('');
  const [addingPerson, setAddingPerson] = useState(false);
  const selectedCategory = categories.find((category) => category.id === values.categoryId);
  const splitResult = useMemo(() => {
    if (type !== 'expense' || !values.amount || Number(values.membersPresent) < 1) return null;
    try {
      const membersPresent = Number(values.membersPresent);
      const participants = values.participants.map((participant) => ({
        ...participant,
        amountPaise: values.customAmounts[participant.personId]
          ? rupeesToPaise(values.customAmounts[participant.personId])
          : 0,
        percentage: Number(values.percentages[participant.personId]) || 0,
      }));
      validateParticipants(membersPresent, participants);
      return buildExpenseShares(
        rupeesToPaise(values.amount),
        values.splitType,
        participants,
        membersPresent,
      );
    } catch (error) {
      return { error: error.message };
    }
  }, [type, values.amount, values.customAmounts, values.membersPresent, values.participants, values.percentages, values.splitType]);

  function update(field, value) {
    setFormError('');
    setValues((current) => ({ ...current, [field]: value }));
  }

  async function addPerson() {
    setAddingPerson(true);
    setFormError('');
    try {
      const personId = await onAddPerson(newPersonName);
      update('paidByPersonId', personId);
      setNewPersonName('');
    } catch (error) {
      setFormError(`Could not add person: ${error.message}`);
    } finally {
      setAddingPerson(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (savingRef.current) return;
    let result;
    try {
      const amountPaise = rupeesToPaise(values.amount);
      if (type === 'income') {
        result = parseForm(incomeSchema, {
          ...values,
          amountPaise,
        });
      } else {
        const membersPresent = Number(values.membersPresent);
        const participants = values.participants.map((participant) => ({
          ...participant,
          amountPaise: values.customAmounts[participant.personId]
            ? rupeesToPaise(values.customAmounts[participant.personId])
            : 0,
          percentage: Number(values.percentages[participant.personId]) || 0,
        }));
        const participantStatus = validateParticipants(membersPresent, participants);
        const shares = buildExpenseShares(amountPaise, values.splitType, participants, membersPresent);
        result = parseForm(expenseSchema, {
          ...values,
          amountPaise,
          membersPresent,
          participants: participants.map(({ personId }) => ({ personId })),
          participantShares: shares.participantShares,
          unidentifiedAttendees: participantStatus.unidentifiedAttendees,
          unidentifiedSharePaise: shares.unidentifiedSharePaise,
          unidentifiedSharePercentage: shares.unidentifiedSharePercentage,
          perPersonAmountPaise: shares.participantShares[0]?.amountPaise || 0,
          tags: values.tags
            .split(',')
            .map((tag) => tag.trim())
            .filter(Boolean),
        });
      }
    } catch (error) {
      if (splitResult?.error !== error.message) setFormError(error.message);
      return;
    }

    setErrors(result.errors);
    if (!result.data) return;
    setSaving(true);
    savingRef.current = true;
    setFormError('');
    try {
      await onSave(result.data);
    } catch (error) {
      setFormError(`Could not save transaction: ${error.message}`);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  if (type === 'expense' && !initialRecord?.id) {
    return (
      <TodayExpenseForm
        accounts={accounts}
        categories={categories}
        commonPeople={commonPeople}
        creditCards={creditCards}
        currentPersonId={currentPersonId}
        initialDate={initialDate}
        initialRecord={initialRecord}
        onAddCategory={onAddCategory}
        onAddPerson={onAddPerson}
        onCancel={onCancel}
        onSave={onSave}
        people={people}
        showDate
      />
    );
  }

  return (
    <form className={`form-stack transaction-form${type === 'expense' ? ' transaction-form--expense' : ''}`} onSubmit={submit}>
      {formError && <p className="inline-error inline-error--local transaction-form__error" role="alert">{formError}</p>}
      <label className={`field transaction-form__title${type === 'expense' ? ' transaction-form__field--title' : ''}`}>
        <span className="field__label">{type === 'income' ? 'Income title' : 'Expense title'}</span>
        <input className="input" onChange={(event) => update('title', event.target.value)} value={values.title} />
        {errors.title && <span className="field-error">{errors.title}</span>}
      </label>
      <div className={`form-row transaction-form__amount-date${type === 'expense' ? ' transaction-form__row--amount-date' : ''}`}>
        <label className={`field${type === 'expense' ? ' transaction-form__field--amount' : ''}`}>
          <span className="field__label">Total amount (INR)</span>
          <input
            className="input"
            inputMode="decimal"
            min="0.01"
            onChange={(event) => update('amount', event.target.value)}
            placeholder="0.00"
            step="0.01"
            type="number"
            value={values.amount}
          />
          {errors.amountPaise && <span className="field-error">{errors.amountPaise}</span>}
        </label>
        <label className={`field${type === 'expense' ? ' transaction-form__field--date' : ''}`}>
          <span className="field__label">Date</span>
          <input className="input" onChange={(event) => update('date', event.target.value)} type="date" value={values.date} />
          {errors.date && <span className="field-error">{errors.date}</span>}
        </label>
      </div>

      {type === 'expense' ? (
        <>
          <div className="form-row transaction-form__categories">
            <label className="field transaction-form__field--category">
              <span className="field__label">Category</span>
              <select className="input" onChange={(event) => update('categoryId', event.target.value)} value={values.categoryId}>
                <option value="">Choose category</option>
                {categories.map((category) => <option key={category.id} value={category.id}>{category.emoji ? `${category.emoji} ` : ''}{category.name}</option>)}
              </select>
              {errors.categoryId && <span className="field-error">{errors.categoryId}</span>}
            </label>
            <label className="field transaction-form__field--subcategory">
              <span className="field__label">Subcategory</span>
              <select className="input" onChange={(event) => update('subcategoryId', event.target.value)} value={values.subcategoryId}>
                <option value="">None</option>
                {(selectedCategory?.subcategories || []).map((subcategory) => (
                  <option key={subcategory} value={subcategory}>{subcategory}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="form-row transaction-form__payment">
            <label className="field transaction-form__field--payment">
              <span className="field__label">Payment method</span>
              <select className="input" onChange={(event) => update('paymentMethod', event.target.value)} value={values.paymentMethod}>
                {PAYMENT_METHODS.map((method) => <option key={method}>{method}</option>)}
              </select>
            </label>
            <label className="field transaction-form__field--account">
              <span className="field__label">Paid from account (optional)</span>
              <select className="input" onChange={(event) => { update('accountId', event.target.value); if (event.target.value) update('creditCardId', ''); }} value={values.accountId}>
                <option value="">No account linked</option>
                {accounts.map((account) => <option disabled={account.status === 'archived' || (account.currency || 'INR') !== 'INR'} key={account.id} value={account.id}>{account.name}{(account.currency || 'INR') !== 'INR' ? ` · ${account.currency} not supported for INR transactions` : ''}</option>)}
              </select>
            </label>
            <label className="field transaction-form__field--card">
              <span className="field__label">Credit card (optional)</span>
              <select className="input" onChange={(event) => { update('creditCardId', event.target.value); if (event.target.value) update('accountId', ''); }} value={values.creditCardId}>
                <option value="">No credit card linked</option>
                {creditCards.map((card) => <option disabled={card.status === 'archived' || (card.currency || 'INR') !== 'INR'} key={card.id} value={card.id}>{card.nickname} · {card.bankName}{(card.currency || 'INR') !== 'INR' ? ` · ${card.currency} not supported for INR transactions` : ''}</option>)}
              </select>
            </label>
          </div>
          <label className="field transaction-form__field--payer">
            <span className="field__label">Paid by</span>
            <select className="input" onChange={(event) => update('paidByPersonId', event.target.value)} value={values.paidByPersonId}>
              <option value="">Choose payer</option>
              {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select>
            {errors.paidByPersonId && <span className="field-error">{errors.paidByPersonId}</span>}
          </label>
          <div className="inline-add-person transaction-form__add-person">
            <input
              aria-label="New person name"
              className="input"
              onChange={(event) => setNewPersonName(event.target.value)}
              placeholder="Add a person"
              value={newPersonName}
            />
            <button className="button button--secondary" disabled={!newPersonName.trim() || addingPerson} onClick={addPerson} type="button">
              {addingPerson ? 'Adding…' : 'Add person'}
            </button>
          </div>
          <label className="field transaction-form__participants">
            <span className="field__label">Participants</span>
            <div className="participant-choices">
              {people.filter((person) => person.status !== 'archived').map((person) => (
                <label className="check-choice" key={person.id}>
                  <input
                    checked={values.participants.some((item) => item.personId === person.id)}
                    onChange={(event) => {
                      const participants = event.target.checked
                        ? [...values.participants, { personId: person.id }]
                        : values.participants.filter((item) => item.personId !== person.id);
                      update('participants', participants);
                    }}
                    type="checkbox"
                  />
                  {person.name}
                </label>
              ))}
            </div>
            {Number(values.membersPresent) > values.participants.length && (
              <span className="hint-text">
                {Number(values.membersPresent) - values.participants.length} attendee(s) are unidentified. Their shares will remain unassigned; no people will be invented.
              </span>
            )}
            {errors.participants && <span className="field-error">{errors.participants}</span>}
          </label>
          <div className="form-row transaction-form__split-options">
            <label className="field transaction-form__field--members">
              <span className="field__label">Members present</span>
              <input className="input" min="1" max={Number.MAX_SAFE_INTEGER} onChange={(event) => update('membersPresent', event.target.value)} type="number" value={values.membersPresent} />
              {errors.membersPresent && <span className="field-error">{errors.membersPresent}</span>}
            </label>
            <label className="field transaction-form__field--split-type">
              <span className="field__label">Split type</span>
              <select className="input" onChange={(event) => update('splitType', event.target.value)} value={values.splitType}>
                <option value="equal">Equal split</option>
                <option value="custom">Custom amount</option>
                <option value="percentage">Percentage</option>
              </select>
            </label>
          </div>
          {values.splitType !== 'equal' && (
            <fieldset className="form-fieldset transaction-form__shares">
              <legend className="field__label">Participant shares</legend>
              {values.participants.map(({ personId }) => {
                const person = people.find((item) => item.id === personId);
                return (
                  <label className="field share-input-row" key={personId}>
                    <span className="field__label">{person?.name || 'Person'}</span>
                    <input
                      className="input"
                      inputMode="decimal"
                      min="0"
                      onChange={(event) => {
                        const field = values.splitType === 'custom' ? 'customAmounts' : 'percentages';
                        update(field, { ...values[field], [personId]: event.target.value });
                      }}
                      placeholder={values.splitType === 'custom' ? '0.00' : '0'}
                      step={values.splitType === 'custom' ? '0.01' : '0.01'}
                      type="number"
                      value={values.splitType === 'custom' ? values.customAmounts[personId] || '' : values.percentages[personId] || ''}
                    />
                    {values.splitType === 'percentage' && <span>%</span>}
                  </label>
                );
              })}
            </fieldset>
          )}
          <div className="field transaction-form__preview">
            <span className="field__label">Split preview</span>
            {splitResult?.error ? (
              <p className="field-error" role="alert">{splitResult.error}</p>
            ) : splitResult ? (
              <div className="split-preview-list">
                {splitResult.participantShares.map((share) => (
                  <div key={share.personId}>
                    <span>{people.find((person) => person.id === share.personId)?.name || 'Person'}</span>
                    <strong>{paiseToRupees(share.amountPaise).toFixed(2)}</strong>
                  </div>
                ))}
                {splitResult.unidentifiedAttendees > 0 && (
                  <div>
                    <span>{splitResult.unidentifiedAttendees} unidentified attendee(s)</span>
                    <strong>{paiseToRupees(splitResult.unidentifiedSharePaise).toFixed(2)}</strong>
                  </div>
                )}
              </div>
            ) : (
              <div aria-live="polite" className="input read-only-value">
                Select participants and enter an amount to preview shares.
              </div>
            )}
          </div>
          <p className="hint-text transaction-form__guidance">Participants are the people whose shares are recorded. Unknown attendees are not assigned identities and do not create settlement obligations. Saving a group expense does not record a settlement or update an account balance.</p>
          <label className="field transaction-form__field--merchant">
            <span className="field__label">Merchant (optional)</span>
            <input className="input" onChange={(event) => update('merchant', event.target.value)} value={values.merchant} />
          </label>
          <label className="field transaction-form__field--tags">
            <span className="field__label">Tags (comma separated)</span>
            <input className="input" onChange={(event) => update('tags', event.target.value)} placeholder="work, weekend" value={values.tags} />
          </label>
        </>
      ) : (
        <>
          <label className={`field${type === 'expense' ? ' transaction-form__notes' : ''}`}>
            <span className="field__label">Income source</span>
            <select className="input" onChange={(event) => update('source', event.target.value)} value={values.source}>
              {INCOME_SOURCES.map((source) => <option key={source}>{source}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="field__label">Account (optional)</span>
            <select className="input" onChange={(event) => update('accountId', event.target.value)} value={values.accountId}>
              <option value="">No account linked</option>
              {accounts.filter((account) => account.status !== 'archived').map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
            </select>
          </label>
        </>
      )}
      <label className="field">
        <span className="field__label">Notes (optional)</span>
        <textarea className="input textarea" onChange={(event) => update('notes', event.target.value)} value={values.notes} />
      </label>
      {type === 'expense' && (
        <div className="form-row transaction-form__options">
          <label className="check-choice check-choice--disabled">
            <input disabled type="checkbox" /> Receipt upload (Phase 4)
          </label>
          <label className="check-choice check-choice--disabled">
            <input disabled type="checkbox" /> Recurring (Phase 4)
          </label>
        </div>
      )}
      <div className={`modal__actions${type === 'expense' ? ' transaction-form__actions' : ''}`}>
        <button className="button button--secondary" onClick={onCancel} type="button">Cancel</button>
        <button className="button button--primary" disabled={saving} type="submit">
          {saving ? 'Saving…' : initialRecord ? 'Save changes' : `Add ${type}`}
        </button>
      </div>
    </form>
  );
}
