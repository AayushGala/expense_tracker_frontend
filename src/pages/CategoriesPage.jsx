import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import BudgetBar from '../components/budgets/BudgetBar';
import Card from '../components/common/Card';
import EmptyState from '../components/common/EmptyState';
import Fold from '../components/common/Fold';
import HideAmountsToggle from '../components/common/HideAmountsToggle';
import LoadingSpinner from '../components/common/LoadingSpinner';
import MonthPicker from '../components/common/MonthPicker';
import { drilldownPath } from '../components/reports/MonthReview';
import { knownMonth, monthLabel } from '../components/reports/insightsUi';
import { useData } from '../context/DataContext';
import { useApiResource } from '../hooks/useApiResource';
import { useHideAmounts } from '../hooks/useHideAmounts';
import { useMonthReview } from '../hooks/useReportData';
import { useUrlFilters } from '../hooks/useUrlFilters';
import { shownLevel } from '../utils/budgets';
import { budgetHint, categoryRows, searchRows } from '../utils/categories';
import { formatWholeINR, MASKED_AMOUNT } from '../utils/formatters';
import { inputClass } from '../utils/formStyles';

const FILTER_SCHEMA = { month: {} };
const NO_FILTERS = {};

// Spending is what budgets count too: for self only.
const FOR_SELF = { beneficiaries: ['self'] };

export default function CategoriesPage() {
  const { categories, dataVersion } = useData();
  const [filters, setFilters] = useUrlFilters(FILTER_SCHEMA, NO_FILTERS);
  const month = knownMonth(filters.month);
  const [search, setSearch] = useState('');
  const [hidden, toggleHidden] = useHideAmounts();
  const money = (v) => (hidden ? MASKED_AMOUNT : formatWholeINR(v));

  const { data, error } = useMonthReview(FOR_SELF, month);
  const { data: limits } = useApiResource(() => api.getBudgets(month), [month, dataVersion]);

  // Not the month before's numbers under this month's name.
  const review = data?.month === month ? data : null;
  const budgets = useMemo(
    () => new Map((limits?.month === month ? limits.budgets : []).map((b) => [b.category_id, b])),
    [limits, month],
  );
  const rows = useMemo(() => review && categoryRows(categories, review), [categories, review]);
  const found = rows && search.trim() ? searchRows(rows, search) : null;
  const list = (its) => <CategoryList rows={its} month={month} budgets={budgets} money={money} />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="hidden md:block">
          <h1 className="text-2xl font-bold text-gray-900">Categories</h1>
          <p className="text-sm text-gray-400 mt-1">What was spent in each category in a month. What is for others is not counted.</p>
        </div>
        <Link
          to="/settings"
          className="shrink-0 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50 transition-colors"
        >
          Edit categories
        </Link>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthPicker month={month} firstMonth={review?.first_month} onChange={(next) => setFilters({ month: next })} />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search categories..."
          aria-label="Search categories"
          className={`${inputClass} sm:!w-64`}
        />
      </div>

      {error && <Card className="px-5 py-4 text-sm text-rose-600">{error.message}</Card>}
      {!rows && !error && <div className="py-16 flex justify-center"><LoadingSpinner size="h-8 w-8" /></div>}

      {found && (found.length > 0
        ? list(found)
        : <Card><EmptyState message="Nothing matches" description="Try another word." className="!py-10" /></Card>)}

      {rows && !found && (
        <>
          <section aria-label="Spent" className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-gray-900">Spent in {monthLabel(month, { month: 'long' })}</h2>
              <div className="flex items-center gap-3">
                <span className="text-base font-bold tabular-nums text-gray-900">{money(review.totals.spent)}</span>
                <HideAmountsToggle hidden={hidden} onToggle={toggleHidden} />
              </div>
            </div>
            {rows.spending.length > 0
              ? list(rows.spending)
              : <Card className="p-6 text-center text-sm text-gray-400">Nothing spent in this month.</Card>}
          </section>
          {rows.unspent.length > 0 && (
            // Folded, unless nothing else is there, as on the first of a month.
            <Fold
              key={month}
              title={`Nothing spent (${rows.unspent.length})`}
              text="What was for others is not counted"
              isOpenAtFirst={rows.spending.length === 0}
            >
              {list(rows.unspent)}
            </Fold>
          )}
          {rows.incomes.length > 0 && <Fold title={`Income (${rows.incomes.length})`}>{list(rows.incomes)}</Fold>}
        </>
      )}
    </div>
  );
}

function CategoryList({ rows, month, budgets, money }) {
  return (
    <Card className="overflow-hidden">
      <ul className="divide-y divide-gray-50">
        {rows.map((row) => (
          <li key={row.category.id}>
            <CategoryRow {...row} month={month} budget={budgets.get(row.category.id)} money={money} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function CategoryRow({ category, amount, isUnderParent, month, budget, money }) {
  const isIncome = category.type === 'income';
  return (
    <Link
      to={drilldownPath(category.id, { month, ...(isIncome ? {} : FOR_SELF) })}
      className={`block py-3 pr-5 focus-highlight hover:bg-gray-50/80 transition-colors ${isUnderParent ? 'pl-10' : 'pl-5'}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className={`min-w-0 truncate text-sm text-gray-800 ${isUnderParent ? 'font-medium' : 'font-semibold'}`}>
          {category.name}
          {!isUnderParent && category.parent_name && (
            <span className="ml-1.5 text-xs font-normal text-gray-400">in {category.parent_name}</span>
          )}
        </p>
        {amount != null && <span className="shrink-0 text-sm font-semibold tabular-nums text-gray-900">{money(amount)}</span>}
      </div>
      {budget && (
        <>
          <BudgetBar percentUsed={budget.percent_used} level={shownLevel(budget)} pace={budget.pace} className="mt-1.5 h-1" />
          <p className={`mt-1 text-xs tabular-nums ${budget.status === 'over' ? 'font-medium text-rose-600' : 'text-gray-400'}`}>
            {budgetHint(budget, money)}
          </p>
        </>
      )}
    </Link>
  );
}
