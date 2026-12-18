import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppShell } from './AppShell';

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    user: { uid: 'owner-1', displayName: 'Alex Lee', email: 'alex@example.com' },
    signOut: vi.fn(),
  }),
}));

vi.mock('../../app/ThemeProvider', () => ({
  useTheme: () => ({ theme: 'light', setTheme: vi.fn() }),
}));

describe('AppShell mobile navigation', () => {
  it('opens with Today first on mobile and keeps it out of More', () => {
    render(
      <MemoryRouter initialEntries={['/today']}>
        <AppShell><main>Page</main></AppShell>
      </MemoryRouter>,
    );

    const mobileNavigation = within(screen.getByRole('navigation', { name: 'Mobile navigation' }));
    expect(mobileNavigation.getAllByRole('link').map((link) => link.textContent))
      .toEqual(['Today', 'Dashboard', 'Habits', 'Expenses']);
    expect(mobileNavigation.getByRole('link', { name: 'Today' })).toHaveClass('is-active');

    fireEvent.click(mobileNavigation.getByRole('button', { name: 'More' }));

    const moreNavigation = within(screen.getByRole('navigation', { name: 'Additional mobile navigation' }));
    expect(moreNavigation.getAllByRole('link').map((link) => link.textContent))
      .toEqual(['Calendar', 'Accounts & goals', 'People', 'Reports', 'Data & settings']);
  });
});
