export const DEFAULT_EXPENSE_CATEGORIES = [
  { id: 'food-dining', name: 'Food & Dining', emoji: '🍽️', color: '#FDBA9A', subcategories: ['Groceries', 'Restaurants', 'Food Delivery', 'Coffee', 'Snacks'] },
  { id: 'transportation', name: 'Transportation', emoji: '🚗', color: '#A8D5F2', subcategories: ['Fuel', 'Public Transport', 'Cab', 'Vehicle Maintenance'] },
  { id: 'shopping', name: 'Shopping', emoji: '🛍️', color: '#F4A6C1', subcategories: ['Clothing', 'Electronics', 'Accessories', 'Household'] },
  { id: 'housing', name: 'Housing', emoji: '🏠', color: '#C9A7EB', subcategories: ['Rent', 'Electricity', 'Water', 'Internet', 'Maintenance'] },
  { id: 'health-fitness', name: 'Health & Fitness', emoji: '💚', color: '#A8E6CF', subcategories: ['Gym', 'Medicines', 'Healthcare', 'Supplements'] },
  { id: 'entertainment', name: 'Entertainment', emoji: '🎬', color: '#FFE29A', subcategories: ['Movies', 'Gaming', 'OTT', 'Events'] },
  { id: 'financial', name: 'Financial', emoji: '💳', color: '#8DD5CB', subcategories: ['Insurance', 'Investments', 'Loan Payments', 'Bank Charges'] },
  { id: 'other', name: 'Other', emoji: '🏷️', color: '#B9C1D0', subcategories: ['Gifts', 'Donations', 'Miscellaneous'] },
];

export function mergeExpenseCategories(savedCategories = []) {
  const savedById = new Map(savedCategories.map((category) => [category.id, category]));
  const defaultIds = new Set(DEFAULT_EXPENSE_CATEGORIES.map((category) => category.id));
  const defaults = DEFAULT_EXPENSE_CATEGORIES.map((category) => ({
    ...category,
    ...savedById.get(category.id),
    id: category.id,
    isCustom: false,
  })).filter((category) => !category.isArchived);
  const custom = savedCategories
    .filter((category) => !defaultIds.has(category.id) && !category.isArchived)
    .map((category) => ({ ...category, isCustom: true }));
  return [...defaults, ...custom];
}

export const PAYMENT_METHODS = [
  'Cash',
  'UPI',
  'Credit Card',
  'Debit Card',
  'Bank Transfer',
  'Other',
];

export const INCOME_SOURCES = [
  'Salary',
  'Bonus',
  'Freelance',
  'Business',
  'Interest',
  'Other',
];
