import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { format, subDays } from 'date-fns';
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
        }, {
          id: 'breakfast',
          title: 'Breakfast',
          date: format(subDays(new Date(`${getCalendarDateKey()}T12:00:00`), 1), 'yyyy-MM-dd'),
          amountPaise: 8500,
          categoryId: 'food-dining',
          paidByPersonId: 'current-user',
          paymentMethod: 'Cash',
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
  deleteCategory: vi.fn(),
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
    const categoryCard = screen.getByRole('heading', { name: 'Expense categories' }).closest('section');
    expect(within(recentCard).getByRole('table')).toBeInTheDocument();
    expect(within(topCard).getByRole('table')).toBeInTheDocument();
    expect(within(categoryCard).getByText('₹210.00')).toBeInTheDocument();
    expect(within(recentCard).getByText('Lunch')).toBeInTheDocument();
    expect(within(topCard).getByText('Lunch')).toBeInTheDocument();
  });

  it('groups expenses by date, opens a date-specific add form, and filters records', () => {
    render(
      <MemoryRouter initialEntries={['/expenses?tab=transactions']}>
        <ExpensesPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Transactions' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Filters' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View Lunch transaction details' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /duplicate/i })).not.toBeInTheDocument();
    const dateGroups = screen.getAllByRole('button', { name: /add transaction on/i });
    expect(dateGroups).toHaveLength(2);
    expect(
      dateGroups[0].compareDocumentPosition(screen.getByRole('heading', { name: 'Filters' })) &
        Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy();

    fireEvent.click(dateGroups[0]);
    expect(screen.getByRole('dialog', { name: 'Add expense' })).toBeInTheDocument();
    expect(screen.getByLabelText('Date')).toHaveValue(getCalendarDateKey());

    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    fireEvent.change(screen.getByLabelText('Search transactions'), { target: { value: 'no match' } });
    expect(screen.queryByRole('button', { name: 'View Lunch transaction details' })).not.toBeInTheDocument();
    expect(screen.getByText('No expense records found')).toBeInTheDocument();
  });

  it('opens transaction details and lets the user edit from the same view', () => {
    render(
      <MemoryRouter initialEntries={['/expenses?tab=transactions']}>
        <ExpensesPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'View Lunch transaction details' }));
    expect(screen.getByRole('dialog', { name: 'Lunch' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit transaction' }));

    expect(screen.getByRole('dialog', { name: 'Edit expense' })).toBeInTheDocument();
    expect(screen.getByLabelText('Expense title')).toHaveValue('Lunch');
  });
});
