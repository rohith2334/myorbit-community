import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HabitTracker } from './HabitTracker';

const originalScrollIntoView = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  if (originalScrollIntoView) {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', originalScrollIntoView);
  } else {
    delete HTMLElement.prototype.scrollIntoView;
  }
});

describe('monthly habit tracker', () => {
  it('lets the user check a specific scheduled date', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 30, 12));
    const onSetStatus = vi.fn();
    const habit = {
      id: 'walk',
      name: 'Walk',
      color: '#A8D5F2',
      status: 'active',
      startDate: '2026-10-01',
      scheduleType: 'daily',
      weekdays: [],
      monthlyGoal: 20,
    };

    render(
      <HabitTracker
        activeHabits={[habit]}
        completions={[]}
        month={new Date(2026, 9, 1)}
        onMonthChange={vi.fn()}
        onSetStatus={onSetStatus}
        savingCompletion={{}}
      />,
    );

    fireEvent.click(screen.getByRole('checkbox', { name: 'Walk on October 29, 2026' }));
    expect(onSetStatus).toHaveBeenCalledWith(habit, new Date(2026, 9, 29), 'completed');
  });

  it('shows one completion checkbox for today without a second missed checkbox', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 30, 12));
    const habit = {
      id: 'walk',
      name: 'Walk',
      color: '#A8D5F2',
      status: 'active',
      startDate: '2026-10-01',
      scheduleType: 'daily',
      weekdays: [],
      monthlyGoal: 20,
    };
    render(
      <HabitTracker
        activeHabits={[habit]}
        completions={[]}
        month={new Date(2026, 9, 1)}
        onMonthChange={vi.fn()}
        onSetStatus={vi.fn()}
        savingCompletion={{}}
      />,
    );

    expect(screen.getByRole('checkbox', { name: 'Walk on October 30, 2026' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Mark Walk on October 30, 2026 missed' })).not.toBeInTheDocument();
  });

  it('keeps the page from scrolling when centering today in the tracker', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 30, 12));
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView,
    });

    render(
      <HabitTracker
        activeHabits={[{
          id: 'walk',
          name: 'Walk',
          color: '#A8D5F2',
          status: 'active',
          startDate: '2026-10-01',
          scheduleType: 'daily',
          monthlyGoal: 20,
        }]}
        completions={[]}
        month={new Date(2026, 9, 1)}
        onMonthChange={vi.fn()}
        onSetStatus={vi.fn()}
        savingCompletion={{}}
      />,
    );

    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
