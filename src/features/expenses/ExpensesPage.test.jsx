import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExpensesPage } from './ExpensesPage';
import { getCalendarDateKey } from '../shared/dateUtils';

afterEach(cleanup);

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { uid: 'owner-1' } }),
}));

vi.mock('../../hooks/useFirestoreCollection', () => ({
  useFirestoreCollection: (collection) => ({
    records: collection === 'expenses'
      ? [{
          id: 'lunch',
          title: 'Lunch',
          date: getCalendarDateKey(),
          amountPaise: 12500,
          categoryId: 'food-dining',
          paidByPersonId: 'current-user',
          paymentMethod: 'UPI',
          membersPresent: 1,
        }]
      : [],
    loading: false,
    error: null,
    setRecords: vi.fn(),
  }),
}));

vi.mock('recharts', () => {
  const Wrapper = ({ children }) => <div>{children}</div>;
  return {
    Area: Wrapper,
    AreaChart: Wrapper,
    Bar: Wrapper,
    BarChart: Wrapper,
    CartesianGrid: Wrapper,
    Cell: Wrapper,
    Pie: Wrapper,
    PieChart: Wrapper,
    ResponsiveContainer: Wrapper,
    Tooltip: Wrapper,
    XAxis: Wrapper,
    YAxis: Wrapper,
  };
});

vi.mock('./expensesService', () => ({
  ensureCurrentUserPerson: vi.fn().mockResolvedValue(undefined),
  removeTransaction: vi.fn(),
  saveBudget: vi.fn(),
  saveCategory: vi.fn(),
  saveExpense: vi.fn(),
  saveIncome: vi.fn(),
  savePerson: vi.fn(),
}));

describe('ExpensesPage transaction view', () => {
  it('renders recent and top expenses in spaced, labeled tables', () => {
    render(
      <MemoryRouter>
        <ExpensesPage />
      </MemoryRouter>,
    );

    const recentCard = screen.getByRole('heading', { name: 'Recent transactions' }).closest('section');
    const topCard = screen.getByRole('heading', { name: 'Top expenses' }).closest('section');
    expect(within(recentCard).getByRole('table')).toBeInTheDocument();
    expect(within(topCard).getByRole('table')).toBeInTheDocument();
    expect(within(recentCard).getByText('Lunch')).toBeInTheDocument();
    expect(within(topCard).getByText('Lunch')).toBeInTheDocument();
  });

  it('shows compact filters above the transaction table and filters records', () => {
    render(
      <MemoryRouter initialEntries={['/expenses?tab=transactions']}>
        <ExpensesPage />
      </MemoryRouter>,
    );

    const table = screen.getByRole('table');
    expect(screen.getByRole('heading', { name: 'Transactions' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Filters' })).toBeInTheDocument();
    expect(within(table).getByText('Lunch')).toBeInTheDocument();
    expect(table.compareDocumentPosition(screen.getByRole('heading', { name: 'Filters' })) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Search transactions'), { target: { value: 'no match' } });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText('No expense records found')).toBeInTheDocument();
  });
});
