import { useEffect, useMemo, useRef, useState } from 'react';
import {
  addMonths,
  eachMonthOfInterval,
  endOfMonth,
  endOfYear,
  format,
  startOfYear,
  startOfMonth,
  subDays,
  subMonths,
  subYears,
} from 'date-fns';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownUp,
  ArrowUpDown,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  WalletCards,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useFirestoreCollection } from '../../hooks/useFirestoreCollection';
import {
  Badge,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  MetricCard,
  Modal,
  PageHeader,
  ProgressBar,
  Tabs,
} from '../../components/ui';
import { mergeExpenseCategories } from './categories';
import { BudgetForm } from './BudgetForm';
import { CategoryForm } from './CategoryForm';
import { CategoryManager } from './CategoryManager';
import { TransactionForm } from './TransactionForm';
import { calculateBudgetProgress, calculateBudgetProjection, calculatePercentageChange, calculateSavings, getFinancialPeriodSummary } from './financeUtils';
import { getPayerAnalytics, isGroupExpense } from './groupUtils';
import { formatINR, paiseToRupees } from './money';
import { getCalendarToday } from '../shared/dateUtils';
import {
  ensureCurrentUserPerson,
  deleteCategory,
  removeTransaction,
  saveBudget,
  saveCategory,
  saveExpense,
  saveIncome,
  savePerson,
} from './expensesService';

const expenseTabs = [
  { value: 'overview', label: 'Overview' },
  { value: 'transactions', label: 'Transactions' },
  { value: 'budgets', label: 'Budgets' },
  { value: 'analytics', label: 'Analytics' },
];

function monthInput(date) {
  return format(date, 'yyyy-MM');
}

function parseMonth(value) {
  const [year, month] = value.split('-').map(Number);
  return new Date(year, month - 1, 1);
}

function total(records) {
  return records.reduce((sum, item) => sum + (Number(item.amountPaise) || 0), 0);
}

function ChartEmpty({ text }) {
  return <div className="chart-empty">{text}</div>;
}

export function ExpensesPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const expensesState = useFirestoreCollection('expenses', null);
  const incomeState = useFirestoreCollection('income', null);
  const budgetsState = useFirestoreCollection('budgets', null);
  const peopleState = useFirestoreCollection('people', null);
  const categoriesState = useFirestoreCollection('categories', null);
  const accountsState = useFirestoreCollection('accounts', null);
  const creditCardsState = useFirestoreCollection('creditCards', null);
  const [month, setMonth] = useState(() => startOfMonth(getCalendarToday()));
  const [tab, setTab] = useState('overview');
  const [transactionType, setTransactionType] = useState('expense');
  const [modalType, setModalType] = useState('');
  const [modalRecord, setModalRecord] = useState(null);
  const [manageCategoriesOpen, setManageCategoriesOpen] = useState(false);
  const [detailExpense, setDetailExpense] = useState(null);
  const [actionError, setActionError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [currentPersonId, setCurrentPersonId] = useState('current-user');
  const ensuredUserId = useRef('');
  const requestedAction = searchParams.get('new');
  const requestedTab = searchParams.get('tab');
  const activeTab = requestedAction === 'budget'
    ? 'budgets'
    : expenseTabs.some((item) => item.value === requestedTab) ? requestedTab : tab;
  const activeModalType = ['expense', 'income', 'budget', 'category'].includes(requestedAction)
    ? requestedAction
    : modalType;

  const categories = useMemo(() => mergeExpenseCategories(categoriesState.records), [categoriesState.records]);
  const people = peopleState.records;
  const expenses = expensesState.records;
  const categoryTransactionCounts = useMemo(() => expenses.reduce((counts, expense) => {
    if (expense.categoryId) counts[expense.categoryId] = (counts[expense.categoryId] || 0) + 1;
    return counts;
  }, {}), [expenses]);
  const commonPeople = useMemo(() => {
    const useCounts = new Map();
    expenses.forEach((expense) => {
      const personIds = new Set(
        (expense.participantShares || expense.participants || [])
          .map((participant) => participant.personId)
          .filter(Boolean),
      );
      personIds.forEach((personId) => useCounts.set(personId, (useCounts.get(personId) || 0) + 1));
    });
    return [...useCounts.entries()]
      .sort((left, right) => right[1] - left[1])
      .slice(0, 5)
      .map(([personId]) => people.find((person) => person.id === personId))
      .filter(Boolean);
  }, [expenses, people]);
  const income = incomeState.records;
  const monthKey = monthInput(month);
  const monthlyExpenses = expenses.filter((item) => item.date?.startsWith(monthKey));
  const monthlyIncome = income.filter((item) => item.date?.startsWith(monthKey));
  const totalExpenses = total(monthlyExpenses);
  const totalIncome = total(monthlyIncome);
  const savings = calculateSavings(totalIncome, totalExpenses);
  const currentUserPerson =
    people.find((person) => person.id === 'current-user') ||
    people.find((person) => person.isCurrentUser);
  const monthBudgets = budgetsState.records.filter((budget) => budget.month === monthKey);
  const overallBudgets = monthBudgets.filter((budget) => !budget.categoryId);
  const relevantBudgets = overallBudgets.length ? overallBudgets : monthBudgets;
  const totalBudget = total(relevantBudgets);
  const remainingBudget = relevantBudgets.reduce((remaining, budget) => {
    const spent = budget.categoryId
      ? monthlyExpenses
        .filter((expense) => expense.categoryId === budget.categoryId)
        .reduce((sum, expense) => sum + expense.amountPaise, 0)
      : totalExpenses;
    return remaining + budget.amountPaise - spent;
  }, 0);
  const combinedError = [
    expensesState.error,
    incomeState.error,
    budgetsState.error,
    peopleState.error,
    categoriesState.error,
    accountsState.error,
    creditCardsState.error,
  ].find(Boolean);
  const loading =
    expensesState.loading ||
    incomeState.loading ||
    budgetsState.loading ||
    peopleState.loading ||
    categoriesState.loading ||
    accountsState.loading ||
    creditCardsState.loading;

  useEffect(() => {
    if (!user?.uid || ensuredUserId.current === user.uid) return;
    ensuredUserId.current = user.uid;
    ensureCurrentUserPerson(user.uid, user)
      .then(() => setCurrentPersonId('current-user'))
      .catch((error) => setActionError(`Could not prepare your payer profile: ${error.message}`));
  }, [user]);

  function openModal(type, record = null) {
    setModalRecord(record);
    setModalType(type);
    setActionError('');
  }

  function closeModal() {
    setManageCategoriesOpen(false);
    setModalType('');
    setModalRecord(null);
    if (requestedAction === 'budget') setTab('budgets');
    if (searchParams.has('new')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('new');
      setSearchParams(nextParams, { replace: true });
    }
  }

  function changeTab(value) {
    setTab(value);
    if (searchParams.has('tab') || searchParams.get('new') === 'budget') {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('tab');
      nextParams.delete('new');
      setSearchParams(nextParams, { replace: true });
    }
  }

  async function handleSaveTransaction(values) {
    try {
      if (activeModalType === 'income') {
        await saveIncome(user.uid, modalRecord?.id, values);
      } else {
        await saveExpense(user.uid, modalRecord?.id, values);
      }
      closeModal();
      setActionError('');
    } catch (error) {
      setActionError(`Could not save transaction: ${error.message}`);
      throw error;
    }
  }

  async function handleSaveBudget(values) {
    try {
      await saveBudget(user.uid, modalRecord?.id, values);
      closeModal();
      setActionError('');
    } catch (error) {
      setActionError(`Could not save budget: ${error.message}`);
      throw error;
    }
  }

  async function handleSaveCategory(values, categoryId) {
    if (categories.some((category) => category.id !== categoryId && category.name.trim().toLowerCase() === values.name.trim().toLowerCase())) {
      throw new Error('A category with this name already exists.');
    }
    await saveCategory(user.uid, values, categoryId);
    if (activeModalType === 'category') closeModal();
    setActionError('');
  }

  async function handleDeleteCategory(category) {
    await deleteCategory(user.uid, category.id);
  }

  async function handleAddPerson(name) {
    const cleanName = name.trim();
    if (!cleanName) throw new Error('Enter a person name.');
    const existing = people.find((person) => person.name.toLowerCase() === cleanName.toLowerCase());
    if (existing) return existing.id;
    return savePerson(user.uid, null, {
      name: cleanName,
      nickname: '',
      phone: '',
      email: '',
      color: '#A8D5F2',
      status: 'active',
      isCurrentUser: false,
    });
  }

  async function handleAddCategory(name, emoji = '') {
    const cleanName = name.trim();
    if (!cleanName) throw new Error('Enter a category name.');
    const existing = categories.find((category) => category.name.trim().toLowerCase() === cleanName.toLowerCase());
    if (existing) return existing.id;
    return saveCategory(user.uid, {
      name: cleanName,
      emoji,
      color: '#A8D5F2',
      subcategories: [],
      isCustom: true,
    });
  }

  function handleDelete(collectionName, record) {
    setDeleteTarget({ collectionName, record });
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await removeTransaction(user.uid, deleteTarget.collectionName, deleteTarget.record.id);
      setActionError('');
      setDeleteTarget(null);
    } catch (error) {
      setActionError(`Could not delete record: ${error.message}`);
    } finally {
      setDeleting(false);
    }
  }

  const allLoading = loading;
  return (
    <>
      <PageHeader
        action={
          <div className="toolbar-actions">
            <button className="button button--secondary" onClick={() => openModal('income')} type="button"><Plus size={15} /> Income</button>
            <button className="button button--primary" onClick={() => openModal('expense')} type="button"><Plus size={15} /> Add expense</button>
          </div>
        }
        description="Track income, spending, and budgets in one private place."
        title="Expenses"
      />
      <Tabs items={expenseTabs} label="Expense sections" onChange={changeTab} value={activeTab} />
      <div className="feature-content">
        {actionError && <p className="inline-error inline-error--local" role="alert">{actionError}</p>}
        {combinedError && <ErrorState message={combinedError} />}
        {allLoading ? (
          <Card className="feature-empty-card"><div className="loading-inline">Loading your financial records…</div></Card>
        ) : (
          <>
            {activeTab === 'overview' && (
              <ExpenseOverview
                budgets={monthBudgets}
                categories={categories}
                expenses={monthlyExpenses}
                income={monthlyIncome}
                month={month}
                monthBudgets={monthBudgets}
                onCreateBudget={() => openModal('budget')}
                onMonthChange={setMonth}
                onViewDetails={setDetailExpense}
                onOpenTransactions={() => changeTab('transactions')}
                people={people}
                remainingBudget={remainingBudget}
                savings={savings}
                totalBudget={totalBudget}
                totalExpenses={totalExpenses}
                totalIncome={totalIncome}
              />
            )}
            {activeTab === 'transactions' && (
              <TransactionsView
                key={searchParams.get('search') || 'transactions'}
                categories={categories}
                expenses={expenses}
                income={income}
                month={month}
                onCreateCategory={() => openModal('category')}
                onCreateExpense={(date) => openModal('expense', date ? { date } : null)}
                onCreateIncome={() => openModal('income')}
                onDelete={handleDelete}
                onEdit={(type, record) => openModal(type, record)}
                onViewDetails={setDetailExpense}
                onMonthChange={setMonth}
                people={people}
                initialSearch={searchParams.get('search') || ''}
                onClearSearch={() => {
                  if (!searchParams.has('search')) return;
                  const nextParams = new URLSearchParams(searchParams);
                  nextParams.delete('search');
                  setSearchParams(nextParams, { replace: true });
                }}
                type={transactionType}
                onTypeChange={setTransactionType}
              />
            )}
            {activeTab === 'budgets' && (
              <BudgetsView
                budgets={monthBudgets}
                allBudgets={budgetsState.records}
                allExpenses={expenses}
                categories={categories}
                expenses={monthlyExpenses}
                month={month}
                onCreate={() => openModal('budget')}
                onDelete={handleDelete}
                onEdit={(budget) => openModal('budget', budget)}
                onMonthChange={setMonth}
              />
            )}
            {activeTab === 'analytics' && (
              <ExpenseAnalytics
                categories={categories}
                expenses={expenses}
                income={income}
                month={month}
                onMonthChange={setMonth}
                people={people}
              />
            )}
          </>
        )}
      </div>
      <Modal
        onClose={closeModal}
        open={Boolean(activeModalType)}
        title={
          activeModalType === 'budget' ? (modalRecord ? 'Edit budget' : 'Create budget')
            : activeModalType === 'category' ? 'Add custom category'
              : activeModalType === 'income' ? (modalRecord ? 'Edit income' : 'Add income')
                : modalRecord?.id ? 'Edit expense' : 'Add expense'
        }
      >
        {(activeModalType === 'expense' || activeModalType === 'income') && (
          <TransactionForm
            accounts={accountsState.records}
            categories={categories}
            creditCards={creditCardsState.records}
            currentPersonId={currentUserPerson?.id || currentPersonId}
            initialRecord={modalRecord || (searchParams.get('date') ? { date: searchParams.get('date') } : null)}
            commonPeople={commonPeople}
            onAddCategory={handleAddCategory}
            onManageCategories={() => setManageCategoriesOpen(true)}
            onAddPerson={handleAddPerson}
            onCancel={closeModal}
            onSave={handleSaveTransaction}
            people={people}
            type={activeModalType}
          />
        )}
        {activeModalType === 'budget' && (
          <BudgetForm
            categories={categories}
            initialRecord={modalRecord}
            onCancel={closeModal}
            onSave={handleSaveBudget}
          />
        )}
        {activeModalType === 'category' && (
          <CategoryForm
            onCancel={closeModal}
            onSave={handleSaveCategory}
          />
        )}
      </Modal>
      <CategoryManager
        categories={categories}
        onClose={() => setManageCategoriesOpen(false)}
        onDeleteCategory={handleDeleteCategory}
        onSaveCategory={handleSaveCategory}
        open={manageCategoriesOpen}
        transactionCounts={categoryTransactionCounts}
      />
      <Modal
        actions={detailExpense && (
          <>
            <button
              className="button button--secondary"
              onClick={() => {
                const expense = detailExpense;
                setDetailExpense(null);
                openModal('expense', expense);
              }}
              type="button"
            >
              <Pencil size={14} /> Edit transaction
            </button>
            <button
              className="button button--danger"
              onClick={() => {
                handleDelete('expenses', detailExpense);
                setDetailExpense(null);
              }}
              type="button"
            >
              <Trash2 size={14} /> Delete
            </button>
          </>
        )}
        onClose={() => setDetailExpense(null)}
        open={Boolean(detailExpense)}
        title={detailExpense?.title || 'Expense details'}
      >
        {detailExpense && <ExpenseDetailsContent categories={categories} expense={detailExpense} people={people} />}
      </Modal>
      <ConfirmDialog
        busy={deleting}
        description={`Delete "${deleteTarget?.record.title || deleteTarget?.record.name || 'this transaction'}"? This cannot be undone.`}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={confirmDelete}
        open={Boolean(deleteTarget)}
        title="Delete transaction"
      />
    </>
  );
}

function MonthControl({ month, onChange }) {
  return (
    <div className="month-control">
      <IconButton label="Previous month" onClick={() => onChange(addMonths(month, -1))}><ChevronLeft size={17} /></IconButton>
      <label className="month-control__input">
        <input aria-label="Select expenses month" onChange={(event) => onChange(parseMonth(event.target.value))} type="month" value={monthInput(month)} />
      </label>
      <IconButton label="Next month" onClick={() => onChange(addMonths(month, 1))}><ChevronRight size={17} /></IconButton>
    </div>
  );
}

function ExpenseOverview({
  budgets,
  categories,
  expenses,
  month,
  onCreateBudget,
  onMonthChange,
  onViewDetails,
  onOpenTransactions,
  people,
  remainingBudget,
  savings,
  totalBudget,
  totalExpenses,
  totalIncome,
}) {
  const byCategory = getExpenseCategories(expenses, categories);
  const trend = getDailySpend(expenses, month);
  const recent = [...expenses].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  const topExpenses = [...expenses].sort((a, b) => b.amountPaise - a.amountPaise).slice(0, 5);
  const budgetRows = budgets.map((budget) => {
    const spent = expenses
      .filter((expense) => !budget.categoryId || expense.categoryId === budget.categoryId)
      .reduce((sum, expense) => sum + expense.amountPaise, 0);
    return { ...budget, ...calculateBudgetProgress(budget.amountPaise, spent) };
  });

  return (
    <div className="feature-stack">
      <div className="section-toolbar">
        <div><h2>{format(month, 'MMMM yyyy')} overview</h2><p>Only your recorded transactions are included.</p></div>
        <MonthControl month={month} onChange={onMonthChange} />
      </div>
      <div className="metric-grid">
        <MetricCard icon={ArrowDownUp} label="Total expenses" note={`${expenses.length} transactions`} tone="peach" value={formatINR(totalExpenses)} />
        <MetricCard icon={WalletCards} label="Total income" note="Recorded this month" tone="mint" value={formatINR(totalIncome)} />
        <MetricCard icon={BarChart3} label="Net savings" note={`Savings rate ${totalIncome ? savings.savingsRate.toFixed(1) : '0.0'}%`} tone="lavender" value={formatINR(savings.netSavings)} />
        <MetricCard icon={WalletCards} label="Budget remaining" note={totalBudget ? (remainingBudget < 0 ? 'Over budget' : 'Across monthly budgets') : 'No budget set'} tone="sky" value={formatINR(remainingBudget)} />
      </div>
      <div className="data-grid data-grid--two">
        <Card className="data-card">
          <div className="card-heading"><div><h2>Monthly cash flow</h2><p>Daily expenses with monthly income context</p></div><button className="text-button" onClick={onOpenTransactions} type="button">Transactions</button></div>
          {trend.length ? (
            <div className="chart-wrap">
              <ResponsiveContainer height={220} width="100%">
                <AreaChart data={trend}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                  <XAxis dataKey="day" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 9 }} />
                  <ChartTooltip formatter={(value) => formatINR(value)} />
                  <Area dataKey="amount" fill="#FDBA9A" fillOpacity={0.28} name="Expenses (₹)" stroke="#E98650" type="monotone" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : <ChartEmpty text="Add expenses to see your monthly trend." />}
        </Card>
        <Card className="data-card">
          <div className="card-heading"><div><h2>Expense categories</h2><p>Breakdown of recorded spending</p></div></div>
          {byCategory.length ? (
            <div className="chart-wrap chart-wrap--donut">
              <ResponsiveContainer height={220} width="100%">
                <PieChart>
                  <Pie data={byCategory} dataKey="amountPaise" nameKey="name" cx="50%" cy="50%" innerRadius={55} outerRadius={82} paddingAngle={2}>
                    {byCategory.map((category) => <Cell fill={category.color} key={category.id} />)}
                  </Pie>
                  <ChartTooltip formatter={(value) => formatINR(value)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <ChartEmpty text="No expense category data yet." />}
          <div className="legend-list">
            {byCategory.slice(0, 5).map((category) => (
              <div className="legend-row" key={category.id}>
                <span className="habit-color-dot" style={{ backgroundColor: category.color }} />
                <span>{category.emoji ? `${category.emoji} ` : ''}{category.name}</span><strong>{formatINR(category.amountPaise)}</strong>
              </div>
            ))}
          </div>
        </Card>
      </div>
      <div className="data-grid data-grid--two">
        <Card className="data-card">
          <div className="card-heading"><div><h2>Recent transactions</h2><p>Latest expenses this month</p></div><button className="text-button" onClick={onOpenTransactions} type="button">View all</button></div>
          <TransactionTable categories={categories} expenses={recent} people={people} onViewDetails={onViewDetails} />
          {!recent.length && <ChartEmpty text="No expenses recorded this month." />}
        </Card>
        <Card className="data-card">
          <div className="card-heading"><div><h2>Top expenses</h2><p>Largest amounts in this month</p></div></div>
          <TransactionTable categories={categories} expenses={topExpenses} people={people} onViewDetails={onViewDetails} />
          {!topExpenses.length && <ChartEmpty text="No expenses to rank yet." />}
        </Card>
      </div>
      <Card className="data-card">
        <div className="card-heading">
          <div><h2>Budget progress</h2><p>Budgets reflect expense records only; transfers are not supported as expenses.</p></div>
          <button className="button button--secondary" onClick={onCreateBudget} type="button"><Plus size={14} /> Create budget</button>
        </div>
        {budgetRows.length ? (
          <BudgetProgressRows budgets={budgetRows} categories={categories} />
        ) : <ChartEmpty text="No budgets set for this month." />}
        <p className="hint-text">Upcoming recurring expenses are planned for Phase 4.</p>
      </Card>
    </div>
  );
}

function TransactionsView({
  categories,
  expenses,
  income,
  month,
  onCreateCategory,
  onCreateExpense,
  onCreateIncome,
  onDelete,
  onEdit,
  onViewDetails,
  onMonthChange,
  people,
  initialSearch,
  onClearSearch,
  type,
  onTypeChange,
}) {
  const monthKey = monthInput(month);
  const [search, setSearch] = useState(initialSearch);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [subcategoryId, setSubcategoryId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [paidByPersonId, setPaidByPersonId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [expenseKind, setExpenseKind] = useState('');
  const [sort, setSort] = useState('date-desc');
  const [page, setPage] = useState(0);
  const pageSize = 25;

  const filteredExpenses = useMemo(() => {
    const query = search.trim().toLowerCase();
    const result = expenses.filter((expense) => {
      const name = categories.find((category) => category.id === expense.categoryId)?.name || '';
      const isGroup = isGroupExpense(expense);
      return (
        (!query || `${expense.title} ${expense.merchant || ''} ${name}`.toLowerCase().includes(query)) &&
        ((fromDate || toDate) || expense.date?.startsWith(monthKey)) &&
        (!fromDate || expense.date >= fromDate) &&
        (!toDate || expense.date <= toDate) &&
        (!categoryId || expense.categoryId === categoryId) &&
        (!subcategoryId || expense.subcategoryId === subcategoryId) &&
        (!paymentMethod || expense.paymentMethod === paymentMethod) &&
        (!paidByPersonId || expense.paidByPersonId === paidByPersonId) &&
        (!accountId || expense.accountId === accountId) &&
        (!expenseKind || (expenseKind === 'group' ? isGroup : !isGroup))
      );
    });
    result.sort((a, b) => {
      if (sort === 'date-asc') return a.date.localeCompare(b.date);
      if (sort === 'amount-asc') return a.amountPaise - b.amountPaise;
      if (sort === 'amount-desc') return b.amountPaise - a.amountPaise;
      return b.date.localeCompare(a.date);
    });
    return result;
  }, [expenses, categories, search, fromDate, toDate, categoryId, subcategoryId, paymentMethod, paidByPersonId, accountId, expenseKind, sort, monthKey]);
  const filteredIncome = useMemo(() => {
    const query = search.trim().toLowerCase();
    return income
      .filter((item) =>
        (!query || `${item.title} ${item.source}`.toLowerCase().includes(query)) &&
        ((fromDate || toDate) || item.date?.startsWith(monthKey)) &&
        (!fromDate || item.date >= fromDate) &&
        (!toDate || item.date <= toDate),
      )
      .sort((a, b) => sort === 'amount-asc' ? a.amountPaise - b.amountPaise : sort === 'amount-desc' ? b.amountPaise - a.amountPaise : sort === 'date-asc' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date));
  }, [income, search, fromDate, toDate, sort, monthKey]);

  const expenseGroups = useMemo(() => {
    const groups = new Map();
    filteredExpenses.forEach((expense) => {
      if (!groups.has(expense.date)) groups.set(expense.date, []);
      groups.get(expense.date).push(expense);
    });
    return [...groups.entries()].map(([date, records]) => ({
      date,
      records,
      totalPaise: total(records),
    }));
  }, [filteredExpenses]);
  const rows = type === 'expense' ? filteredExpenses : filteredIncome;
  const pageCount = Math.max(1, Math.ceil(
    (type === 'expense' ? expenseGroups.length : rows.length) / pageSize,
  ));
  const visibleRows = rows.slice(page * pageSize, (page + 1) * pageSize);
  const visibleExpenseGroups = expenseGroups.slice(page * pageSize, (page + 1) * pageSize);
  const canClearFilters = Boolean(
    search || fromDate || toDate || categoryId || subcategoryId || paymentMethod ||
    paidByPersonId || accountId || expenseKind || sort !== 'date-desc' ||
    monthKey !== monthInput(startOfMonth(getCalendarToday())),
  );

  return (
    <div className="feature-stack">
      <div className="section-toolbar">
        <div><h2>Transactions</h2><p>Search and filter your recorded entries.</p></div>
        <div className="toolbar-actions">
          <MonthControl month={month} onChange={(nextMonth) => { onMonthChange(nextMonth); setPage(0); }} />
          <button className="button button--secondary" onClick={onCreateCategory} type="button">Add category</button>
          {type === 'expense'
            ? <button className="button button--primary" onClick={() => onCreateExpense()} type="button"><Plus size={15} /> Expense</button>
            : <button className="button button--primary" onClick={onCreateIncome} type="button"><Plus size={15} /> Income</button>}
        </div>
      </div>
      <Tabs
        items={[{ value: 'expense', label: 'Expenses' }, { value: 'income', label: 'Income' }]}
        label="Transaction type"
        onChange={(value) => { onTypeChange(value); setPage(0); }}
        value={type}
      />
      <Card className="filters-card transaction-filters">
        <div className="transaction-filters__heading">
          <div><h3>Filters</h3><span>{rows.length} {rows.length === 1 ? 'result' : 'results'}</span></div>
          <button
            className="text-button"
            disabled={!canClearFilters}
            onClick={() => {
              setSearch('');
              setFromDate('');
              setToDate('');
              setCategoryId('');
              setSubcategoryId('');
              setPaymentMethod('');
              setPaidByPersonId('');
              setAccountId('');
              setExpenseKind('');
              setSort('date-desc');
              onMonthChange(startOfMonth(getCalendarToday()));
              onClearSearch();
              setPage(0);
            }}
            type="button"
          >
            Clear filters
          </button>
        </div>
        <label className="search-field transaction-filters__search">
          <Search aria-hidden="true" size={15} />
          <input aria-label="Search transactions" onChange={(event) => { setSearch(event.target.value); setPage(0); }} placeholder="Search title, merchant, category…" value={search} />
        </label>
        <label className="field filter-field">
          <span className="field__label">From</span>
          <input className="input" onChange={(event) => { setFromDate(event.target.value); setPage(0); }} type="date" value={fromDate} />
        </label>
        <label className="field filter-field">
          <span className="field__label">To</span>
          <input className="input" onChange={(event) => { setToDate(event.target.value); setPage(0); }} type="date" value={toDate} />
        </label>
        {type === 'expense' && (
          <label className="field filter-field">
            <span className="field__label">Category</span>
            <select className="input" onChange={(event) => { setCategoryId(event.target.value); setSubcategoryId(''); setPage(0); }} value={categoryId}>
              <option value="">All categories</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.emoji ? `${category.emoji} ` : ''}{category.name}</option>)}
            </select>
          </label>
        )}
        <label className="field filter-field">
          <span className="field__label">Sort</span>
          <select className="input" onChange={(event) => setSort(event.target.value)} value={sort}>
            <option value="date-desc">Date: newest</option><option value="date-asc">Date: oldest</option><option value="amount-desc">Amount: high-low</option><option value="amount-asc">Amount: low-high</option>
          </select>
        </label>
        {type === 'expense' && (
          <details className="transaction-filters__advanced">
            <summary>More filters</summary>
            <div className="transaction-filters__advanced-fields">
              <label className="field filter-field">
                <span className="field__label">Subcategory</span>
                <select className="input" onChange={(event) => { setSubcategoryId(event.target.value); setPage(0); }} value={subcategoryId}>
                  <option value="">All</option>{(categories.find((category) => category.id === categoryId)?.subcategories || categories.flatMap((category) => category.subcategories || [])).map((item) => <option key={item}>{item}</option>)}
                </select>
              </label>
              <label className="field filter-field">
                <span className="field__label">Payment</span>
                <select className="input" onChange={(event) => { setPaymentMethod(event.target.value); setPage(0); }} value={paymentMethod}>
                  <option value="">All</option>{['Cash', 'UPI', 'Credit Card', 'Debit Card', 'Bank Transfer', 'Other'].map((method) => <option key={method}>{method}</option>)}
                </select>
              </label>
              <label className="field filter-field">
                <span className="field__label">Paid by</span>
                <select className="input" onChange={(event) => { setPaidByPersonId(event.target.value); setPage(0); }} value={paidByPersonId}>
                  <option value="">All</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                </select>
              </label>
              <label className="field filter-field">
                <span className="field__label">Account</span>
                <select className="input" onChange={(event) => { setAccountId(event.target.value); setPage(0); }} value={accountId}>
                  <option value="">All</option>{[...new Set(expenses.map((expense) => expense.accountId).filter(Boolean))].map((account) => <option key={account}>{account}</option>)}
                </select>
              </label>
              <label className="field filter-field">
                <span className="field__label">Expense type</span>
                <select className="input" onChange={(event) => { setExpenseKind(event.target.value); setPage(0); }} value={expenseKind}>
                  <option value="">All</option><option value="personal">Personal</option><option value="group">Group</option>
                </select>
              </label>
            </div>
          </details>
        )}
      </Card>
      <Card className="transaction-table-card">
        {type === 'expense' && visibleExpenseGroups.length ? (
          <>
            <div className="transaction-period-summary" aria-label="Filtered totals">
              <div><span>Income</span><strong className="amount-positive">{formatINR(total(filteredIncome))}</strong></div>
              <div><span>Expenses</span><strong className="amount-negative">{formatINR(total(filteredExpenses))}</strong></div>
              <div><span>Net</span><strong>{formatINR(total(filteredIncome) - total(filteredExpenses))}</strong></div>
            </div>
            <div className="transaction-days">
              {visibleExpenseGroups.map(({ date, records, totalPaise }) => {
                const dateValue = new Date(`${date}T12:00:00`);
                return (
                  <section className="transaction-day" key={date}>
                    <button
                      aria-label={`Add transaction on ${format(dateValue, 'EEEE, MMMM d, yyyy')}`}
                      className="transaction-day__header"
                      onClick={() => onCreateExpense(date)}
                      type="button"
                    >
                      <span className="transaction-day__date"><strong>{format(dateValue, 'dd')}</strong><small>{format(dateValue, 'EEE')}</small></span>
                      <span className="transaction-day__full-date">{format(dateValue, 'EEEE, MMMM d')}</span>
                      <strong className="amount-negative">{formatINR(totalPaise)}</strong>
                      <span className="transaction-day__add"><Plus size={16} /> Add</span>
                    </button>
                    <div className="transaction-day__entries">
                      {records.map((record) => {
                        const category = categories.find((item) => item.id === record.categoryId);
                        return (
                          <div className="transaction-day__entry" key={record.id}>
                            <span className="transaction-day__category">
                              {category?.emoji && <span aria-hidden="true">{category.emoji}</span>}
                              {category?.name || 'Other'}
                            </span>
                            <button
                              aria-label={`View ${record.title} transaction details`}
                              className="transaction-day__transaction"
                              onClick={() => onViewDetails(record)}
                              type="button"
                            >
                              <strong>{record.title}</strong>
                              <small>{record.merchant || record.paymentMethod || 'Expense'}</small>
                            </button>
                            <span className="transaction-day__amount amount-negative">{formatINR(record.amountPaise)}</span>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          </>
        ) : type === 'income' && visibleRows.length ? (
          <div className="table-scroll">
            <table className="transaction-table">
              <thead>
                <tr>
                  <th><button className="table-sort" onClick={() => setSort(sort === 'date-desc' ? 'date-asc' : 'date-desc')} type="button">Date <ArrowUpDown size={12} /></button></th>
                  <th>Title</th>
                  <th>{type === 'expense' ? 'Category' : 'Source'}</th>
                  {type === 'expense' && <><th>Paid by</th><th>Members</th><th>Payment method</th></>}
                  <th><button className="table-sort" onClick={() => setSort(sort === 'amount-desc' ? 'amount-asc' : 'amount-desc')} type="button">Amount <ArrowUpDown size={12} /></button></th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((record) => (
                  <tr key={record.id}>
                    <td>{format(new Date(`${record.date}T00:00:00`), 'MMM d, yyyy')}</td>
                    <td><strong>{record.title}</strong>{record.merchant && <small>{record.merchant}</small>}</td>
                    <td>{type === 'expense' ? (() => {
                      const category = categories.find((item) => item.id === record.categoryId);
                      return `${category?.emoji ? `${category.emoji} ` : ''}${category?.name || 'Other'}`;
                    })() : record.source}</td>
                    {type === 'expense' && (
                      <>
                        <td>{people.find((person) => person.id === record.paidByPersonId)?.name || '—'}</td>
                        <td>{record.membersPresent || 1}</td>
                        <td>{record.paymentMethod}</td>
                      </>
                    )}
                    <td className={type === 'income' ? 'amount-positive' : 'amount-negative'}>{formatINR(record.amountPaise)}</td>
                    <td>
                      <div className="row-actions">
                        <IconButton label={`Edit ${record.title}`} onClick={() => onEdit(type, record)}><Pencil size={14} /></IconButton>
                        <IconButton label={`Delete ${record.title}`} onClick={() => onDelete('income', record)}><Trash2 size={14} /></IconButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            action={type === 'expense'
              ? <button className="button button--primary" onClick={() => onCreateExpense()} type="button"><Plus size={14} /> Add expense</button>
              : <button className="button button--primary" onClick={onCreateIncome} type="button"><Plus size={14} /> Add income</button>}
            description="Try adjusting the filters or add a new record."
            icon={ArrowDownUp}
            title={`No ${type} records found`}
          />
        )}
      </Card>
      {(type === 'expense' ? expenseGroups.length : rows.length) > pageSize && (
        <div className="pagination">
          <span>
            {type === 'expense'
              ? `Dates ${page * pageSize + 1}–${Math.min((page + 1) * pageSize, expenseGroups.length)} of ${expenseGroups.length}`
              : `${page * pageSize + 1}–${Math.min((page + 1) * pageSize, rows.length)} of ${rows.length}`}
          </span>
          <button className="button button--secondary" disabled={page === 0} onClick={() => setPage((value) => value - 1)} type="button">Previous</button>
          <button className="button button--secondary" disabled={page + 1 >= pageCount} onClick={() => setPage((value) => value + 1)} type="button">Next</button>
        </div>
      )}
    </div>
  );
}

function BudgetsView({ budgets, allBudgets, allExpenses, categories, expenses, month, onCreate, onDelete, onEdit, onMonthChange }) {
  const now = getCalendarToday();
  const isCurrentMonth = format(now, 'yyyy-MM') === format(month, 'yyyy-MM');
  const totalDays = endOfMonth(month).getDate();
  const elapsedDays = isCurrentMonth ? now.getDate() : totalDays;
  const data = budgets.map((budget) => {
    const spent = expenses
      .filter((expense) => !budget.categoryId || expense.categoryId === budget.categoryId)
      .reduce((sum, expense) => sum + expense.amountPaise, 0);
    const projection = calculateBudgetProjection(spent, elapsedDays, totalDays);
    const previousMonth = format(subMonths(month, 1), 'yyyy-MM');
    const previousSpent = allExpenses
      .filter((expense) => expense.date?.startsWith(previousMonth) && (!budget.categoryId || expense.categoryId === budget.categoryId))
      .reduce((sum, expense) => sum + expense.amountPaise, 0);
    const previousBudgetPaise = total(allBudgets.filter((item) =>
      item.month === previousMonth && item.categoryId === budget.categoryId,
    ));
    return {
      ...budget,
      ...calculateBudgetProgress(budget.amountPaise, spent),
      ...projection,
      previousSpentPaise: previousSpent,
      previousBudgetPaise,
    };
  });
  const budgetTrend = Array.from({ length: 6 }, (_, index) => {
    const trendMonth = subMonths(month, 5 - index);
    const key = format(trendMonth, 'yyyy-MM');
    const periodExpenses = allExpenses.filter((expense) => expense.date?.startsWith(key));
    const targets = allBudgets.filter((budget) => budget.month === key);
    const overallTargets = targets.filter((budget) => !budget.categoryId);
    return {
      name: format(trendMonth, 'MMM'),
      actual: paiseToRupees(total(periodExpenses)),
      target: paiseToRupees(total(overallTargets.length ? overallTargets : targets)),
    };
  });
  return (
    <div className="feature-stack">
      <div className="section-toolbar">
        <div><h2>Monthly budgets</h2><p>Set overall or category-specific spending targets.</p></div>
        <div className="toolbar-actions"><MonthControl month={month} onChange={onMonthChange} /><button className="button button--primary" onClick={onCreate} type="button"><Plus size={15} /> Add budget</button></div>
      </div>
      <Card className="data-card">
        <div className="card-heading"><div><h2>Budget utilization trend</h2><p>Actuals and recorded budget targets over six months</p></div></div>
        {budgetTrend.some((item) => item.actual || item.target) ? <div className="chart-wrap"><ResponsiveContainer height={220} width="100%"><AreaChart data={budgetTrend}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" /><XAxis dataKey="name" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 9 }} /><ChartTooltip formatter={(value) => formatINR(Number(value) * 100)} /><Area dataKey="actual" fill="#FDBA9A" fillOpacity={0.25} name="Actual expenses" stroke="#E98650" type="monotone" /><Area dataKey="target" fill="#A8D5F2" fillOpacity={0.2} name="Budget target" stroke="#5B9DD1" type="monotone" /></AreaChart></ResponsiveContainer></div> : <ChartEmpty text="Add budgets and expenses to see utilization over time." />}
      </Card>
      {data.length ? (
        <div className="budget-grid">
          {data.map((budget) => {
            const categoryName = categories.find((category) => category.id === budget.categoryId)?.name;
            return (
              <Card className="budget-card" key={budget.id}>
                <div className="budget-card__top">
                  <div><span className="budget-card__eyebrow">{categoryName || 'Overall budget'}</span><h3>{budget.name}</h3></div>
                  <div className="row-actions">
                    <IconButton label={`Edit ${budget.name}`} onClick={() => onEdit(budget)}><Pencil size={14} /></IconButton>
                    <IconButton label={`Delete ${budget.name}`} onClick={() => onDelete('budgets', budget)}><Trash2 size={14} /></IconButton>
                  </div>
                </div>
                <div className="budget-card__numbers"><strong>{formatINR(budget.spentPaise)}</strong><span>of {formatINR(budget.amountPaise)}</span></div>
                <ProgressBar label={`${budget.name}: ${budget.utilization}% used`} value={budget.utilization} />
                <div className="budget-card__bottom">
                  <span className={budget.overspent ? 'amount-negative' : ''}>{budget.overspent ? 'Over by' : 'Remaining'} {formatINR(Math.abs(budget.remainingPaise))}</span>
                  <Badge tone={budget.overspent ? 'warning' : 'neutral'}>{budget.utilization}%</Badge>
                </div>
                <p className="budget-projection">Projected month-end: <strong>{formatINR(budget.projectedPaise)}</strong> <span>Estimate from {elapsedDays}/{totalDays} elapsed days</span></p>
                {budget.overspent && <p className="budget-alert budget-alert--over">Overspending by {formatINR(Math.abs(budget.remainingPaise))}.</p>}
                {!budget.overspent && budget.utilization >= 80 && <p className="budget-alert">Near limit: {budget.utilization}% used.</p>}
                {budget.previousBudgetPaise > 0 && <p className="hint-text">Previous month: spent {formatINR(budget.previousSpentPaise)} of {formatINR(budget.previousBudgetPaise)}.</p>}
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="feature-empty-card">
          <EmptyState action={<button className="button button--primary" onClick={onCreate} type="button"><Plus size={14} /> Create a budget</button>} description={`No budgets are set for ${format(month, 'MMMM yyyy')}.`} icon={WalletCards} title="Start a monthly budget" />
        </Card>
      )}
    </div>
  );
}

function ExpenseAnalytics({ categories, expenses, income, month, onMonthChange, people }) {
  const [period, setPeriod] = useState('month');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [subcategoryId, setSubcategoryId] = useState('');
  const [payerId, setPayerId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [accountId, setAccountId] = useState('');
  const [expenseKind, setExpenseKind] = useState('');
  const periodStart = period === 'year' ? startOfYear(month) : startOfMonth(month);
  const isCurrentSelection = period === 'year'
    ? format(month, 'yyyy') === format(getCalendarToday(), 'yyyy')
    : format(month, 'yyyy-MM') === format(getCalendarToday(), 'yyyy-MM');
  const periodEnd = period === 'year'
    ? isCurrentSelection ? getCalendarToday() : endOfYear(month)
    : endOfMonth(month);
  const startKey = fromDate || format(periodStart, 'yyyy-MM-dd');
  const endKey = toDate || format(periodEnd, 'yyyy-MM-dd');
  const matchesFilters = (expense) => {
    const isGroup = isGroupExpense(expense);
    return (!categoryId || expense.categoryId === categoryId) &&
      (!subcategoryId || expense.subcategoryId === subcategoryId) &&
      (!payerId || expense.paidByPersonId === payerId) &&
      (!paymentMethod || expense.paymentMethod === paymentMethod) &&
      (!accountId || expense.accountId === accountId) &&
      (!expenseKind || (expenseKind === 'group' ? isGroup : !isGroup));
  };
  const filteredExpenses = expenses.filter((expense) =>
    expense.date >= startKey && expense.date <= endKey && matchesFilters(expense),
  );
  const filteredIncome = income.filter((item) => item.date >= startKey && item.date <= endKey);
  const summary = getFinancialPeriodSummary(filteredExpenses, filteredIncome, startKey, endKey);
  const categoriesData = getExpenseCategories(filteredExpenses, categories);
  const payment = Object.entries(groupBy(filteredExpenses, (expense) => expense.paymentMethod || 'Other'))
    .map(([name, amountPaise]) => ({ name, amountPaise, amount: paiseToRupees(amountPaise) }))
    .sort((left, right) => right.amountPaise - left.amountPaise);
  const payerData = getPayerAnalytics(filteredExpenses, people);
  const merchants = summary.topMerchants;
  const periodRows = period === 'year'
    ? eachMonthOfInterval({ start: periodStart, end: periodEnd }).map((date) => {
      const key = format(date, 'yyyy-MM');
      const monthlyExpense = filteredExpenses.filter((item) => item.date.startsWith(key));
      const monthlyIncome = filteredIncome.filter((item) => item.date.startsWith(key));
      return {
        name: format(date, 'MMM'),
        expense: paiseToRupees(total(monthlyExpense)),
        income: paiseToRupees(total(monthlyIncome)),
      };
    })
    : Array.from({ length: endOfMonth(month).getDate() }, (_, index) => {
      const date = `${format(month, 'yyyy-MM')}-${String(index + 1).padStart(2, '0')}`;
      return { name: String(index + 1), expense: paiseToRupees(summary.dailyTotals[date] || 0) };
    }).filter((item) => {
      const currentMonth = format(month, 'yyyy-MM') === format(getCalendarToday(), 'yyyy-MM');
      const dateKey = `${format(month, 'yyyy-MM')}-${item.name.padStart(2, '0')}`;
      return dateKey >= startKey && dateKey <= endKey && (!currentMonth || Number(item.name) <= getCalendarToday().getDate());
    });
  const cashflow = [
    { name: 'Income', amount: paiseToRupees(summary.incomePaise) },
    { name: 'Expenses', amount: paiseToRupees(summary.expensePaise) },
  ];
  const hasCustomRange = Boolean(fromDate || toDate);
  let previousStart = period === 'year' ? startOfYear(subYears(month, 1)) : startOfMonth(subMonths(month, 1));
  let previousEnd = period === 'year'
    ? isCurrentSelection ? subYears(getCalendarToday(), 1) : endOfYear(previousStart)
    : isCurrentSelection
      ? new Date(
          previousStart.getFullYear(),
          previousStart.getMonth(),
          Math.min(getCalendarToday().getDate(), endOfMonth(previousStart).getDate()),
        )
      : endOfMonth(previousStart);
  if (hasCustomRange) {
    const currentStart = new Date(`${startKey}T00:00:00`);
    const currentEnd = new Date(`${endKey}T00:00:00`);
    const dayCount = Math.max(1, Math.round((currentEnd - currentStart) / 86400000) + 1);
    previousEnd = subDays(currentStart, 1);
    previousStart = subDays(previousEnd, dayCount - 1);
  }
  const previousStartKey = format(previousStart, 'yyyy-MM-dd');
  const previousEndKey = format(previousEnd, 'yyyy-MM-dd');
  const previousExpenses = expenses.filter((item) =>
    item.date >= previousStartKey && item.date <= previousEndKey && matchesFilters(item),
  );
  const previousIncome = income.filter((item) => item.date >= previousStartKey && item.date <= previousEndKey);
  const previousSummary = getFinancialPeriodSummary(
    previousExpenses,
    previousIncome,
    previousStartKey,
    previousEndKey,
  );
  const periodChange = calculatePercentageChange(summary.expensePaise, previousSummary.expensePaise);
  const previousPayers = getPayerAnalytics(previousExpenses, people);
  const groupTotal = total(filteredExpenses.filter(isGroupExpense));
  const personalTotal = summary.expensePaise - groupTotal;
  const highestExpense = [...filteredExpenses].sort((left, right) => right.amountPaise - left.amountPaise)[0];
  const recurringPaise = total(filteredExpenses.filter((item) => item.isRecurring || item.recurring));
  const savings = calculateSavings(summary.incomePaise, summary.expensePaise);
  const essentialCategoryIds = new Set(['food-dining', 'housing', 'transportation', 'health-fitness']);
  const essentialPaise = total(filteredExpenses.filter((item) => essentialCategoryIds.has(item.categoryId)));
  const essentialShare = summary.expensePaise ? (essentialPaise / summary.expensePaise) * 100 : 0;
  const currentPeriodEnd = isCurrentSelection && !hasCustomRange
    ? format(getCalendarToday(), 'yyyy-MM-dd')
    : endKey;
  const elapsedDays = Math.max(
    1,
    Math.round((new Date(`${currentPeriodEnd}T00:00:00`) - new Date(`${startKey}T00:00:00`)) / 86400000) + 1,
  );
  const monthRanking = period === 'year'
    ? [...periodRows].sort((left, right) => right.expense - left.expense)
    : [];
  const weeklySpend = Array.from({ length: Math.ceil(endOfMonth(month).getDate() / 7) }, (_, index) => {
    const firstDay = index * 7 + 1;
    const lastDay = Math.min(firstDay + 6, endOfMonth(month).getDate());
    const weekExpenses = filteredExpenses.filter((item) => {
      if (!item.date.startsWith(format(month, 'yyyy-MM'))) return false;
      const day = Number(item.date.slice(-2));
      return day >= firstDay && day <= lastDay;
    });
    return { name: `Week ${index + 1}`, amount: paiseToRupees(total(weekExpenses)) };
  });

  return (
    <div className="feature-stack">
      <div className="section-toolbar">
        <div><h2>Financial analytics</h2><p>Filter real records and switch between monthly and yearly reports.</p></div>
        <div className="toolbar-actions">
          <label className="field"><span className="field__label">Report period</span><select className="input" onChange={(event) => setPeriod(event.target.value)} value={period}><option value="month">Monthly</option><option value="year">Yearly</option></select></label>
          <MonthControl month={month} onChange={onMonthChange} />
        </div>
      </div>
      <Card className="filters-card analytics-filters">
        <label className="field filter-field"><span className="field__label">From</span><input className="input" onChange={(event) => setFromDate(event.target.value)} type="date" value={fromDate} /></label>
        <label className="field filter-field"><span className="field__label">To</span><input className="input" onChange={(event) => setToDate(event.target.value)} type="date" value={toDate} /></label>
        <label className="field filter-field"><span className="field__label">Category</span><select className="input" onChange={(event) => { setCategoryId(event.target.value); setSubcategoryId(''); }} value={categoryId}><option value="">All</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
        <label className="field filter-field"><span className="field__label">Subcategory</span><select className="input" onChange={(event) => setSubcategoryId(event.target.value)} value={subcategoryId}><option value="">All</option>{(categories.find((category) => category.id === categoryId)?.subcategories || categories.flatMap((category) => category.subcategories || [])).map((item) => <option key={item}>{item}</option>)}</select></label>
        <label className="field filter-field"><span className="field__label">Payer</span><select className="input" onChange={(event) => setPayerId(event.target.value)} value={payerId}><option value="">All</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
        <label className="field filter-field"><span className="field__label">Payment method</span><select className="input" onChange={(event) => setPaymentMethod(event.target.value)} value={paymentMethod}><option value="">All</option>{['Cash', 'UPI', 'Credit Card', 'Debit Card', 'Bank Transfer', 'Other'].map((method) => <option key={method}>{method}</option>)}</select></label>
        <label className="field filter-field"><span className="field__label">Account</span><select className="input" onChange={(event) => setAccountId(event.target.value)} value={accountId}><option value="">All</option>{[...new Set(expenses.map((item) => item.accountId).filter(Boolean))].map((account) => <option key={account}>{account}</option>)}</select></label>
        <label className="field filter-field"><span className="field__label">Expense type</span><select className="input" onChange={(event) => setExpenseKind(event.target.value)} value={expenseKind}><option value="">All</option><option value="personal">Personal</option><option value="group">Group</option></select></label>
      </Card>
      <div className="metric-grid metric-grid--three">
        <MetricCard icon={ArrowDownUp} label={period === 'year' ? 'Annual expenses' : 'Period expenses'} note={`${formatChange(periodChange, period === 'year' ? 'vs previous year' : 'vs previous month')}`} tone="peach" value={formatINR(summary.expensePaise)} />
        <MetricCard icon={WalletCards} label={period === 'year' ? 'Annual income' : 'Period income'} note="Recorded income only" tone="mint" value={formatINR(summary.incomePaise)} />
        <MetricCard icon={WalletCards} label="Net savings" note={`Savings rate ${savings.savingsRate.toFixed(1)}%`} tone="lavender" value={formatINR(savings.netSavings)} />
        <MetricCard icon={ArrowDownUp} label="Average daily spend" note="Elapsed days in filtered period" tone="sky" value={formatINR(Math.round(summary.expensePaise / elapsedDays))} />
        <MetricCard icon={ArrowDownUp} label="Average transaction" note={`${summary.transactionCount} transactions`} tone="peach" value={formatINR(summary.averageTransactionPaise)} />
        <MetricCard icon={Users} label="Group vs personal" note={`Personal ${formatINR(personalTotal)}`} tone="mint" value={formatINR(groupTotal)} />
      </div>
      <div className="data-grid data-grid--two">
        <Card className="data-card">
          <div className="card-heading"><div><h2>{period === 'year' ? 'Monthly cash flow' : 'Daily spending'}</h2><p>{format(month, period === 'year' ? 'yyyy' : 'MMMM yyyy')}</p></div></div>
          {periodRows.some((item) => item.expense > 0 || item.income > 0) ? (
            <div className="chart-wrap"><ResponsiveContainer height={240} width="100%"><AreaChart data={periodRows}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" /><XAxis dataKey="name" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 9 }} /><ChartTooltip formatter={(value) => `₹${Number(value).toLocaleString('en-IN')}`} /><Area dataKey="expense" fill="#FDBA9A" fillOpacity={0.25} name="Expenses" stroke="#E98650" type="monotone" />{period === 'year' && <Area dataKey="income" fill="#A8E6CF" fillOpacity={0.2} name="Income" stroke="#38A981" type="monotone" />}</AreaChart></ResponsiveContainer></div>
          ) : <ChartEmpty text="No financial records for this period and filter." />}
        </Card>
        <Card className="data-card">
          <div className="card-heading"><div><h2>Income vs expenses</h2><p>Filtered totals</p></div></div>
          {cashflow.some((item) => item.amount > 0) ? <div className="chart-wrap"><ResponsiveContainer height={240} width="100%"><BarChart data={cashflow}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" /><XAxis dataKey="name" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 9 }} /><ChartTooltip formatter={(value) => `₹${Number(value).toLocaleString('en-IN')}`} /><Bar dataKey="amount" name="Amount (₹)" radius={[6, 6, 0, 0]}>{cashflow.map((item) => <Cell fill={item.name === 'Income' ? '#58B98B' : '#E98650'} key={item.name} />)}</Bar></BarChart></ResponsiveContainer></div> : <ChartEmpty text="Record income or expenses to see cash flow." />}
        </Card>
        {period === 'month' && (
          <Card className="data-card">
            <div className="card-heading"><div><h2>Weekly spending</h2><p>Seven-day blocks within the selected month</p></div></div>
            {filteredExpenses.length ? <div className="chart-wrap"><ResponsiveContainer height={220} width="100%"><BarChart data={weeklySpend}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" /><XAxis dataKey="name" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 9 }} /><ChartTooltip formatter={(value) => `₹${Number(value).toLocaleString('en-IN')}`} /><Bar dataKey="amount" fill="#A8D5F2" name="Expenses (₹)" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div> : <ChartEmpty text="No weekly spending data for the current filters." />}
          </Card>
        )}
        <Card className="data-card">
          <div className="card-heading"><div><h2>Category breakdown</h2><p>Filtered category totals</p></div></div>
          {categoriesData.length ? <div className="chart-wrap"><ResponsiveContainer height={260} width="100%"><PieChart><Pie data={categoriesData} dataKey="amount" nameKey="name" cx="50%" cy="50%" innerRadius={48} outerRadius={88} label>{categoriesData.map((category) => <Cell fill={category.color} key={category.id} />)}</Pie><ChartTooltip formatter={(value) => `₹${Number(value).toLocaleString('en-IN')}`} /></PieChart></ResponsiveContainer></div> : <ChartEmpty text="No category data to show." />}
        </Card>
        <Card className="data-card">
          <div className="card-heading"><div><h2>Payment methods</h2><p>Breakdown of recorded payments</p></div></div>
          {payment.length ? <div className="payment-breakdown">{payment.map((item) => <div className="weekly-item" key={item.name}><span>{item.name}</span><ProgressBar label={`${item.name}: ${formatINR(item.amountPaise)}`} value={payment[0].amountPaise ? (item.amountPaise / payment[0].amountPaise) * 100 : 0} /><strong>{formatINR(item.amountPaise)}</strong></div>)}</div> : <ChartEmpty text="No payment method data yet." />}
        </Card>
        <Card className="data-card">
          <div className="card-heading"><div><h2>Top merchants</h2><p>Merchant totals in the filtered range</p></div></div>
          {merchants.length ? <div className="ranking-list">{merchants.map(([merchant, amount]) => <div className="ranking-row" key={merchant}><span>{merchant}</span><ProgressBar label={`${merchant}: ${formatINR(amount)}`} value={merchants[0][1] ? (amount / merchants[0][1]) * 100 : 0} /><strong>{formatINR(amount)}</strong></div>)}</div> : <ChartEmpty text="No merchant names recorded." />}
        </Card>
        <Card className="data-card">
          <div className="card-heading"><div><h2>Payer totals</h2><p>Who made the payment, not who bears its cost</p></div></div>
          {payerData.length ? <div className="ranking-list">{payerData.slice(0, 8).map((payer) => <div className="ranking-row" key={payer.personId}><span>{payer.name} · {payer.transactions}</span><ProgressBar label={`${payer.name}: ${formatINR(payer.totalPaidPaise)}`} value={payerData[0].totalPaidPaise ? (payer.totalPaidPaise / payerData[0].totalPaidPaise) * 100 : 0} /><strong>{formatINR(payer.totalPaidPaise)}</strong></div>)}</div> : <ChartEmpty text="No payer totals yet." />}
        </Card>
      </div>
      <Card className="data-card">
        <div className="card-heading"><div><h2>Period highlights</h2><p>Descriptive summaries, not causal explanations.</p></div></div>
        <div className="insight-list">
          {highestExpense && <p>Highest transaction: {highestExpense.title} ({formatINR(highestExpense.amountPaise)}).</p>}
          {summary.highestSpendingDay && <p>Highest spending day: {summary.highestSpendingDay[0]} ({formatINR(summary.highestSpendingDay[1])}).</p>}
          {summary.highestCategory && <p>Highest category: {categories.find((category) => category.id === summary.highestCategory[0])?.name || 'Other'} ({formatINR(summary.highestCategory[1])}).</p>}
          <p>Essential-category share estimate: {essentialShare.toFixed(1)}% (food, housing, transport and health categories).</p>
          <p>Recurring-tagged expenses: {summary.expensePaise ? ((recurringPaise / summary.expensePaise) * 100).toFixed(1) : '0.0'}%; only explicitly tagged records count.</p>
          {period === 'year' && filteredExpenses.length > 0 && <p>Highest month: {monthRanking[0].name} ({formatINR(Math.round(monthRanking[0].expense * 100))}); lowest month: {monthRanking.at(-1).name} ({formatINR(Math.round(monthRanking.at(-1).expense * 100))}).</p>}
        </div>
      </Card>
      <Card className="data-card">
        <div className="card-heading"><div><h2>Payer comparison</h2><p>Current filtered period versus the matching previous period; payer is not the same as cost bearer.</p></div></div>
        {payerData.length ? <div className="table-scroll"><table className="transaction-table"><thead><tr><th>Payer</th><th>Transactions</th><th>Paid this period</th><th>Paid previously</th><th>Change</th><th>Category breakdown</th></tr></thead><tbody>{payerData.map((payer) => {
          const previous = previousPayers.find((item) => item.personId === payer.personId);
          const change = calculatePercentageChange(payer.totalPaidPaise, previous?.totalPaidPaise || 0);
          const categoryBreakdown = Object.entries(payer.categories).sort((left, right) => right[1] - left[1]);
          return <tr key={payer.personId}><td>{payer.name}</td><td>{payer.transactions}</td><td>{formatINR(payer.totalPaidPaise)}</td><td>{formatINR(previous?.totalPaidPaise || 0)}</td><td>{formatChange(change, 'vs prior period')}</td><td><div className="payer-category-breakdown">{categoryBreakdown.map(([id, amount]) => <span key={id}>{categories.find((category) => category.id === id)?.name || 'Other'} · {formatINR(amount)}</span>)}</div></td></tr>;
        })}</tbody></table></div> : <ChartEmpty text="No payer comparison data." />}
      </Card>
    </div>
  );
}

function formatChange(change, label) {
  if (change === null || !Number.isFinite(change)) return `No baseline ${label}`;
  const direction = change > 0 ? 'up' : change < 0 ? 'down' : 'unchanged';
  return `${Math.abs(change).toFixed(1)}% ${direction} ${label}`;
}

function TransactionTable({ categories, expenses, people, onViewDetails }) {
  if (!expenses.length) return null;
  return (
    <div className="table-scroll summary-table-scroll">
      <table className="transaction-table summary-transaction-table">
        <thead><tr><th>Date</th><th>Expense</th><th>Paid by</th><th>Amount</th><th><span className="sr-only">Details</span></th></tr></thead>
        <tbody>
          {expenses.map((expense) => {
            const category = categories.find((item) => item.id === expense.categoryId);
            return (
              <tr key={expense.id}>
                <td>{format(new Date(`${expense.date}T00:00:00`), 'MMM d')}</td>
                <td><strong>{expense.title}</strong><small>{category?.emoji ? `${category.emoji} ` : ''}{category?.name || 'Other'}</small></td>
                <td>{people.find((person) => person.id === expense.paidByPersonId)?.name || '—'}</td>
                <td className="amount-negative">−{formatINR(expense.amountPaise)}</td>
                <td><button aria-label={`View details for ${expense.title}`} className="text-button summary-table__details" onClick={() => onViewDetails(expense)} type="button">View</button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ExpenseDetailsContent({ expense, categories, people }) {
  const payer = people.find((person) => person.id === expense.paidByPersonId);
  const shares = expense.participantShares || [];
  const splitLabel = expense.splitType === 'percentage'
    ? 'Percentage'
    : expense.splitType === 'custom' ? 'Custom amount' : 'Equal';
  return (
    <div className="expense-detail">
      <div className="expense-detail__total"><span>Total bill</span><strong>{formatINR(expense.amountPaise)}</strong></div>
      <dl className="expense-detail__facts">
        <div><dt>Paid by</dt><dd>{payer?.name || 'Unknown payer'}</dd></div>
        <div><dt>Members present</dt><dd>{expense.membersPresent || 1}</dd></div>
        <div><dt>Category</dt><dd>{categories.find((category) => category.id === expense.categoryId)?.name || 'Other'}</dd></div>
        <div><dt>Payment method</dt><dd>{expense.paymentMethod || 'Not recorded'}</dd></div>
        <div><dt>Split type</dt><dd>{splitLabel}</dd></div>
        <div><dt>Date</dt><dd>{format(new Date(`${expense.date}T00:00:00`), 'MMM d, yyyy')}</dd></div>
        {expense.merchant && <div><dt>Merchant</dt><dd>{expense.merchant}</dd></div>}
        {expense.accountId && <div><dt>Account</dt><dd>{expense.accountId}</dd></div>}
      </dl>
      <section>
        <h3>Participant shares</h3>
        {shares.length ? (
          <div className="expense-share-list">
            {shares.map((share) => (
              <div className="expense-share-row" key={share.personId}>
                <span>{people.find((person) => person.id === share.personId)?.name || 'Archived/unknown person'}</span>
                <span>{share.percentage !== undefined ? `${share.percentage}% · ` : ''}{formatINR(share.amountPaise)}</span>
              </div>
            ))}
            {expense.unidentifiedAttendees > 0 && (
              <div className="expense-share-row expense-share-row--unidentified">
                <span>{expense.unidentifiedAttendees} unidentified attendee(s)</span>
                <span>{formatINR(expense.unidentifiedSharePaise || 0)}</span>
              </div>
            )}
          </div>
        ) : (
          <p className="hint-text">This older expense has no identified participants or saved individual shares. Its original payer and member count remain available.</p>
        )}
      </section>
      {expense.notes && <section><h3>Notes</h3><p className="expense-detail__notes">{expense.notes}</p></section>}
      <p className="hint-text">Payer and cost shares are separate. No debt is inferred for unidentified participants and no account balance is changed.</p>
    </div>
  );
}

function BudgetProgressRows({ budgets, categories }) {
  return (
    <div className="budget-progress-list">
      {budgets.map((budget) => (
        <div className="budget-progress-row" key={budget.id}>
          <span>{categories.find((category) => category.id === budget.categoryId)?.name || budget.name}</span>
          <ProgressBar label={`${budget.name}: ${budget.utilization}%`} value={budget.utilization} />
          <strong className={budget.overspent ? 'amount-negative' : ''}>{budget.utilization}%</strong>
          <span>{formatINR(budget.remainingPaise)} left</span>
        </div>
      ))}
    </div>
  );
}

function getDailySpend(expenses, month) {
  const daily = new Map();
  for (const expense of expenses) {
    const day = Number(expense.date.slice(-2));
    daily.set(day, (daily.get(day) || 0) + expense.amountPaise);
  }
  const lastDay =
    month.getFullYear() === getCalendarToday().getFullYear() &&
    month.getMonth() === getCalendarToday().getMonth()
      ? getCalendarToday().getDate()
      : endOfMonth(month).getDate();
  return Array.from({ length: lastDay }, (_, index) => ({
    day: String(index + 1),
    amount: paiseToRupees(daily.get(index + 1) || 0),
  }));
}

function getExpenseCategories(expenses, categories) {
  const amounts = groupBy(expenses, (expense) => expense.categoryId || 'other');
  return Object.entries(amounts)
    .map(([id, amountPaise]) => {
      const category = categories.find((item) => item.id === id);
      return {
        id,
        name: category?.name || 'Other',
        color: category?.color || '#B9C1D0',
        amountPaise,
        amount: paiseToRupees(amountPaise),
      };
    })
    .sort((a, b) => b.amountPaise - a.amountPaise);
}

function groupBy(records, keySelector) {
  return records.reduce((groups, item) => {
    const key = keySelector(item);
    groups[key] = (groups[key] || 0) + (Number(item.amountPaise) || 0);
    return groups;
  }, {});
}
