import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCalendarToday, toDateKey } from '../shared/dateUtils';
import { DashboardPage } from './DashboardPage';

const mocks = vi.hoisted(() => ({
  setCompletion: vi.fn(),
}));

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { uid: 'owner-1', displayName: 'Alex Lee' } }),
}));

vi.mock('../../hooks/useFirestoreCollection', () => ({
  useFirestoreCollection: (collection) => {
    const records = {
      habits: [{
        id: 'meditation',
        name: 'Meditation',
        category: 'Health',
        color: '#A8E6CF',
        status: 'active',
        scheduleType: 'daily',
        startDate: '2026-01-01',
        order: 0,
      }],
      completions: [],
      expenses: [{
        id: 'lunch',
        title: 'Lunch',
        date: toDateKey(getCalendarToday()),
        amountPaise: 12500,
        categoryId: 'food-dining',
        paidByPersonId: 'owner-1',
      }],
      income: [{
        id: 'salary',
        title: 'Salary',
        date: toDateKey(getCalendarToday()),
        amountPaise: 250000,
        source: 'Salary',
      }],
      budgets: [],
      people: [],
      categories: [],
    }[collection] || [];

    return {
      records,
      loading: false,
      error: null,
      setRecords: vi.fn(),
    };
  },
}));

vi.mock('../habits/habitsService', () => ({
  setCompletion: mocks.setCompletion,
}));

describe('DashboardPage', () => {
  beforeEach(() => {
    mocks.setCompletion.mockReset().mockResolvedValue(undefined);
  });

  it('shows the reference dashboard sections and tracks today’s habit check-in', async () => {
    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: /Alex/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Today’s habits' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Recent transactions' })).toBeInTheDocument();
    const recentTable = document.querySelector('.dashboard-transaction-table');
    expect(within(recentTable).getByText('Lunch')).toBeInTheDocument();
    expect(within(recentTable).getByText('Salary', { selector: 'strong' })).toBeInTheDocument();
    expect(within(recentTable).getByText('Income')).toBeInTheDocument();
    expect(screen.getByText('Set a monthly budget')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Meditation completed today' }));

    await waitFor(() => {
      expect(mocks.setCompletion).toHaveBeenCalledWith(
        'owner-1',
        'meditation',
        toDateKey(getCalendarToday()),
        'completed',
      );
    });
  });
});
