import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_EXPENSE_CATEGORIES } from './categories';
import { TransactionForm } from './TransactionForm';

const people = [
  { id: 'me', name: 'Me', isCurrentUser: true, status: 'active' },
  { id: 'alex', name: 'Alex', status: 'active' },
  { id: 'sam', name: 'Sam', status: 'active' },
];

afterEach(cleanup);

function renderForm(onSave = vi.fn().mockResolvedValue(undefined)) {
  render(
    <TransactionForm
      categories={DEFAULT_EXPENSE_CATEGORIES}
      currentPersonId="me"
      initialRecord={null}
      onAddPerson={vi.fn()}
      onCancel={vi.fn()}
      onSave={onSave}
      people={people}
      type="expense"
    />,
  );
  return onSave;
}

describe('group expense form', () => {
  it('uses the streamlined record-expense fields with an additional date', () => {
    renderForm();
    expect(screen.getByLabelText('Amount (INR)')).toBeInTheDocument();
    expect(screen.getByLabelText(/Note/)).toBeInTheDocument();
    expect(screen.getByLabelText('Category')).toBeInTheDocument();
    expect(screen.getByLabelText('Description')).toBeInTheDocument();
    expect(screen.getByText('Shared with', { exact: false })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Pay with' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Tags/)).toBeInTheDocument();
    expect(screen.getByLabelText('Date')).toBeInTheDocument();
    expect(screen.queryByLabelText('Members present')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Payment method')).not.toBeInTheDocument();
  });

  it('saves the selected date and streamlined expense data', async () => {
    const onSave = renderForm();
    fireEvent.change(screen.getByLabelText('Amount (INR)'), { target: { value: '24.00' } });
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'Dinner' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'food-dining' } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-11-09' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0]).toMatchObject({
      amountPaise: 2400,
      title: 'Dinner',
      categoryId: 'food-dining',
      date: '2026-11-09',
      participants: [{ personId: 'me' }],
      participantShares: [{ personId: 'me', amountPaise: 2400 }],
    });
  });

  it('uses the supplied date for a directly-created transaction', () => {
    render(
      <TransactionForm
        categories={DEFAULT_EXPENSE_CATEGORIES}
        currentPersonId="me"
        initialDate="2026-11-08"
        initialRecord={null}
        onAddPerson={vi.fn()}
        onCancel={vi.fn()}
        onSave={vi.fn()}
        people={people}
        type="expense"
      />,
    );
    expect(screen.getByLabelText('Date')).toHaveValue('2026-11-08');
  });

  it('preselects the saved credit card and clears its link when switching to debit', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <TransactionForm
        accounts={[{ id: 'checking', name: 'Checking', type: 'Debit card' }]}
        creditCards={[{ id: 'rewards', nickname: 'Rewards' }]}
        categories={DEFAULT_EXPENSE_CATEGORIES}
        currentPersonId="me"
        initialRecord={{
          id: 'lunch', title: 'Lunch', amountPaise: 2500, categoryId: 'food-dining',
          date: '2026-01-01', paymentMethod: 'Credit Card', creditCardId: 'rewards',
          paidByPersonId: 'me', participants: [{ personId: 'me' }],
        }}
        onSave={onSave}
        people={people}
        type="expense"
      />,
    );
    const credit = screen.getByRole('radio', { name: /Rewards.*Credit/i });
    expect(credit).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: /Checking.*Debit/i }));
    expect(credit).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0]).toMatchObject({
      paymentMethod: 'Debit Card', accountId: 'checking', creditCardId: '',
    });
  });

  it('does not invent participant identities when editing a legacy group expense', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <TransactionForm
        categories={DEFAULT_EXPENSE_CATEGORIES}
        currentPersonId="me"
        initialRecord={{
          id: 'legacy',
          title: 'Old dinner',
          amountPaise: 2400,
          categoryId: 'food-dining',
          date: '2026-01-01',
          paymentMethod: 'Cash',
          paidByPersonId: 'me',
          membersPresent: 3,
        }}
        onAddPerson={vi.fn()}
        onCancel={vi.fn()}
        onSave={onSave}
        people={people}
        type="expense"
      />,
    );

    expect(screen.getByText(/3 attendee\(s\) are unidentified/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    const [values] = onSave.mock.calls[0];
    expect(values).toMatchObject({
      participants: [],
      participantShares: [],
      unidentifiedAttendees: 3,
      unidentifiedSharePaise: 2400,
    });
  });
});
