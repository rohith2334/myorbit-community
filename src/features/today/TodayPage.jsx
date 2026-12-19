import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCheck, WalletCards } from 'lucide-react';
import { Card, ErrorState, PageHeader, ProgressBar } from '../../components/ui';
import { CategoryManager } from '../expenses/CategoryManager';
import { useAuth } from '../../hooks/useAuth';
import { useFirestoreCollection } from '../../hooks/useFirestoreCollection';
import { mergeExpenseCategories } from '../expenses/categories';
import { TodayWallet } from './TodayWallet';
import { TodayExpenseForm } from './TodayExpenseForm';
import { deleteCategory, ensureCurrentUserPerson, saveExpense, saveCategory, savePerson } from '../expenses/expensesService';
import { setCompletion } from '../habits/habitsService';
import { isHabitScheduled } from '../habits/habitUtils';
import { getCalendarDateKey, getCalendarToday } from '../shared/dateUtils';

export function TodayPage() {
  const { user } = useAuth();
  const todayKey = getCalendarDateKey();
  const today = getCalendarToday();
  const habitsState = useFirestoreCollection('habits', null);
  const completionsState = useFirestoreCollection('completions', null, {
    dateField: 'date',
    startDate: todayKey,
    endDate: todayKey,
  });
  const peopleState = useFirestoreCollection('people', null);
  const categoriesState = useFirestoreCollection('categories', null);
  const accountsState = useFirestoreCollection('accounts', null);
  const creditCardsState = useFirestoreCollection('creditCards', null);
  const expensesState = useFirestoreCollection('expenses', null);
  const [currentPersonId, setCurrentPersonId] = useState('current-user');
  const [savingCompletion, setSavingCompletion] = useState({});
  const [actionError, setActionError] = useState('');
  const [expenseSaved, setExpenseSaved] = useState('');
  const [manageCategoriesOpen, setManageCategoriesOpen] = useState(false);
  const ensuredUserId = useRef('');

  const habits = useMemo(
    () => habitsState.records
      .filter((habit) => habit.status === 'active')
      .sort((left, right) => (left.order || 0) - (right.order || 0)),
    [habitsState.records],
  );
  const todayCompletions = completionsState.records.filter((item) => item.date === todayKey);
  const scheduledHabits = habits.filter((habit) => isHabitScheduled(habit, today));
  const completedCount = scheduledHabits.filter((habit) =>
    todayCompletions.some((item) => item.habitId === habit.id && item.status !== 'missed'),
  ).length;
  const progress = scheduledHabits.length ? Math.round((completedCount / scheduledHabits.length) * 100) : 0;
  const commonPeople = useMemo(() => {
    const counts = new Map();
    for (const expense of expensesState.records) {
      for (const share of expense.participantShares || []) {
        if (share.personId && share.personId !== 'current-user') {
          counts.set(share.personId, (counts.get(share.personId) || 0) + 1);
        }
      }
    }
    const seenNames = new Set();
    return [...peopleState.records]
      .filter((person) => person.status !== 'archived' && person.id !== 'current-user' && !person.isCurrentUser)
      .sort((left, right) =>
        (counts.get(right.id) || 0) - (counts.get(left.id) || 0) || left.name.localeCompare(right.name),
      )
      .filter((person) => {
        const name = person.name.trim().toLocaleLowerCase();
        if (seenNames.has(name)) return false;
        seenNames.add(name);
        return true;
      })
      .slice(0, 5);
  }, [expensesState.records, peopleState.records]);
  const categories = useMemo(() => mergeExpenseCategories(categoriesState.records), [categoriesState.records]);
  const categoryTransactionCounts = useMemo(() => expensesState.records.reduce((counts, expense) => {
    if (expense.categoryId) counts[expense.categoryId] = (counts[expense.categoryId] || 0) + 1;
    return counts;
  }, {}), [expensesState.records]);
  const habitsLoading = habitsState.loading || completionsState.loading;
  const expenseFormLoading = [
    peopleState,
    categoriesState,
    accountsState,
    creditCardsState,
    expensesState,
  ].some((state) => state.loading);
  const loadError = [
    habitsState.error,
    completionsState.error,
    peopleState.error,
    categoriesState.error,
    accountsState.error,
    creditCardsState.error,
    expensesState.error,
  ].find(Boolean);

  useEffect(() => {
    if (!user?.uid || ensuredUserId.current === user.uid) return;
    ensuredUserId.current = user.uid;
    ensureCurrentUserPerson(user.uid, user)
      .then(() => setCurrentPersonId('current-user'))
      .catch((error) => setActionError(`Could not prepare your payer profile: ${error.message}`));
  }, [user]);

  async function toggleHabit(habit, checked) {
    const completionId = `${todayKey}_${habit.id}`;
    if (savingCompletion[completionId]) return;
    const previous = completionsState.records.find((item) => item.id === completionId);
    const status = checked ? 'completed' : null;
    setSavingCompletion((current) => ({ ...current, [completionId]: true }));
    setActionError('');
    completionsState.setRecords((current) => [
      ...current.filter((item) => item.id !== completionId),
      ...(status ? [{
        id: completionId,
        habitId: habit.id,
        date: todayKey,
        status,
        updatedAt: new Date(),
      }] : []),
    ]);
    try {
      await setCompletion(user.uid, habit.id, todayKey, status);
    } catch (error) {
      completionsState.setRecords((current) => [
        ...current.filter((item) => item.id !== completionId),
        ...(previous ? [previous] : []),
      ]);
      setActionError(`Could not update ${habit.name}: ${error.message}`);
    } finally {
      setSavingCompletion((current) => ({ ...current, [completionId]: false }));
    }
  }

  async function persistExpenseCategory(values, categoryId) {
    if (categories.some((category) =>
      category.id !== categoryId && category.name.trim().toLowerCase() === values.name.trim().toLowerCase(),
    )) {
      throw new Error('A category with this name already exists.');
    }
    const id = await saveCategory(user.uid, values, categoryId);
    categoriesState.setRecords((current) => {
      const saved = { ...values, id };
      return current.some((category) => category.id === id)
        ? current.map((category) => category.id === id ? saved : category)
        : [...current, saved];
    });
    return id;
  }

  async function removeExpenseCategory(category) {
    await deleteCategory(user.uid, category.id);
    categoriesState.setRecords((current) => {
      if (category.isCustom) return current.filter((savedCategory) => savedCategory.id !== category.id);
      if (current.some((savedCategory) => savedCategory.id === category.id)) {
        return current.map((savedCategory) => savedCategory.id === category.id
          ? { ...savedCategory, isArchived: true }
          : savedCategory);
      }
      return [...current, { id: category.id, isArchived: true }];
    });
  }

  async function addExpenseCategory(name, emoji = '') {
    const id = await persistExpenseCategory({
      name,
      emoji,
      color: '#A8D5F2',
      subcategories: [],
      isCustom: true,
    });
    return id;
  }

  async function addExpensePerson(name) {
    const cleanName = name.trim();
    const normalizedName = cleanName.toLocaleLowerCase();
    const existingPerson = peopleState.records.find((person) =>
      person.name.trim().toLocaleLowerCase() === normalizedName,
    );
    if (existingPerson) return existingPerson.id;
    const id = await savePerson(user.uid, null, {
      name: cleanName,
      nickname: '',
      phone: '',
      email: '',
      color: '#A8D5F2',
      status: 'active',
    });
    peopleState.setRecords((current) => current.some((person) => person.id === id)
      ? current
      : [...current, {
        id,
        name: cleanName,
        color: '#A8D5F2',
        status: 'active',
      }]);
    return id;
  }

  async function submitExpense(values) {
    await saveExpense(user.uid, null, values);
    setExpenseSaved(`Expense saved for today, ${todayKey}.`);
  }

  return (
    <>
      <PageHeader
        description="Check in on today's habits and record an expense without leaving this page."
        title="Today"
      />
      {actionError && <p className="inline-error" role="alert">{actionError}</p>}
      {loadError && <ErrorState message={loadError} />}
      <TodayWallet accounts={accountsState} cards={creditCardsState} />
      <div className="today-layout">
        <Card className="today-card today-expense">
          <div className="today-section-heading">
            <span className="today-section-icon"><WalletCards size={18} /></span>
            <div>
              <h2>Record an expense</h2>
              <p>Add one expense directly to today’s transactions.</p>
            </div>
          </div>
          {expenseSaved && <p className="hint-text" role="status">{expenseSaved}</p>}
          {expenseFormLoading ? (
            <div className="loading-inline">Loading expense form…</div>
          ) : (
            <TodayExpenseForm
              accounts={accountsState.records}
              categories={categories}
              creditCards={creditCardsState.records}
              currentPersonId={currentPersonId}
              commonPeople={commonPeople}
              initialDate={todayKey}
              onAddCategory={addExpenseCategory}
              onManageCategories={() => setManageCategoriesOpen(true)}
              onAddPerson={addExpensePerson}
              onSave={submitExpense}
            />
          )}
        </Card>

        <Card className="today-card today-habits">
          <div className="today-section-heading">
            <span className="today-section-icon"><CheckCheck size={18} /></span>
            <div>
              <h2>Today’s habits</h2>
              <p>{completedCount} of {scheduledHabits.length} scheduled habits completed</p>
            </div>
          </div>
          {habitsLoading ? (
            <div className="loading-inline">Loading daily completion…</div>
          ) : (
            <>
              <ProgressBar label="Today's habit completion" value={progress} />
              {habits.length ? (
                <div className="today-habit-table-wrap">
                  <table className="today-habit-table">
                    <thead><tr><th scope="col">Habit</th><th scope="col">Category</th><th scope="col">Done</th></tr></thead>
                    <tbody>
                      {habits.map((habit) => {
                        const scheduled = isHabitScheduled(habit, today);
                        const completion = todayCompletions.find((item) => item.habitId === habit.id);
                        const checked = Boolean(completion && completion.status !== 'missed');
                        const completionId = `${todayKey}_${habit.id}`;
                        return (
                          <tr key={habit.id}>
                            <th scope="row">
                              <span className="habit-color-dot" style={{ backgroundColor: habit.color }} />
                              {habit.name}
                            </th>
                            <td>{habit.category}</td>
                            <td className="today-habit-check">
                              {scheduled ? (
                                <input
                                  aria-label={`${habit.name} completed today`}
                                  checked={checked}
                                  disabled={Boolean(savingCompletion[completionId])}
                                  onChange={(event) => toggleHabit(habit, event.target.checked)}
                                  type="checkbox"
                                />
                              ) : <span className="hint-text">Not scheduled</span>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : <p className="chart-empty">Add a habit to start tracking daily progress.</p>}
            </>
          )}
        </Card>
      </div>
      <CategoryManager
        categories={categories}
        onClose={() => setManageCategoriesOpen(false)}
        onDeleteCategory={removeExpenseCategory}
        onSaveCategory={persistExpenseCategory}
        open={manageCategoriesOpen}
        transactionCounts={categoryTransactionCounts}
      />
    </>
  );
}
