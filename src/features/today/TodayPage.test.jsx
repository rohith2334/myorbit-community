import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
  ensureCurrentUserPerson: vi.fn().mockResolvedValue(undefined),
  saveCategory: vi.fn(),
  saveExpense: vi.fn(),
  savePerson: vi.fn(),
}));

vi.mock('../habits/habitsService', () => ({
  setCompletion: vi.fn(),
}));

vi.mock('./TodayExpenseForm', () => ({
  TodayExpenseForm: () => <form aria-label="Expense form" />,
}));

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
