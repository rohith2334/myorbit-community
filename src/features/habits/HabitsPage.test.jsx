import { createElement } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { format } from 'date-fns';
import { getCalendarToday, toDateKey } from '../shared/dateUtils';
import { HabitsPage } from './HabitsPage';

const mocks = vi.hoisted(() => ({
  setCompletion: vi.fn(),
}));

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { uid: 'owner-1' } }),
}));

vi.mock('../../hooks/useFirestoreCollection', () => ({
  useFirestoreCollection: (collection) => ({
    records: collection === 'habits'
      ? [{
          id: 'walk',
          name: 'Walk',
          category: 'Health',
          color: '#A8D5F2',
          status: 'active',
          scheduleType: 'daily',
          startDate: '2026-01-01',
          monthlyGoal: 20,
          order: 0,
        }]
      : [],
    loading: false,
    error: null,
    setRecords: vi.fn(),
  }),
}));

vi.mock('recharts', () => {
  const Wrapper = ({ children }) => createElement('div', null, children);
  return {
    Area: Wrapper,
    AreaChart: Wrapper,
    CartesianGrid: Wrapper,
    ResponsiveContainer: Wrapper,
    Tooltip: Wrapper,
    XAxis: Wrapper,
    YAxis: Wrapper,
  };
});

vi.mock('./habitsService', () => ({
  deleteHabit: vi.fn(),
  reorderHabit: vi.fn(),
  saveHabit: vi.fn(),
  setCompletion: mocks.setCompletion,
  setHabitStatus: vi.fn(),
}));

describe('HabitsPage', () => {
  beforeEach(() => {
    mocks.setCompletion.mockReset().mockResolvedValue(undefined);
  });

  it('combines the monthly tracker with the overview before top habits', async () => {
    render(
      <MemoryRouter>
        <HabitsPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('tab', { name: 'Habit Tracker' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Monthly Tracker' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /daily habits/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Top habits' })).toBeInTheDocument();

    const tracker = document.querySelector('.tracker-card');
    const topHabitsHeading = screen.getByRole('heading', { name: 'Top habits' });
    expect(tracker.compareDocumentPosition(topHabitsHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(screen.getByRole('checkbox', {
      name: `Walk on ${format(getCalendarToday(), 'MMMM d, yyyy')}`,
    }));

    await waitFor(() => {
      expect(mocks.setCompletion).toHaveBeenCalledWith(
        'owner-1',
        'walk',
        toDateKey(getCalendarToday()),
        'completed',
      );
    });
  });
});
