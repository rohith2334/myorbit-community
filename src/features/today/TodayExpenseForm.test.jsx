import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_EXPENSE_CATEGORIES } from '../expenses/categories';
import { TodayExpenseForm } from './TodayExpenseForm';

afterEach(cleanup);

function renderExpenseForm(props = {}) {
  const onSave = props.onSave || vi.fn().mockResolvedValue(undefined);
  render(
    <TodayExpenseForm
      accounts={[{ id: 'upi-account', name: 'Daily UPI', type: 'UPI account', status: 'active' }]}
      categories={DEFAULT_EXPENSE_CATEGORIES}
      creditCards={[{ id: 'card-1', nickname: 'Travel', bankName: 'Bank', status: 'active' }]}
      currentPersonId="me"
      initialDate="2026-11-08"
      people={[
        { id: 'me', name: 'Me', status: 'active' },
        { id: 'alex', name: 'Alex', status: 'active' },
        { id: 'sam', name: 'Sam', status: 'active' },
      ]}
      onAddCategory={vi.fn().mockResolvedValue('new-category')}
      onSave={onSave}
      {...props}
    />,
  );
  return onSave;
}

function openSplitDialog() {
  fireEvent.click(screen.getByRole('button', { name: /Edit split/ }));
  return screen.getByRole('dialog', { name: 'Split expense' });
}

function searchForPerson(name) {
  fireEvent.change(screen.getByLabelText('Search people to add'), { target: { value: name } });
}

describe('today expense form', () => {
  it('saves a minimal expense linked to the selected account with category and tags', async () => {
    const onSave = renderExpenseForm();
    fireEvent.change(screen.getByLabelText('Amount (INR)'), { target: { value: '125.50' } });
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'Lunch' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'food-dining' } });
    fireEvent.click(screen.getByRole('radio', { name: /Daily UPI.*Debit/i }));
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Team lunch' } });
    fireEvent.change(screen.getByLabelText(/Tags/), { target: { value: 'lunch, work' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0]).toMatchObject({
      amountPaise: 12550,
      categoryId: 'food-dining',
      title: 'Lunch',
      date: '2026-11-08',
      notes: 'Team lunch',
      accountId: 'upi-account',
      creditCardId: '',
      paymentMethod: 'UPI',
      tags: ['lunch', 'work'],
      participants: [{ personId: 'me' }],
      participantShares: [{ personId: 'me', amountPaise: 12550 }],
    });
  });

  it('uses a single saved credit card choice instead of a separate payment mode', async () => {
    const onSave = renderExpenseForm();
    fireEvent.change(screen.getByLabelText('Amount (INR)'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'Cab fare' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'food-dining' } });
    fireEvent.click(screen.getByRole('radio', { name: /Daily UPI.*Debit/i }));
    fireEvent.click(screen.getByRole('radio', { name: /Travel.*Credit/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0]).toMatchObject({
      paymentMethod: 'Credit Card',
      title: 'Cab fare',
      accountId: '',
      creditCardId: 'card-1',
    });
    expect(screen.queryByRole('radio', { checked: true })).not.toBeInTheDocument();
  });

  it('shows named debit and credit chips and selects only one eligible source at a time', () => {
    renderExpenseForm({
      accounts: [
        { id: 'same', name: 'Everyday', type: 'Debit card' },
        { id: 'salary', name: 'Salary', type: 'Salary account' },
        { id: 'cash', name: 'Pocket money', type: 'Cash wallet' },
        { id: 'old', name: 'Closed', status: 'archived' },
        { id: 'legacy', name: 'Old credit', type: 'Credit card' },
      ],
      creditCards: [
        { id: 'same', nickname: 'Everyday' },
        { id: 'second', nickname: 'Rewards' },
        { id: 'foreign', nickname: 'Travel', currency: 'USD' },
      ],
    });
    expect(screen.queryByRole('combobox', { name: 'Pay with' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(7);
    expect(screen.queryByRole('radio', { name: /Closed/ })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Old credit.*Credit/i })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /Travel.*Credit.*USD/i })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /Salary.*Debit/i })).toBeEnabled();
    expect(screen.getByRole('radio', { name: /Pocket money.*Debit/i })).toBeEnabled();
    expect(screen.getByRole('radio', { name: /Rewards.*Credit/i })).toBeEnabled();
    const debit = screen.getByRole('radio', { name: /Everyday.*Debit/i });
    const credit = screen.getByRole('radio', { name: /Everyday.*Credit/i });
    expect(screen.queryByRole('radio', { checked: true })).not.toBeInTheDocument();
    for (const choice of [credit, debit, debit]) {
      fireEvent.click(choice);
      expect(screen.getAllByRole('radio', { checked: true })).toEqual([choice]);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Clear payment selection' }));
    expect(screen.queryByRole('radio', { checked: true })).not.toBeInTheDocument();
  });

  it('disables the save button and prevents duplicate expense writes while saving', async () => {
    let finishSave;
    const onSave = vi.fn(() => new Promise((resolve) => {
      finishSave = resolve;
    }));
    renderExpenseForm({ onSave });
    fireEvent.change(screen.getByLabelText('Amount (INR)'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'Cab fare' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'food-dining' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    const saveButton = screen.getByRole('button', { name: 'Saving expense…' });
    expect(saveButton).toBeDisabled();
    expect(onSave).toHaveBeenCalledOnce();
    finishSave();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add expense' })).toBeEnabled());
  });

  it('allows adding a custom category inline', async () => {
    const onAddCategory = vi.fn().mockResolvedValue('custom-id');
    renderExpenseForm({ onAddCategory });
    fireEvent.click(screen.getByRole('button', { name: 'Add category' }));
    fireEvent.change(screen.getByLabelText('New category name'), { target: { value: 'Books' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onAddCategory).toHaveBeenCalledWith('Books'));
    expect(screen.getByLabelText('Category')).toHaveValue('custom-id');
  });

  it('opens category management from the bottom of the category dropdown', () => {
    const onManageCategories = vi.fn();
    renderExpenseForm({ onManageCategories });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: '__manage_categories__' } });

    expect(onManageCategories).toHaveBeenCalledOnce();
    expect(screen.getByLabelText('Category')).toHaveValue('');
  });

  it('saves an emoji when adding a custom category inline', async () => {
    const onAddCategory = vi.fn().mockResolvedValue('custom-id');
    renderExpenseForm({ onAddCategory });
    fireEvent.click(screen.getByRole('button', { name: 'Add category' }));
    fireEvent.change(screen.getByLabelText('New category name'), { target: { value: 'Books' } });
    fireEvent.change(screen.getByLabelText('New category emoji'), { target: { value: '📚' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onAddCategory).toHaveBeenCalledWith('Books', '📚'));
    expect(screen.getByLabelText('Category')).toHaveValue('custom-id');
  });

  it('lets common people be toggled as private equal-split shares', async () => {
    const onSave = renderExpenseForm({
      commonPeople: [{ id: 'alex', name: 'Alex' }],
    });
    fireEvent.change(screen.getByLabelText('Amount (INR)'), { target: { value: '12.01' } });
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'Coffee' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'food-dining' } });
    openSplitDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Alex' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0]).toMatchObject({
      membersPresent: 2,
      participants: [{ personId: 'me' }, { personId: 'alex' }],
      participantShares: [
        { personId: 'me', amountPaise: 601 },
        { personId: 'alex', amountPaise: 600 },
      ],
      unidentifiedAttendees: 0,
    });
  });

  it('shows only the top people shortcuts until a search is entered', () => {
    renderExpenseForm({
      commonPeople: [{ id: 'alex', name: 'Alex' }],
    });
    openSplitDialog();

    expect(screen.getByRole('button', { name: 'Alex' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'You' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('checkbox', { name: 'Include Sam in split' })).not.toBeInTheDocument();

    searchForPerson('Sam');
    expect(screen.getByRole('checkbox', { name: 'Include Sam in split' })).toBeInTheDocument();
  });

  it('lets top common-person chips toggle selection on and off', async () => {
    const onSave = renderExpenseForm({
      people: [{ id: 'me', name: 'Me', status: 'active' }],
      commonPeople: [{ id: 'alex', name: 'Alex' }],
    });
    openSplitDialog();
    const alexChoice = screen.getByRole('button', { name: 'Alex' });

    fireEvent.click(alexChoice);
    expect(alexChoice).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('checkbox', { name: 'Include Alex in split' })).toBeChecked();

    fireEvent.click(alexChoice);
    expect(alexChoice).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('checkbox', { name: 'Include Alex in split' })).not.toBeInTheDocument();

    fireEvent.click(alexChoice);
    searchForPerson('Alex');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.change(screen.getByLabelText('Amount (INR)'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'Lunch' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'food-dining' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0].participants).toEqual([
      { personId: 'me' },
      { personId: 'alex' },
    ]);
  });

  it('lets the payer be excluded and assigns the full amount to the other selected person', async () => {
    const onSave = renderExpenseForm({
      commonPeople: [{ id: 'alex', name: 'Alex' }],
    });
    fireEvent.change(screen.getByLabelText('Amount (INR)'), { target: { value: '12.01' } });
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'Lunch' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'food-dining' } });
    openSplitDialog();
    fireEvent.click(screen.getByRole('button', { name: 'You' }));
    fireEvent.click(screen.getByRole('button', { name: 'Alex' }));
    fireEvent.change(screen.getByLabelText('Paid by'), { target: { value: 'alex' } });
    fireEvent.click(screen.getByRole('button', { name: 'Amount' }));
    searchForPerson('Alex');
    fireEvent.change(screen.getByLabelText('Alex amount'), { target: { value: '12.01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0]).toMatchObject({
      paidByPersonId: 'alex',
      splitType: 'custom',
      participants: [{ personId: 'alex' }],
      participantShares: [{ personId: 'alex', amountPaise: 1201 }],
    });
  });

  it('allocates amount proportionally from share counts', async () => {
    const onSave = renderExpenseForm({
      commonPeople: [{ id: 'alex', name: 'Alex' }],
    });
    fireEvent.change(screen.getByLabelText('Amount (INR)'), { target: { value: '12.01' } });
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'Lunch' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'food-dining' } });
    openSplitDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Alex' }));
    fireEvent.click(screen.getByRole('button', { name: 'Shares' }));
    searchForPerson('Alex');
    fireEvent.click(screen.getByRole('button', { name: 'Add one share to Alex' }));
    expect(screen.getByLabelText('Alex shares')).toHaveTextContent('2');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0]).toMatchObject({
      splitType: 'custom',
      participants: [{ personId: 'me' }, { personId: 'alex' }],
      participantShares: [
        { personId: 'me', amountPaise: 400 },
        { personId: 'alex', amountPaise: 801 },
      ],
    });
  });

  it('saves percentage-based shares from the split dropdown', async () => {
    const onSave = renderExpenseForm({
      commonPeople: [{ id: 'alex', name: 'Alex' }],
    });
    fireEvent.change(screen.getByLabelText('Amount (INR)'), { target: { value: '12.01' } });
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'Lunch' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'food-dining' } });
    openSplitDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Alex' }));
    fireEvent.click(screen.getByRole('button', { name: 'Percent' }));
    searchForPerson('Me');
    fireEvent.change(screen.getByLabelText('You percentage'), { target: { value: '60' } });
    searchForPerson('Alex');
    fireEvent.change(screen.getByLabelText('Alex percentage'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0]).toMatchObject({
      splitType: 'percentage',
      participantShares: [
        { personId: 'me', amountPaise: 721, percentage: 60 },
        { personId: 'alex', amountPaise: 480, percentage: 40 },
      ],
    });
  });

  it('saves custom share amounts from the split dropdown', async () => {
    const onSave = renderExpenseForm({
      commonPeople: [{ id: 'alex', name: 'Alex' }],
    });
    fireEvent.change(screen.getByLabelText('Amount (INR)'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'Dinner' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'food-dining' } });
    openSplitDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Alex' }));
    fireEvent.click(screen.getByRole('button', { name: 'Amount' }));
    searchForPerson('Me');
    fireEvent.change(screen.getByLabelText('You amount'), { target: { value: '3.25' } });
    searchForPerson('Alex');
    fireEvent.change(screen.getByLabelText('Alex amount'), { target: { value: '6.75' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0]).toMatchObject({
      splitType: 'custom',
      participantShares: [
        { personId: 'me', amountPaise: 325 },
        { personId: 'alex', amountPaise: 675 },
      ],
    });
  });

  it('searches and adds a new person for private tracking', async () => {
    const onAddPerson = vi.fn().mockResolvedValue('new-person');
    const onSave = renderExpenseForm({ onAddPerson });
    openSplitDialog();
    fireEvent.change(screen.getByLabelText('Search people to add'), { target: { value: 'Taylor' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add “Taylor”' }));

    await waitFor(() => expect(onAddPerson).toHaveBeenCalledWith('Taylor'));
    searchForPerson('Taylor');
    expect(screen.getByRole('checkbox', { name: 'Include Taylor in split' })).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.change(screen.getByLabelText('Amount (INR)'), { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'Snack' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'food-dining' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0].participants).toContainEqual({ personId: 'new-person' });
  });

  it('prevents duplicate people and selections when the add action is repeated', async () => {
    let resolveAddPerson;
    const onAddPerson = vi.fn(() => new Promise((resolve) => {
      resolveAddPerson = resolve;
    }));
    const onSave = renderExpenseForm({ onAddPerson });
    openSplitDialog();
    searchForPerson('Taylor');
    const addButton = screen.getByRole('button', { name: 'Add “Taylor”' });
    fireEvent.click(addButton);
    fireEvent.click(addButton);

    expect(onAddPerson).toHaveBeenCalledOnce();
    expect(addButton).toBeDisabled();
    resolveAddPerson('new-person');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Add “Taylor”' })).not.toBeInTheDocument());

    searchForPerson('Taylor');
    const taylorChoices = screen.getAllByRole('checkbox', { name: 'Include Taylor in split' });
    expect(taylorChoices).toHaveLength(1);
    expect(taylorChoices[0]).toBeChecked();
    fireEvent.click(taylorChoices[0]);
    expect(screen.getByRole('checkbox', { name: 'Include Taylor in split' })).not.toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include Taylor in split' }));

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.change(screen.getByLabelText('Amount (INR)'), { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'Snack' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'food-dining' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0].participants).toEqual([
      { personId: 'me' },
      { personId: 'new-person' },
    ]);
  });

  it('deduplicates people with the same name in split dialog search results', async () => {
    const onSave = renderExpenseForm({
      people: [
        { id: 'me', name: 'Me', status: 'active' },
        { id: 'sonu-1', name: 'Sonu', status: 'active' },
        { id: 'sonu-2', name: ' sonu ', status: 'active' },
      ],
      commonPeople: [
        { id: 'sonu-2', name: 'sonu' },
        { id: 'sonu-1', name: 'Sonu' },
      ],
    });

    openSplitDialog();
    const search = screen.getByLabelText('Search people to add');
    fireEvent.change(search, { target: { value: 'sonu' } });
    expect(screen.getAllByRole('checkbox', { name: 'Include Sonu in split' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include Sonu in split' }));
    expect(screen.getByRole('checkbox', { name: 'Include Sonu in split' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    fireEvent.change(screen.getByLabelText('Amount (INR)'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'Snack' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'food-dining' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0].participants).toEqual([
      { personId: 'me' },
      { personId: 'sonu-1' },
    ]);
  });
});
