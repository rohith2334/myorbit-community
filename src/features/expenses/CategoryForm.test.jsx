import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CategoryForm } from './CategoryForm';

describe('CategoryForm', () => {
  it('saves an optional emoji with the category', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<CategoryForm onCancel={vi.fn()} onSave={onSave} />);

    fireEvent.change(screen.getByLabelText('Category name'), { target: { value: 'Dining out' } });
    fireEvent.change(screen.getByLabelText('Category emoji'), { target: { value: '🍜' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add category' }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
        name: 'Dining out',
        emoji: '🍜',
      }));
    });
  });
});
