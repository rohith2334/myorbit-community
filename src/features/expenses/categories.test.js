import { describe, expect, it } from 'vitest';
import { DEFAULT_EXPENSE_CATEGORIES, mergeExpenseCategories } from './categories';

describe('mergeExpenseCategories', () => {
  it('applies saved edits to defaults and includes custom categories once', () => {
    const categories = mergeExpenseCategories([
      { id: 'food-dining', name: 'Meals', emoji: '🍜', color: '#123456' },
      { id: 'custom-1', name: 'Books', emoji: '📚' },
    ]);

    expect(categories).toHaveLength(DEFAULT_EXPENSE_CATEGORIES.length + 1);
    expect(categories.find((category) => category.id === 'food-dining')).toMatchObject({
      name: 'Meals',
      emoji: '🍜',
      color: '#123456',
      isCustom: false,
    });
    expect(categories.find((category) => category.id === 'custom-1')).toMatchObject({
      name: 'Books',
      emoji: '📚',
      isCustom: true,
    });
  });

  it('omits archived default and custom categories', () => {
    const categories = mergeExpenseCategories([
      { id: 'food-dining', isArchived: true },
      { id: 'custom-1', name: 'Books', isArchived: true },
    ]);

    expect(categories.some((category) => category.id === 'food-dining')).toBe(false);
    expect(categories.some((category) => category.id === 'custom-1')).toBe(false);
  });
});
