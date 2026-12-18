import { z } from 'zod';

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid date.');

export const habitSchema = z.object({
  name: z.string().trim().min(1, 'Enter a habit name.').max(80),
  description: z.string().trim().max(500).default(''),
  category: z.string().min(1),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  monthlyGoal: z.coerce.number().int().min(1).max(31),
  startDate: dateSchema,
  scheduleType: z.enum(['daily', 'weekdays']),
  weekdays: z.array(z.enum(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'])),
  status: z.enum(['active', 'archived']),
}).refine(
  (habit) => habit.scheduleType !== 'weekdays' || habit.weekdays.length > 0,
  { message: 'Select at least one weekday.', path: ['weekdays'] },
);

export const expenseSchema = z.object({
  title: z.string().trim().min(1, 'Enter a title.').max(120),
  amountPaise: z.coerce.number().int().positive('Amount must be greater than zero.'),
  categoryId: z.string().min(1, 'Choose a category.'),
  subcategoryId: z.string().default(''),
  date: dateSchema,
  paymentMethod: z.string().min(1, 'Choose a payment method.'),
  accountId: z.string().default(''),
  creditCardId: z.string().default(''),
  paidByPersonId: z.string().min(1, 'Choose who paid.'),
  membersPresent: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  splitType: z.enum(['equal', 'custom', 'percentage']).default('equal'),
  perPersonAmountPaise: z.coerce.number().int().nonnegative(),
  participants: z.array(z.object({ personId: z.string().min(1) })).optional(),
  participantShares: z.array(z.object({
    personId: z.string().min(1),
    amountPaise: z.coerce.number().int().nonnegative(),
    percentage: z.coerce.number().min(0).max(100).optional(),
  })).optional(),
  unidentifiedAttendees: z.coerce.number().int().min(0).default(0),
  unidentifiedSharePaise: z.coerce.number().int().nonnegative().default(0),
  unidentifiedSharePercentage: z.coerce.number().min(0).max(100).default(0),
  merchant: z.string().trim().max(120).default(''),
  notes: z.string().trim().max(1000).default(''),
  tags: z.array(z.string().trim().min(1).max(30)).max(20).default([]),
}).refine((expense) => (expense.participants?.length || 0) <= expense.membersPresent, {
  message: 'Selected participants cannot exceed the members present.',
  path: ['participants'],
}).refine((expense) => {
  if (expense.participantShares === undefined && expense.participants === undefined) return true;
  const knownShares = expense.participantShares.reduce((sum, share) => sum + share.amountPaise, 0);
  return expense.unidentifiedAttendees > 0
    ? knownShares + expense.unidentifiedSharePaise === expense.amountPaise
    : knownShares === expense.amountPaise;
}, {
  message: 'Known and unidentified shares must equal the total expense amount.',
  path: ['participantShares'],
}).refine((expense) => !(expense.accountId && expense.creditCardId), {
  message: 'Choose either an account or a credit card, not both.',
  path: ['creditCardId'],
});

export const incomeSchema = z.object({
  title: z.string().trim().min(1, 'Enter a title.').max(120),
  amountPaise: z.coerce.number().int().positive('Amount must be greater than zero.'),
  date: dateSchema,
  source: z.string().min(1, 'Choose an income source.'),
  accountId: z.string().default(''),
  notes: z.string().trim().max(1000).default(''),
});

export const budgetSchema = z.object({
  name: z.string().trim().min(1, 'Enter a budget name.').max(80),
  categoryId: z.string().default(''),
  amountPaise: z.coerce.number().int().positive('Budget must be greater than zero.'),
  month: z.string().regex(/^\d{4}-\d{2}$/),
});

export const personSchema = z.object({
  name: z.string().trim().min(1, 'Enter a person name.').max(80),
  nickname: z.string().trim().max(50).default(''),
  phone: z.string().trim().max(30).default(''),
  email: z.string().trim().email('Enter a valid email address.').or(z.literal('')).default(''),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#A8D5F2'),
  status: z.enum(['active', 'archived']).default('active'),
});

export const settlementSchema = z.object({
  fromPersonId: z.string().min(1, 'Choose who is paying.'),
  toPersonId: z.string().min(1, 'Choose who is receiving payment.'),
  amountPaise: z.coerce.number().int().positive('Settlement amount must be positive.'),
  settledPaise: z.coerce.number().int().min(0).default(0),
  date: dateSchema,
  method: z.string().trim().min(1, 'Choose a settlement method.'),
  notes: z.string().trim().max(500).default(''),
}).refine((settlement) => settlement.fromPersonId !== settlement.toPersonId, {
  message: 'Payer and receiver must be different people.',
  path: ['toPersonId'],
}).refine((settlement) => settlement.settledPaise <= settlement.amountPaise, {
  message: 'Settled amount cannot exceed the settlement amount.',
  path: ['settledPaise'],
});

export function parseForm(schema, values) {
  const parsed = schema.safeParse(values);
  if (parsed.success) return { data: parsed.data, errors: {} };
  return {
    data: null,
    errors: Object.fromEntries(
      parsed.error.issues.map((issue) => [issue.path[0], issue.message]),
    ),
  };
}
