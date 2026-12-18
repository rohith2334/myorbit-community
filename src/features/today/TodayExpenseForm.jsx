import { useMemo, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Modal } from '../../components/ui';
import { expenseSchema, parseForm } from '../shared/validation';
import { getCalendarDateKey } from '../shared/dateUtils';
import { buildExpenseShares } from '../expenses/groupUtils';
import { paiseToRupees, rupeesToPaise } from '../expenses/money';
import { getPersonAvatar } from '../people/personAvatar';

function getPaymentMethod(account) {
  const type = (account.type || '').toLowerCase();
  if (type.includes('cash')) return 'Cash';
  if (type.includes('upi')) return 'UPI';
  if (type.includes('debit')) return 'Debit Card';
  if (type.includes('credit')) return 'Credit Card';
  return 'Bank Transfer';
}

function normalizePersonName(name) {
  return name.trim().toLocaleLowerCase();
}

function buildShareWeightSplit(totalPaise, participants, splitValues) {
  if (!participants.length) throw new Error('Select at least one person to split this expense.');
  const weights = participants.map((participant) => Number(splitValues[participant.personId] || 1));
  if (weights.some((weight) => !Number.isInteger(weight) || weight < 1)) {
    throw new Error('Each share must be a positive whole number.');
  }
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const allocations = participants.map((participant, index) => {
    const exactPaise = (totalPaise * weights[index]) / totalWeight;
    return {
      personId: participant.personId,
      amountPaise: Math.floor(exactPaise),
      remainder: exactPaise % 1,
      index,
    };
  });
  const remainderPaise = totalPaise - allocations.reduce((sum, item) => sum + item.amountPaise, 0);
  const remainderOrder = [...allocations]
    .sort((left, right) => right.remainder - left.remainder || left.index - right.index);
  for (let index = 0; index < remainderPaise; index += 1) {
    remainderOrder[index].amountPaise += 1;
  }
  return {
    participantShares: allocations.map(({ personId, amountPaise }) => ({ personId, amountPaise })),
    unidentifiedAttendees: 0,
    unidentifiedSharePaise: 0,
    unidentifiedSharePercentage: 0,
  };
}

export function TodayExpenseForm({
  accounts,
  categories,
  creditCards,
  currentPersonId,
  people = [],
  commonPeople = [],
  initialDate = getCalendarDateKey(),
  initialRecord = null,
  showDate = false,
  onAddCategory,
  onAddPerson,
  onCancel,
  onSave,
}) {
  const [amount, setAmount] = useState(() =>
    initialRecord?.amountPaise ? paiseToRupees(initialRecord.amountPaise).toFixed(2) : '',
  );
  const [note, setNote] = useState(initialRecord?.title || '');
  const [description, setDescription] = useState(initialRecord?.notes || '');
  const [categoryId, setCategoryId] = useState(initialRecord?.categoryId || '');
  const [paymentSource, setPaymentSource] = useState(
    initialRecord?.accountId ? `account:${initialRecord.accountId}`
      : initialRecord?.creditCardId ? `card:${initialRecord.creditCardId}` : '',
  );
  const [paidByPersonId, setPaidByPersonId] = useState(
    initialRecord?.paidByPersonId || currentPersonId || 'current-user',
  );
  const [tags, setTags] = useState((initialRecord?.tags || []).join(', '));
  const [selectedPeople, setSelectedPeople] = useState(() => {
    const savedParticipants = (initialRecord?.participants || initialRecord?.participantShares || [])
      .map((participant) => participant.personId)
      .filter(Boolean);
    return initialRecord ? savedParticipants : currentPersonId ? [currentPersonId] : [];
  });
  const [splitType, setSplitType] = useState(initialRecord?.splitType || 'equal');
  const [splitValues, setSplitValues] = useState(() => Object.fromEntries(
    (initialRecord?.participantShares || []).map((share) => [
      share.personId,
      initialRecord.splitType === 'percentage'
        ? String(share.percentage ?? '')
        : String(paiseToRupees(share.amountPaise).toFixed(2)),
    ]),
  ));
  const [date, setDate] = useState(initialRecord?.date || initialDate);
  const [addedPeople, setAddedPeople] = useState([]);
  const [personSearch, setPersonSearch] = useState('');
  const [showSplitDialog, setShowSplitDialog] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const [newCategoryEmoji, setNewCategoryEmoji] = useState('');
  const [createdCategories, setCreatedCategories] = useState([]);
  const [showCategoryInput, setShowCategoryInput] = useState(false);
  const [splitDialogError, setSplitDialogError] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const activeAccounts = accounts.filter((item) =>
    item.status !== 'archived' && (item.currency || 'INR') === 'INR',
  );
  const activeCards = creditCards.filter((item) =>
    item.status !== 'archived' && (item.currency || 'INR') === 'INR',
  );
  const availableCategories = [
    ...categories,
    ...createdCategories.filter((created) => !categories.some((category) => category.id === created.id)),
  ];
  const availablePeople = useMemo(() => {
    const seenIds = new Set();
    const seenNames = new Set();
    return [
      ...people.filter((person) => person.status !== 'archived'),
      ...addedPeople.filter((person) => !people.some((existing) => existing.id === person.id)),
      ...commonPeople,
    ].filter((person) => {
      const normalizedName = normalizePersonName(person.name);
      if (seenIds.has(person.id) || seenNames.has(normalizedName)) return false;
      seenIds.add(person.id);
      seenNames.add(normalizedName);
      return true;
    });
  }, [addedPeople, commonPeople, people]);
  const displayCommonPeople = useMemo(() => {
    const seenNames = new Set();
    return commonPeople
      .map((person) => availablePeople.find((item) =>
        normalizePersonName(item.name) === normalizePersonName(person.name),
      ) || person)
      .filter((person) => {
        const name = normalizePersonName(person.name);
        if (seenNames.has(name)) return false;
        seenNames.add(name);
        return true;
      });
  }, [availablePeople, commonPeople]);
  const currentPerson = availablePeople.find((person) => person.id === currentPersonId);
  const currentPersonOption = useMemo(() => currentPerson || (currentPersonId
    ? { id: currentPersonId, name: 'You', status: 'active' }
    : null), [currentPerson, currentPersonId]);
  const payerPeople = useMemo(() => currentPersonOption &&
    !availablePeople.some((person) => person.id === currentPersonOption.id)
    ? [currentPersonOption, ...availablePeople]
    : availablePeople, [availablePeople, currentPersonOption]);
  const shortcutPeople = useMemo(() => {
    const seenNames = new Set();
    return [currentPersonOption, ...displayCommonPeople].filter((person) => {
      if (!person) return false;
      const name = normalizePersonName(person.name);
      if (seenNames.has(name)) return false;
      seenNames.add(name);
      return true;
    });
  }, [currentPersonOption, displayCommonPeople]);
  const participants = selectedPeople;
  const isPersonSelected = (personId) => participants.includes(personId);
  let amountForPreview = 0;
  try {
    if (amount) amountForPreview = rupeesToPaise(amount);
  } catch {
    amountForPreview = 0;
  }
  let splitParticipants = [];
  let splitError = '';
  try {
    splitParticipants = participants.map((personId) => ({
      personId,
      amountPaise: splitType === 'custom' && splitValues[personId]
        ? rupeesToPaise(splitValues[personId])
        : 0,
      percentage: splitType === 'percentage' ? Number(splitValues[personId]) || 0 : 0,
    }));
  } catch (error) {
    splitError = error.message;
  }
  let splitResult = null;
  if (amountForPreview > 0 && !splitError) {
    try {
      splitResult = splitType === 'shares'
        ? buildShareWeightSplit(amountForPreview, splitParticipants, splitValues)
        : buildExpenseShares(
          amountForPreview,
          splitType,
          splitParticipants,
          participants.length || 1,
        );
    } catch (error) {
      splitError = error.message;
    }
  }
  const selectedSplitPeople = useMemo(() => participants
    .map((personId) => availablePeople.find((person) => person.id === personId)
      || (currentPersonOption?.id === personId ? currentPersonOption : null))
    .filter(Boolean), [availablePeople, currentPersonOption, participants]);
  const dialogPeople = useMemo(() => {
    const query = personSearch.trim().toLowerCase();
    if (!query) return [];
    const searchedPeople = availablePeople.filter((person) =>
      person.name.toLowerCase().includes(query) && !participants.includes(person.id),
    );
    const seenIds = new Set();
    return searchedPeople.filter((person) => {
      if (seenIds.has(person.id)) return false;
      seenIds.add(person.id);
      return true;
    });
  }, [availablePeople, participants, personSearch]);
  const exactSearchMatch = availablePeople.some((person) =>
    person.name.trim().toLowerCase() === personSearch.trim().toLowerCase(),
  );

  async function addCategory() {
    const name = newCategory.trim();
    if (!name) return;
    const duplicate = availableCategories.find((category) => category.name.trim().toLowerCase() === name.toLowerCase());
    if (duplicate) {
      setCategoryId(duplicate.id);
      setNewCategory('');
      setNewCategoryEmoji('');
      setShowCategoryInput(false);
      return;
    }
    setFormError('');
    try {
      const id = newCategoryEmoji.trim()
        ? await onAddCategory(name, newCategoryEmoji.trim())
        : await onAddCategory(name);
      setCreatedCategories((current) => [...current, {
        id,
        name,
        emoji: newCategoryEmoji.trim(),
        color: '#A8D5F2',
        subcategories: [],
        isCustom: true,
      }]);
      setCategoryId(id);
      setNewCategory('');
      setShowCategoryInput(false);
    } catch (error) {
      setFormError(`Could not add category: ${error.message}`);
    }
  }

  function togglePerson(personId) {
    const person = availablePeople.find((item) => item.id === personId)
      || (currentPersonOption?.id === personId ? currentPersonOption : null);
    if (!person) return;
    const normalizedName = normalizePersonName(person.name);
    const samePerson = (id) => {
      const item = availablePeople.find((candidate) => candidate.id === id)
        || (currentPersonOption?.id === id ? currentPersonOption : null);
      return item && normalizePersonName(item.name) === normalizedName;
    };
    setSelectedPeople((current) => {
      const samePersonIsSelected = current.some(samePerson);
      return samePersonIsSelected
        ? current.filter((id) => !samePerson(id))
        : [...current.filter((id) => !samePerson(id)), personId];
    });
    setFormError('');
    setSplitDialogError('');
  }

  function changeSplitType(nextType) {
    if (nextType !== splitType) setSplitValues({});
    setSplitType(nextType);
    setSplitDialogError('');
  }

  async function addPerson() {
    const name = personSearch.trim();
    if (!name || !onAddPerson) return;
    const existingPerson = availablePeople.find((person) =>
      normalizePersonName(person.name) === normalizePersonName(name),
    );
    if (existingPerson) {
      togglePerson(existingPerson.id);
      return;
    }
    setSplitDialogError('');
    try {
      const id = await onAddPerson(name);
      setAddedPeople((current) => [...current, { id, name, status: 'active' }]);
      setSelectedPeople((current) => [...current, id]);
      setPersonSearch('');
      setSplitDialogError('');
    } catch (error) {
      setSplitDialogError(`Could not add person: ${error.message}`);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (savingRef.current) return;
    const [sourceKind, sourceId] = paymentSource.split(':');
    const account = sourceKind === 'account' ? activeAccounts.find((item) => item.id === sourceId) : null;
    const card = sourceKind === 'card' ? activeCards.find((item) => item.id === sourceId) : null;
    let amountPaise;
    try {
      amountPaise = rupeesToPaise(amount);
    } catch (error) {
      setErrors({ amountPaise: error.message });
      return;
    }
    if (!participants.length) {
      setFormError('Select at least one person to split this expense.');
      return;
    }
    if (splitError) {
      setFormError(splitError);
      return;
    }
    let shares;
    try {
      shares = splitType === 'shares'
        ? buildShareWeightSplit(amountPaise, splitParticipants, splitValues)
        : buildExpenseShares(amountPaise, splitType, splitParticipants, participants.length);
    } catch (error) {
      setFormError(error.message);
      return;
    }
    const result = parseForm(expenseSchema, {
      title: note,
      amountPaise,
      categoryId,
      subcategoryId: '',
      date,
      paymentMethod: card ? 'Credit Card' : account ? getPaymentMethod(account) : 'Other',
      accountId: account?.id || '',
      creditCardId: card?.id || '',
      paidByPersonId,
      membersPresent: participants.length || 1,
      splitType: splitType === 'shares' ? 'custom' : splitType,
      perPersonAmountPaise: shares.participantShares[0]?.amountPaise || 0,
      participants: participants.map((personId) => ({ personId })),
      participantShares: shares.participantShares,
      unidentifiedAttendees: shares.unidentifiedAttendees,
      unidentifiedSharePaise: shares.unidentifiedSharePaise,
      unidentifiedSharePercentage: shares.unidentifiedSharePercentage,
      merchant: '',
      notes: description,
      tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean),
    });
    setErrors(result.errors);
    setFormError('');
    if (!result.data) return;
    setSaving(true);
    savingRef.current = true;
    try {
      await onSave(result.data);
      setAmount('');
      setNote('');
      setDescription('');
      setCategoryId('');
      setPaymentSource('');
      setPaidByPersonId(currentPersonId || 'current-user');
      setTags('');
      setSelectedPeople(currentPersonId ? [currentPersonId] : []);
      setSplitType('equal');
      setSplitValues({});
      setDate(initialDate);
      setErrors({});
    } catch (error) {
      setFormError(`Could not save expense: ${error.message}`);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const selectedNames = participants.map((personId) => {
    const person = availablePeople.find((item) => item.id === personId)
      || (currentPersonOption?.id === personId ? currentPersonOption : null);
    return personId === currentPersonId ? 'You' : person?.name || 'Person';
  });
  const splitTypeLabel = {
    equal: 'Split evenly',
    shares: 'Split by shares',
    custom: 'Split by amount',
    percentage: 'Split by percentage',
  }[splitType];
  const splitOptions = [
    { value: 'custom', label: 'Amount' },
    { value: 'shares', label: 'Shares' },
    { value: 'percentage', label: 'Percent' },
  ];

  function renderSplitPerson(person) {
    const selected = isPersonSelected(person.id);
    const name = person.id === currentPersonId ? 'You' : person.name;
    const share = splitResult?.participantShares.find((item) => item.personId === person.id);
    const avatar = getPersonAvatar(person);
    return (
      <div className={`today-split-person${selected ? ' is-selected' : ''}`} key={person.id}>
        <label className="today-split-person__identity">
          <input
            aria-label={`Include ${name} in split`}
            checked={selected}
            onChange={() => togglePerson(person.id)}
            type="checkbox"
          />
          <span aria-hidden="true" className="today-split-person__avatar" style={{ backgroundColor: avatar.backgroundColor }}>
            {avatar.emoji}
          </span>
          <span className="today-split-person__name">
            <strong>{name}</strong>
            {selected && share && ['equal', 'shares'].includes(splitType) && (
              <small>₹{(share.amountPaise / 100).toFixed(2)}</small>
            )}
          </span>
        </label>
        {selected && splitType === 'shares' && (
          <div className="today-share-stepper">
            <button
              aria-label={`Remove one share from ${name}`}
              disabled={Number(splitValues[person.id] || 1) <= 1}
              onClick={() => setSplitValues((current) => ({
                ...current,
                [person.id]: Math.max(1, Number(current[person.id] || 1) - 1),
              }))}
              type="button"
            >
              −
            </button>
            <span aria-label={`${name} shares`}>{splitValues[person.id] || 1}</span>
            <button
              aria-label={`Add one share to ${name}`}
              disabled={Number(splitValues[person.id] || 1) >= 100}
              onClick={() => setSplitValues((current) => ({
                ...current,
                [person.id]: Math.min(100, Number(current[person.id] || 1) + 1),
              }))}
              type="button"
            >
              +
            </button>
          </div>
        )}
        {selected && (splitType === 'custom' || splitType === 'percentage') && (
          <label className="today-split-value">
            <span className="sr-only">
              {splitType === 'percentage' ? `${name} percentage` : `${name} amount`}
            </span>
            <input
              aria-label={splitType === 'percentage' ? `${name} percentage` : `${name} amount`}
              className="input"
              inputMode="decimal"
              min="0"
              max={splitType === 'percentage' ? '100' : undefined}
              onChange={(event) => setSplitValues((current) => ({
                ...current,
                [person.id]: event.target.value,
              }))}
              placeholder="0"
              step="0.01"
              type="number"
              value={splitValues[person.id] || ''}
            />
            <span>{splitType === 'percentage' ? '%' : '₹'}</span>
          </label>
        )}
      </div>
    );
  }

  return (
    <form
      className={`form-stack today-expense-form${showDate ? ' today-expense-form--with-date' : ''}${onCancel ? ' today-expense-form--with-cancel' : ''}`}
      onSubmit={submit}
    >
      {formError && <p className="inline-error inline-error--local today-expense-form-error" role="alert">{formError}</p>}
      <label className="field today-expense-field--amount">
        <span className="field__label">Amount (INR)</span>
        <input
          autoFocus
          className="input today-amount-input"
          inputMode="decimal"
          min="0.01"
          onChange={(event) => setAmount(event.target.value)}
          placeholder="0.00"
          step="0.01"
          type="number"
          value={amount}
        />
        {errors.amountPaise && <span className="field-error">{errors.amountPaise}</span>}
      </label>

      {showDate && (
        <label className="field today-expense-field--date">
          <span className="field__label">Date</span>
          <input
            aria-label="Date"
            className="input"
            onChange={(event) => setDate(event.target.value)}
            type="date"
            value={date}
          />
        </label>
      )}

      <label className="field today-expense-field--note">
        <span className="field__label">Note <span className="field__optional">Title</span></span>
        <input
          className="input"
          maxLength={120}
          onChange={(event) => setNote(event.target.value)}
          placeholder="e.g. Lunch with Alex"
          value={note}
        />
        {errors.title && <span className="field-error">{errors.title}</span>}
      </label>

      <div className="field today-expense-field--category">
        <span className="field__label">Category</span>
        <div className="today-category-row">
          <select aria-label="Category" className="input" onChange={(event) => setCategoryId(event.target.value)} value={categoryId}>
            <option value="">Choose category</option>
            {availableCategories.map((category) => <option key={category.id} value={category.id}>{category.emoji ? `${category.emoji} ` : ''}{category.name}</option>)}
          </select>
          <button
            aria-label={showCategoryInput ? 'Cancel adding category' : 'Add category'}
            className="icon-button"
            onClick={() => setShowCategoryInput((current) => !current)}
            type="button"
          >
            {showCategoryInput ? <X size={16} /> : <Plus size={16} />}
          </button>
        </div>
        {errors.categoryId && <span className="field-error">{errors.categoryId}</span>}
        {showCategoryInput && (
          <div className="today-new-category">
            <input
              aria-label="New category name"
              className="input"
              autoFocus
              maxLength={80}
              onChange={(event) => setNewCategory(event.target.value)}
              placeholder="Category name"
              value={newCategory}
            />
            <input
              aria-label="New category emoji"
              className="input today-new-category__emoji"
              maxLength={8}
              onChange={(event) => setNewCategoryEmoji(event.target.value)}
              placeholder="Emoji"
              value={newCategoryEmoji}
            />
            <button className="button button--secondary" disabled={!newCategory.trim()} onClick={addCategory} type="button">Save</button>
          </div>
        )}
      </div>

      <label className="field today-expense-field--description">
        <span className="field__label">Description <span className="field__optional">Optional</span></span>
        <textarea
          aria-label="Description"
          className="input textarea today-description"
          maxLength={1000}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Add a little more detail"
          value={description}
        />
      </label>

      <div className="field today-expense-field--sharing">
        <span className="field__label">Shared with <span className="field__optional">Private tracking only</span></span>
        <button
          aria-haspopup="dialog"
          className="today-split-trigger"
          onClick={() => {
            setPersonSearch('');
            setSplitDialogError('');
            setShowSplitDialog(true);
          }}
          type="button"
        >
          <span className="today-split-trigger__summary">
            {selectedNames.length
              ? selectedNames.slice(0, 3).join(', ') + (selectedNames.length > 3 ? ` +${selectedNames.length - 3}` : '')
              : 'Choose who shares this expense'}
          </span>
          <span className="today-split-trigger__details">
            {selectedNames.length} {selectedNames.length === 1 ? 'person' : 'people'} · {splitTypeLabel}
          </span>
          <span className="today-split-trigger__action">Edit split</span>
        </button>
      </div>

      <label className="field today-expense-field--payment">
        <span className="field__label">Pay with</span>
        <select className="input" onChange={(event) => setPaymentSource(event.target.value)} value={paymentSource}>
          <option value="">No account or card</option>
          {activeAccounts.length > 0 && <optgroup label="Accounts">
            {activeAccounts.map((account) => (
              <option key={account.id} value={`account:${account.id}`}>
                {account.name} · {account.type || 'Account'}
              </option>
            ))}
          </optgroup>}
          {activeCards.length > 0 && <optgroup label="Credit cards">
            {activeCards.map((card) => (
              <option key={card.id} value={`card:${card.id}`}>
                {card.nickname} · {card.bankName} · Credit card
              </option>
            ))}
          </optgroup>}
        </select>
        {errors.accountId && <span className="field-error">{errors.accountId}</span>}
      </label>

      <label className="field today-expense-field--tags">
        <span className="field__label">Tags <span className="field__optional">Optional</span></span>
        <input
          className="input"
          onChange={(event) => setTags(event.target.value)}
          placeholder="Add tags separated by commas"
          value={tags}
        />
      </label>

      <p className="today-private-hint today-expense-privacy-note">
        Private tracking note · Only saved in your expense record. No one is notified.
      </p>
      {onCancel && (
        <button className="button button--secondary today-expense-cancel" onClick={onCancel} type="button">
          Cancel
        </button>
      )}
      <button aria-live="polite" className="button button--primary today-expense-submit" disabled={saving} type="submit">
        {saving ? 'Saving expense…' : 'Add expense'}
      </button>
      <Modal
        actions={(
          <button className="button button--primary" onClick={() => setShowSplitDialog(false)} type="button">
            Done
          </button>
        )}
        onClose={() => setShowSplitDialog(false)}
        open={showSplitDialog}
        title="Split expense"
      >
        <div
          className="today-split-dialog"
          onKeyDown={(event) => {
            if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.type !== 'checkbox') {
              event.preventDefault();
            }
          }}
        >
          <div className="today-split-dialog__summary">
            <span>{note.trim() || 'Expense'}</span>
            <strong>{amountForPreview ? `₹${(amountForPreview / 100).toFixed(2)}` : 'Enter an amount first'}</strong>
          </div>
          <label className="today-split-payer">
            <span>Paid by</span>
            <select
              aria-label="Paid by"
              className="input"
              onChange={(event) => setPaidByPersonId(event.target.value)}
              value={paidByPersonId}
            >
              {payerPeople.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.id === currentPersonId ? 'You' : person.name}
                </option>
              ))}
            </select>
          </label>
          <div className="today-split-toolbar">
            <div aria-label="Split type" className="today-split-modes" role="group">
              {splitOptions.map((option) => (
                <button
                  aria-pressed={splitType === option.value}
                  className={`today-split-mode${splitType === option.value ? ' is-active' : ''}`}
                  key={option.value}
                  onClick={() => changeSplitType(option.value)}
                  type="button"
                >
                  {option.label}
                </button>
              ))}
            </div>
            <button
              aria-pressed={splitType === 'equal'}
              className={`today-split-even${splitType === 'equal' ? ' is-active' : ''}`}
              onClick={() => changeSplitType('equal')}
              type="button"
            >
              Split evenly
            </button>
          </div>
          <div className="today-split-shortcuts">
            <div className="today-split-list-heading">
              <span>Quick select</span>
              <span>{participants.length} selected</span>
            </div>
            <div aria-label="Quick select people" className="today-split-chips">
              {shortcutPeople.map((person) => {
                const name = person.id === currentPersonId ? 'You' : person.name;
                const selected = isPersonSelected(person.id);
                return (
                  <button
                    aria-pressed={selected}
                    className={`today-split-chip${selected ? ' is-selected' : ''}`}
                    key={person.id}
                    onClick={() => togglePerson(person.id)}
                    type="button"
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="today-split-list-heading">
            <span>In this split</span>
            <span>{splitType === 'percentage' ? 'Share · Percent' : 'Share · Amount'}</span>
          </div>
          <div aria-label="People in this split" className="today-split-people">
            {selectedSplitPeople.map(renderSplitPerson)}
            {!selectedSplitPeople.length && (
              <p className="today-split-empty">No one selected yet. Choose a shortcut or search for someone.</p>
            )}
          </div>
          <div className="today-split-search">
            <input
              aria-label="Search people to add"
              className="input"
              onChange={(event) => setPersonSearch(event.target.value)}
              placeholder="Search people or add a new name"
              value={personSearch}
            />
            {personSearch.trim() && !exactSearchMatch && onAddPerson && (
              <button
                className="button button--secondary"
                disabled={!personSearch.trim()}
                onClick={addPerson}
                type="button"
              >
                <Plus size={16} /> Add “{personSearch.trim()}”
              </button>
            )}
          </div>
          {personSearch.trim() && (
            <div aria-label="Search results" className="today-split-people">
            {dialogPeople.map(renderSplitPerson)}
            {!dialogPeople.length && (
              <p className="today-split-empty">No matching people found. Add this name to include them.</p>
            )}
            </div>
          )}
          {splitDialogError && (
            <p className="inline-error inline-error--local" role="alert">{splitDialogError}</p>
          )}
          {splitError && (
            <p className="field-error today-split-error" role="alert">{splitError}</p>
          )}
          {splitResult && (
            <p className="today-split-total">
              Allocated {`₹${(splitResult.participantShares.reduce((sum, item) => sum + item.amountPaise, 0) / 100).toFixed(2)}`}
              {splitType === 'percentage' && ` · ${participants.reduce((sum, participant) => sum + (Number(splitValues[participant] || 0)), 0)}% assigned`}
            </p>
          )}
        </div>
      </Modal>
    </form>
  );
}
