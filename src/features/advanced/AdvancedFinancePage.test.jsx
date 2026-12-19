import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdvancedFinancePage } from './AdvancedFinancePage';
import { createRecord, updateRecord } from '../../services/firestoreService';
import { applyWalletPin } from './walletPin';
import { recordGoalContribution, updateWalletRecord } from './advancedService';

const data = vi.hoisted(() => ({}));
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ user: { uid: 'owner' } }) }));
vi.mock('../../hooks/useFirestoreCollection', () => ({
  useFirestoreCollection: (name) => ({ records: data[name] || [], loading: false, fromCache: name === 'walletSettings' && data.cached, error: '' }),
}));
vi.mock('../../services/firestoreService', () => ({ createRecord: vi.fn(), updateRecord: vi.fn() }));
vi.mock('./walletPin', () => ({ applyWalletPin: vi.fn() }));
vi.mock('./advancedService', () => ({ recordGoalContribution: vi.fn(), updateWalletRecord: vi.fn() }));

const click = (name) => fireEvent.click(screen.getByRole('button', { name }));
const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  vi.clearAllMocks();
  data.cached = false;
  data.recurringTemplates = [];
  data.recurringOccurrences = [];
  data.walletSettings = [];
  data.accounts = [
    { id: 'bank', name: 'Salary', balanceReliable: true, currentBalancePaise: 8000000, reservedPaise: 3000000 },
    { id: 'usd', name: 'Travel', currency: 'USD', balanceReliable: true, currentBalancePaise: 2500 },
  ];
  data.creditCards = [{ id: 'cc', nickname: 'Coral', limitPaise: 10000000, outstandingPaise: 2500000 }];
  data.savingsGoals = [{ id: 'car', name: 'Car', targetPaise: 50000000, savedPaise: 3000000, allocations: { bank: 3000000 } }];
});
afterEach(cleanup);

describe('Accounts & goals', () => {
  it('shows debit, credit and goal cards together and previews a reservation', async () => {
    render(<AdvancedFinancePage />);
    expect(screen.getByText('₹50,000')).toBeVisible();
    expect(screen.getByText('₹75,000')).toBeVisible();
    click('Add money to Car');
    const form = within(screen.getByRole('dialog'));
    expect(form.getAllByRole('option')).toHaveLength(1);
    click('₹1,000');
    expect(form.getByText('₹49,000')).toBeVisible();
    expect(form.getByText('₹31,000 of ₹5,00,000')).toBeVisible();
    click('Set aside ₹1,000');
    await waitFor(() => expect(recordGoalContribution).toHaveBeenCalledWith('owner', 'car', 'bank', 100000, expect.any(String), 'contribution'));
  });

  it('keeps previous unlinked savings separate and offers an explicit release', async () => {
    data.savingsGoals[0].savedPaise += 10000;
    render(<AdvancedFinancePage />);
    click('Release money from Car');
    fill('Release back to', '');
    fill('Amount (INR)', '100');
    click('Release ₹100');
    await waitFor(() => expect(recordGoalContribution).toHaveBeenCalledWith('owner', 'car', '', 10000, expect.any(String), 'withdrawal'));
  });

  it('sets the opening and confirmed balance from debit setup', async () => {
    render(<AdvancedFinancePage />);
    click('Add account');
    fill('Account name', 'Daily');
    fill('Current bank balance', '551.25');
    fill('Balance target (optional)', '800');
    click('Save account');
    await waitFor(() => expect(createRecord).toHaveBeenCalledWith('owner', 'accounts', expect.objectContaining({
      currentBalancePaise: 55125, openingBalancePaise: 55125, balanceTargetPaise: 80000, balanceReliable: true,
    })));
  });

  it('saves a card balance and prevents it from exceeding the limit', async () => {
    render(<AdvancedFinancePage />);
    click('Add account');
    click('Credit');
    fill('Card nickname', 'Daily');
    fill('Credit limit', '200');
    fill('Outstanding balance', '300');
    click('Save account');
    expect(await screen.findByRole('alert')).toHaveTextContent(/limit/);
    expect(createRecord).not.toHaveBeenCalled();
    fill('Outstanding balance', '50');
    click('Save account');
    await waitFor(() => expect(createRecord).toHaveBeenCalledWith('owner', 'creditCards', expect.objectContaining({
      nickname: 'Daily', limitPaise: 20000, outstandingPaise: 5000,
    })));
  });

  it('starts new goals at zero and keeps the tools available', async () => {
    render(<AdvancedFinancePage />);
    click('New goal');
    fill('Saving for', 'Bike');
    fill('Target amount (INR)', '12000');
    click('Create goal');
    await waitFor(() => expect(createRecord).toHaveBeenCalledWith('owner', 'savingsGoals', expect.objectContaining({
      name: 'Bike', targetPaise: 1200000, savedPaise: 0,
    })));
    click('Recurring & subscriptions');
    expect(screen.getByRole('tab', { name: 'Subscriptions' })).toBeVisible();
  });

  it('keeps a cached, empty PIN configuration locked', () => {
    data.cached = true;
    render(<AdvancedFinancePage />);
    expect(screen.queryByText('Salary')).not.toBeInTheDocument();
  });

  it('does not reveal a wallet if the PIN prompt closed during verification', async () => {
    let finish;
    const pending = new Promise((resolve) => { finish = resolve; });
    applyWalletPin.mockReturnValueOnce(pending);
    data.walletSettings = [{ id: 'privacy', hash: 'verifier' }];
    render(<AdvancedFinancePage />);
    click('Reveal accounts & goals');
    fill('Wallet PIN', '1234');
    click('Reveal balances');
    expect(applyWalletPin).toHaveBeenCalledOnce();
    click('Close dialog');
    await act(async () => { finish(); await pending; });
    expect(screen.queryByText('Salary')).not.toBeInTheDocument();
  });

  it('preserves outstanding debt when changing a card limit and defaults unspecified legacy currency to INR', async () => {
    render(<AdvancedFinancePage />);
    click('Edit Coral');
    fill('Credit limit', '150000');
    expect(screen.getByLabelText('Outstanding balance')).toHaveValue(25000);
    click('Save account');
    await waitFor(() => expect(updateWalletRecord).toHaveBeenCalledWith('owner', 'creditCards', data.creditCards[0],
      expect.objectContaining({ currency: 'INR', outstandingPaise: 2500000, limitPaise: 15000000 })));
  });

  it('allows editing the current outstanding balance on a credit card', async () => {
    const card = data.creditCards[0];
    render(<AdvancedFinancePage />);
    click('Edit Coral');
    fill('Outstanding balance', '50000');
    click('Save account');
    await waitFor(() => expect(updateWalletRecord).toHaveBeenCalledWith('owner', 'creditCards', card,
      expect.objectContaining({ outstandingPaise: 5000000, limitPaise: card.limitPaise })));
  });

  it('updates the nickname and billing details without resubmitting the card balance', async () => {
    const card = data.creditCards[0];
    Object.assign(card, { bankName: 'Old bank', statementDate: 7, dueDate: 25, billingCycle: 'Monthly' });
    const { rerender } = render(<AdvancedFinancePage />);
    click('Edit Coral');
    expect(screen.getByLabelText('Card nickname')).toHaveValue('Coral');
    fill('Card nickname', 'Everyday rewards');
    fill('Bank name', 'New bank');
    fill('Statement day', '9');
    fill('Due day', '27');
    fill('Billing cycle', 'Monthly on the 9th');
    click('Save account');
    await waitFor(() => expect(updateWalletRecord).toHaveBeenCalledWith('owner', 'creditCards', card, {
      nickname: 'Everyday rewards', bankName: 'New bank', statementDate: 9, dueDate: 27, billingCycle: 'Monthly on the 9th',
    }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    data.creditCards = [{ ...card, ...updateWalletRecord.mock.calls[0][3] }];
    rerender(<AdvancedFinancePage />);
    expect(screen.getByText('Everyday rewards')).toBeVisible();
    click('Recurring & subscriptions');
    click('Add template');
    expect(screen.getByRole('radio', { name: /Everyday rewards.*Credit/i })).toBeEnabled();
  });

  it('lets older cards with no limit or billing dates be renamed without requiring a balance', async () => {
    const card = { id: 'card', nickname: 'Air', name: 'Old', limitPaise: 0, outstandingPaise: 0, dueDate: 0 };
    data.creditCards = [card];
    render(<AdvancedFinancePage />);
    click('Edit Air');
    expect(screen.getByLabelText('Card nickname')).toHaveValue('Air');
    expect(screen.getByLabelText('Due day')).toHaveValue(null);
    expect(screen.getByLabelText('Bank name').closest('details')?.open ?? true).toBe(true);
    fill('Card nickname', 'Miles');
    click('Save account');
    await waitFor(() => expect(updateWalletRecord).toHaveBeenCalledWith('owner', 'creditCards', card, { nickname: 'Miles' }));
  });

  it('edits legacy credit details without turning the record into a debit account', async () => {
    data.accounts[0].type = 'Credit card';
    render(<AdvancedFinancePage />);
    expect(screen.getByText('Legacy credit entry')).toBeVisible();
    click('Edit Salary');
    fill('Card nickname', 'Legacy rewards');
    fill('Bank name', 'Bank');
    expect(screen.queryByLabelText('Current bank balance')).not.toBeInTheDocument();
    click('Save account');
    await waitFor(() => expect(updateWalletRecord).toHaveBeenCalledWith('owner', 'accounts', data.accounts[0],
      { name: 'Legacy rewards', institution: 'Bank' }));
  });

  it('only enables matching debit accounts for paying a credit card bill', () => {
    render(<AdvancedFinancePage />);
    click('Record payment');
    const form = within(screen.getByRole('dialog'));
    expect(form.getAllByRole('radio')).toHaveLength(2);
    expect(form.getByRole('radio', { name: /Travel.*Debit.*USD/i })).toBeDisabled();
    const submit = form.getByRole('button', { name: 'Record payment' });
    expect(submit).toBeDisabled();
    fireEvent.click(form.getByRole('radio', { name: /Salary.*Debit/i }));
    expect(submit).toBeEnabled();
  });

  it.each([
    ['template', 'Title', 'Amount (INR)', 'recurringTemplates'],
    ['subscription', 'Subscription name', 'Billing amount (INR)', 'subscriptions'],
  ])('saves a single payment chip for a new %s', async (kind, title, amount, collection) => {
    render(<AdvancedFinancePage />);
    click('Recurring & subscriptions');
    if (kind === 'subscription') fireEvent.click(screen.getByRole('tab', { name: 'Subscriptions' }));
    click('Add ' + kind);
    fill(title, 'Music');
    fill(amount, '250');
    const form = within(screen.getByRole('dialog'));
    fireEvent.click(form.getByRole('radio', { name: /Salary.*Debit/i }));
    fireEvent.click(form.getByRole('radio', { name: /Coral.*Credit/i }));
    expect(form.getAllByRole('radio', { checked: true })).toHaveLength(1);
    click('Save');
    await waitFor(() => expect(createRecord).toHaveBeenCalledWith('owner', collection, expect.objectContaining({
      paymentMethod: 'Credit Card', accountId: '', creditCardId: 'cc',
    })));
  });

  it('requires clearing or replacing a missing account before saving a schedule', async () => {
    data.accounts = [];
    data.creditCards = [];
    data.recurringTemplates = [{
      id: 'rent', title: 'Rent', amountPaise: 20000, nextDueDate: '2099-01-01', status: 'active',
      frequency: 'monthly', accountId: 'closed', paymentMethod: 'Bank Transfer',
    }];
    render(<AdvancedFinancePage />);
    click('Recurring & subscriptions');
    click('Edit');
    const form = within(screen.getByRole('dialog'));
    expect(form.getByText(/payment source is unavailable/)).toBeVisible();
    click('Save');
    expect(updateRecord).not.toHaveBeenCalled();
    click('Clear payment selection');
    fireEvent.click(form.getByRole('radio', { name: 'Cash' }));
    click('Save');
    await waitFor(() => expect(updateRecord).toHaveBeenCalledWith('owner', 'recurringTemplates', 'rent',
      expect.objectContaining({ paymentMethod: 'Cash', accountId: '', creditCardId: '' })));
  });

  it('offers payment for a generated scheduled item', () => {
    data.recurringTemplates = [{ id: 'rent', title: 'Rent', nextDueDate: '2099-01-01', status: 'active', frequency: 'monthly' }];
    data.recurringOccurrences = [{ id: 'item', templateId: 'rent', status: 'scheduled', date: '2026-01-01' }];
    render(<AdvancedFinancePage />);
    click('Recurring & subscriptions');
    expect(screen.getByRole('button', { name: 'Mark paid' })).toBeVisible();
  });

  it('locks the full page before mounting any cards', () => {
    data.walletSettings = [{ id: 'privacy', hash: 'verifier' }];
    render(<AdvancedFinancePage />);
    expect(screen.queryByText('Salary')).not.toBeInTheDocument();
    click('Reveal accounts & goals');
    expect(screen.getByRole('dialog', { name: 'Enter wallet PIN' })).toBeVisible();
  });
});
