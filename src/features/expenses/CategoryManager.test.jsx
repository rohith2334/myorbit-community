import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_EXPENSE_CATEGORIES } from './categories';
import { CategoryManager } from './CategoryManager';

afterEach(cleanup);

describe('CategoryManager', () => {
  it('edits a category name and icon through the manager card', async () => {
    const onSaveCategory = vi.fn().mockResolvedValue(undefined);
    render(
      <CategoryManager
        categories={DEFAULT_EXPENSE_CATEGORIES}
        onClose={vi.fn()}
        onSaveCategory={onSaveCategory}
        open
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Edit Food & Dining' }));
    fireEvent.change(screen.getByLabelText('Category name'), { target: { value: 'Meals' } });
    fireEvent.change(screen.getByLabelText('Category emoji'), { target: { value: '🍜' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(onSaveCategory).toHaveBeenCalledWith(expect.objectContaining({
        name: 'Meals',
        emoji: '🍜',
        color: '#FDBA9A',
        subcategories: expect.arrayContaining(['Groceries']),
      }), 'food-dining');
    });
  });

  it('warns that existing transactions will be tagged as Other before deletion', async () => {
    const onDeleteCategory = vi.fn().mockResolvedValue(undefined);
    render(
      <CategoryManager
        categories={DEFAULT_EXPENSE_CATEGORIES}
        onClose={vi.fn()}
        onDeleteCategory={onDeleteCategory}
        onSaveCategory={vi.fn()}
        open
        transactionCounts={{ 'food-dining': 2 }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Delete Food & Dining' }));
    expect(screen.getByText(/these transactions will be tagged as Other/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete category' }));

    await waitFor(() => {
      expect(onDeleteCategory).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'food-dining', name: 'Food & Dining' }),
      );
    });
  });
});
