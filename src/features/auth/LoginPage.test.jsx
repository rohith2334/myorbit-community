import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../../hooks/useAuth';
import { LoginPage } from './LoginPage';

describe('LoginPage', () => {
  it('submits the email and password to the auth service', async () => {
    const signIn = vi.fn().mockResolvedValue(undefined);
    render(
      <AuthContext.Provider
        value={{
          user: null,
          loading: false,
          signIn,
          setupError: null,
          error: '',
          clearError: () => {},
        }}
      >
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'owner@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'correct horse battery staple' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in with email/i }));

    expect(await screen.findByRole('button', { name: /sign in with email/i })).toBeEnabled();
    expect(signIn).toHaveBeenCalledWith(
      'owner@example.com',
      'correct horse battery staple',
    );
  });

  it('redirects an authenticated owner to Today', async () => {
    const auth = {
      user: { uid: 'owner', email: 'owner@example.com', emailVerified: false },
      loading: false,
      signIn: async () => {},
      setupError: null,
      error: '',
      clearError: () => {},
    };

    render(
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route element={<LoginPage />} path="/login" />
            <Route element={<h1>Today route</h1>} path="/today" />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    expect(await screen.findByRole('heading', { name: 'Today route' })).toBeInTheDocument();
  });
});
