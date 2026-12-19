import { beforeEach, describe, expect, it, vi } from 'vitest';

const firestoreMocks = vi.hoisted(() => ({
  getDocs: vi.fn(),
  writeBatch: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
  collection: (...args) => ({ kind: 'collection', args }),
  doc: (...args) => ({ kind: 'document', args }),
  getDoc: vi.fn(),
  getDocs: firestoreMocks.getDocs,
  query: (...args) => ({ kind: 'query', args }),
  runTransaction: vi.fn(),
  serverTimestamp: () => 'server-timestamp',
  setDoc: vi.fn(),
  where: (...args) => ({ kind: 'where', args }),
  writeBatch: firestoreMocks.writeBatch,
}));

vi.mock('../../lib/firebase', () => ({ db: { name: 'test-db' } }));
vi.mock('../../services/firestoreService', () => ({
  createRecord: vi.fn(),
  setRecord: vi.fn(),
  updateRecord: vi.fn(),
}));
vi.mock('../advanced/wallet', () => ({
  accountChange: vi.fn(),
  cardChange: vi.fn(),
}));
vi.mock('../advanced/financeUtils', () => ({
  addRecurrenceInterval: vi.fn(),
}));

import { deleteCategory } from './expensesService';

describe('deleteCategory', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('retags matching expenses to Other before deleting a custom category', async () => {
    const expenseReference = { id: 'expense-1' };
    const batch = {
      update: vi.fn(),
      delete: vi.fn(),
      set: vi.fn(),
      commit: vi.fn().mockResolvedValue(undefined),
    };
    firestoreMocks.getDocs.mockResolvedValue({ docs: [{ ref: expenseReference }] });
    firestoreMocks.writeBatch.mockReturnValue(batch);

    const movedCount = await deleteCategory('user-1', 'custom-category');

    expect(movedCount).toBe(1);
    expect(batch.update).toHaveBeenCalledWith(expenseReference, expect.objectContaining({
      categoryId: 'other',
      subcategoryId: '',
    }));
    expect(batch.delete).toHaveBeenCalledWith(expect.objectContaining({
      args: [{ name: 'test-db' }, 'users', 'user-1', 'categories', 'custom-category'],
    }));
    expect(batch.commit).toHaveBeenCalledOnce();
  });

  it('archives a built-in category when it has no matching expenses', async () => {
    const batch = {
      update: vi.fn(),
      delete: vi.fn(),
      set: vi.fn(),
      commit: vi.fn().mockResolvedValue(undefined),
    };
    firestoreMocks.getDocs.mockResolvedValue({ docs: [] });
    firestoreMocks.writeBatch.mockReturnValue(batch);

    const movedCount = await deleteCategory('user-1', 'food-dining');

    expect(movedCount).toBe(0);
    expect(batch.set).toHaveBeenCalledWith(
      expect.objectContaining({
        args: [{ name: 'test-db' }, 'users', 'user-1', 'categories', 'food-dining'],
      }),
      expect.objectContaining({ isArchived: true }),
      { merge: true },
    );
    expect(batch.commit).toHaveBeenCalledOnce();
  });

  it('prevents deleting the fallback category', async () => {
    await expect(deleteCategory('user-1', 'other')).rejects.toThrow('The Other category cannot be deleted.');
    expect(firestoreMocks.getDocs).not.toHaveBeenCalled();
  });
});
