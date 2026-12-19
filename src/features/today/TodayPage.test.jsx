import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getCalendarDateKey } from '../shared/dateUtils';
import { TodayPage } from './TodayPage';

const mocks = vi.hoisted(() => ({
  collectionStates: {},
  collectionCalls: [],
}));

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { uid: 'owner-1' } }),
}));

vi.mock('../../hooks/useFirestoreCollection', () => ({
  useFirestoreCollection: (...args) => {
    mocks.collectionCalls.push(args);
    return mocks.collectionStates[args[0]];
  },
}));

vi.mock('../expenses/expensesService', () => ({
  deleteCategory: vi.fn(),
  ensureCurrentUserPerson: vi.fn().mockResolvedValue(undefined),
  saveCategory: vi.fn(),
  saveExpense: vi.fn(),
  savePerson: vi.fn(),
}));

vi.mock('../habits/habitsService', () => ({
  setCompletion: vi.fn(),
}));

afterEach(cleanup);

describe('TodayPage', () => {
  beforeEach(() => {
    mocks.collectionCalls = [];
    mocks.collectionStates = {
      habits: {
        records: [{
          id: 'walk',
          name: 'Walk',
          category: 'Fitness',
          status: 'active',
          scheduleType: 'daily',
          startDate: '2026-01-01',
        }],
        loading: false,
        error: '',
        setRecords: vi.fn(),
      },
      completions: {
        records: [{
          id: `${getCalendarDateKey()}_walk`,
          habitId: 'walk',
          date: getCalendarDateKey(),
          status: 'completed',
        }],
        loading: false,
        error: '',
        setRecords: vi.fn(),
      },
      people: { records: [], loading: true, error: '', setRecords: vi.fn() },
      categories: { records: [], loading: true, error: '', setRecords: vi.fn() },
      accounts: { records: [], loading: true, error: '', setRecords: vi.fn() },
      walletSettings: { records: [], loading: false, error: '' },
      creditCards: { records: [], loading: true, error: '', setRecords: vi.fn() },
      expenses: { records: [], loading: true, error: '', setRecords: vi.fn() },
    };
  });

  it('shows today’s completion while unrelated expense data is still loading', () => {
    render(
      <MemoryRouter>
        <TodayPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('1 of 1 scheduled habits completed')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: "Today's habit completion" }))
      .toHaveAttribute('aria-valuenow', '100');
    expect(screen.getByRole('checkbox', { name: 'Walk completed today' })).toBeChecked();
    expect(screen.getByText('Loading expense form…')).toBeInTheDocument();
  });

  it('keeps the real category and split controls when revealing and hiding the wallet', () => {
    const data = mocks.collectionStates;
    for (const item of Object.values(data)) item.loading = false;
    data.accounts.records = [{ id: 'salary', name: 'Salary', balanceReliable: true, currentBalancePaise: 8000000, reservedPaise: 3000000 }];
    data.people.records = [{ id: 'alex', name: 'Alex' }];
    data.expenses.records = [{ participantShares: [{ personId: 'alex' }] }];
    data.creditCards.records = [{ id: 'cc', nickname: 'Card', limitPaise: 10000000, outstandingPaise: 2500000 }];
    render(<MemoryRouter><TodayPage /></MemoryRouter>);
    const category = screen.getByLabelText('Category');
    fireEvent.click(screen.getByRole('button', { name: /Edit split/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Alex' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.change(category, { target: { value: 'food-dining' } });
    expect(screen.queryByText(/₹50,000/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reveal balances' }));
    for (const value of ['₹50,000', '₹75,000', '₹55,000', '₹80,000 total · ₹30,000 reserved']) {
      expect(screen.getByText(value)).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'Accounts & goals' })).toHaveAttribute('href', '/finance-tools');
    fireEvent(window, new Event('pagehide'));
    expect(screen.queryByText(/₹50,000/)).not.toBeInTheDocument();
    expect(category).toHaveValue('food-dining');
    fireEvent.click(screen.getByRole('button', { name: /Edit split/ }));
    expect(screen.getByRole('dialog', { name: 'Split expense' })).toBeVisible();
    expect(screen.getByRole('checkbox', { name: 'Include Alex in split' })).toBeChecked();
  });

  it('requires a PIN before showing the wallet if configured', () => {
    const data = mocks.collectionStates;
    for (const item of Object.values(data)) item.loading = false;
    data.walletSettings.records = [{ id: 'privacy', hash: 'verifier' }];
    data.accounts.records = [{ id: 'salary', name: 'Salary', balanceReliable: true, currentBalancePaise: 8000000 }];
    render(<MemoryRouter><TodayPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Reveal balances' }));
    expect(screen.getByRole('dialog', { name: 'Enter wallet PIN' })).toBeVisible();
    expect(screen.queryByText(/₹80,000/)).not.toBeInTheDocument();
  });

  it('loads only today’s habit completions for the daily view', () => {
    render(
      <MemoryRouter>
        <TodayPage />
      </MemoryRouter>,
    );

    expect(mocks.collectionCalls).toContainEqual([
      'completions',
      null,
      {
        dateField: 'date',
        startDate: getCalendarDateKey(),
        endDate: getCalendarDateKey(),
      },
    ]);
  });
});
