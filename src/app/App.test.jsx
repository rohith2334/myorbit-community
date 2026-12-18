import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';

describe('application entry', () => {
  it('renders the login page regardless of whether local Firebase settings are present', async () => {
    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'Make room for what matters.' }),
    ).toBeInTheDocument();
  });
});
