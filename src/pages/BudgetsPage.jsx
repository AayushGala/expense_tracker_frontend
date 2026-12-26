import { useMemo, useState } from 'react';
import api from '../api/client';
import BudgetBar from '../components/budgets/BudgetBar';
import BudgetModal from '../components/budgets/BudgetModal';
import BudgetSuggestions from '../components/budgets/BudgetSuggestions';
import Card from '../components/common/Card';
import EmptyState from '../components/common/EmptyState';
import HideAmountsToggle from '../components/common/HideAmountsToggle';
import LoadingSpinner from '../components/common/LoadingSpinner';
import MonthPicker from '../components/common/MonthPicker';
import { currentMonthKey, knownMonth, monthLabel } from '../components/reports/insightsUi';
import { useData } from '../context/DataContext';
import { useApiResource } from '../hooks/useApiResource';
import { useHideAmounts } from '../hooks/useHideAmounts';
import { useUrlFilters } from '../hooks/useUrlFilters';
import {
  budgetLines, budgetNote, daysToGo, leftWords, othersWords, percentWords, shownLevel,
} from '../utils/budgets';
import { formatWholeINR, MASKED_AMOUNT } from '../utils/formatters';
import { D } from '../utils/money';

const FILTER_SCHEMA = { month: {} };
const NO_FILTERS = {};

const LEFT_COLOR = { ok: 'text-gray-900', near: 'text-amber-700', over: 'text-rose-600' };

export default function BudgetsPage() {
  const { dataVersion } = useData();
  const [filters, setFilters] = useUrlFilters(FILTER_SCHEMA, NO_FILTERS);
  const month = knownMonth(filters.month);
  const isCurrent = month === currentMonthKey();
  const [hidden, toggleHidden] = useHideAmounts();
  const money = (v) => (hidden ? MASKED_AMOUNT : formatWholeINR(v));
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState(null); // { category: { id, name } | null }

  const key = `${dataVersion}:${version}`;
  const { data, error } = useApiResource(() => api.getBudgets(month), [month, key]);
  // A limit is changed from this month on, which may not be the month shown.
  const { data: now } = useApiResource(() => api.getBudgets(currentMonthKey()), [key], { skip: isCurrent });
  const { data: suggested } = useApiResource(() => api.getBudgetSuggestions(), [key]);

  // Not the month before's numbers under this month's name.
  const report = data?.month === month ? data : null;
  const current = isCurrent ? report : now;
  const monthly = useMemo(() => budgetLines(report?.budgets ?? [], 'month'), [report]);
  const yearly = useMemo(() => budgetLines(report?.budgets ?? [], 'year'), [report]);

  const edit = (budget) => setEditing({ category: { id: budget.category_id, name: budget.name } });

  function handleSaved() {
    setEditing(null);
    setVersion((v) => v + 1);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="hidden md:block">
          <h1 className="text-2xl font-bold text-gray-900">Budgets</h1>
          <p className="text-sm text-gray-400 mt-1">A limit for a category, for each month or for the whole year. What is for others is not counted.</p>
        </div>
        {isCurrent && (
          <button
            type="button"
            onClick={() => setEditing({ category: null })}
            disabled={!current}
            className="shrink-0 self-start rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50 transition-colors sm:self-auto"
          >
            + Add a budget
          </button>
        )}
      </div>

      <div className="flex items-center justify-between gap-3">
        <MonthPicker month={month} onChange={(next) => setFilters({ month: next })} />
        <HideAmountsToggle hidden={hidden} onToggle={toggleHidden} />
      </div>

      {error && <Card className="px-5 py-4 text-sm text-rose-600">{error.message}</Card>}
      {!report && !error && <div className="py-16 flex justify-center"><LoadingSpinner size="h-8 w-8" /></div>}

      {report && report.budgets.length === 0 && (
        <>
          <Card>
            <EmptyState
              message={isCurrent ? 'No budgets yet' : `No budgets in ${monthLabel(month)}`}
              description={isCurrent
                ? 'Set a limit for a category, for each month or for the whole year. You see here how much is left.'
                : 'No category had a limit that month.'}
              className="!py-10"
            />
          </Card>
          {isCurrent && suggested?.suggestions.length > 0 && (
            // Fresh lines when the categories without a limit are others.
            <BudgetSuggestions key={suggested.suggestions.map((s) => s.category_id).join()} data={suggested} onSaved={handleSaved} />
          )}
        </>
      )}

      {report && report.budgets.length > 0 && (
        <>
          <BudgetsTotal totals={report.totals.this_month} isCurrent={isCurrent} money={money} />
          <BudgetSection title="Monthly" totals={report.totals.monthly} lines={monthly} money={money} onEdit={edit} disabled={!current} />
          <BudgetSection
            title="Yearly"
            window={`${shortMonth(report.year.from)} to ${shortMonth(report.year.to)}`}
            totals={report.totals.yearly}
            lines={yearly}
            money={money}
            onEdit={edit}
            disabled={!current}
          />
        </>
      )}

      {editing && current && (
        <BudgetModal
          category={editing.category}
          budgets={current.budgets}
          suggestions={suggested?.suggestions ?? []}
          shownMonth={month}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
        />
      )}
    </div>
  );
}

const shortMonth = (date) => monthLabel(date.slice(0, 7), { month: 'short', year: 'numeric' });

/** The month in all budgets together. */
function BudgetsTotal({ totals, isCurrent, money }) {
  const isOver = D(totals.remaining).lt(0);
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className={`text-2xl font-bold tabular-nums ${isOver ? 'text-rose-600' : 'text-gray-900'}`}>
          {leftWords(totals.remaining, money)}
        </p>
        {isCurrent && <p className="text-xs text-gray-400">{daysToGo()}</p>}
      </div>
      <p className="mt-0.5 mb-3 text-sm text-gray-500 tabular-nums">
        {money(totals.spent)} of {money(totals.limit)} in your budgets · {percentWords(totals.percent_used)}
      </p>
      <BudgetBar percentUsed={totals.percent_used} level={isOver ? 'over' : 'ok'} className="h-2.5" />
      {D(totals.yearly_allowance).gt(0) && (
        <p className="mt-3 text-xs text-gray-400">
          {money(totals.yearly_allowance)} of the limit is the month’s part of your yearly budgets.
        </p>
      )}
    </Card>
  );
}

function BudgetSection({ title, window: range, totals, lines, money, onEdit, disabled }) {
  if (lines.length === 0) return null;
  return (
    <section aria-label={title}>
      <Card className="overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-2">
          <div>
            <h2 className="text-base font-bold text-gray-900">{title}</h2>
            {range && <p className="text-xs text-gray-400">{range}</p>}
          </div>
          <div className="text-right tabular-nums">
            <p className="text-sm font-semibold text-gray-600">{leftWords(totals.remaining, money)}</p>
            <p className="text-xs text-gray-400">{money(totals.spent)} of {money(totals.limit)}</p>
          </div>
        </div>
        <ul className="divide-y divide-gray-50">
          {lines.map(({ budget, isUnderParent }) => (
            <li key={budget.category_id}>
              <BudgetRow budget={budget} isUnderParent={isUnderParent} money={money} onEdit={onEdit} disabled={disabled} />
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

function BudgetRow({ budget, isUnderParent, money, onEdit, disabled }) {
  const level = shownLevel(budget);
  const place = !isUnderParent && budget.parent_name ? `in ${budget.parent_name}` : '';
  const notes = [budgetNote(budget, money), othersWords(budget.spent_for_others, money)].filter(Boolean).join(' · ');
  return (
    <button
      type="button"
      onClick={() => onEdit(budget)}
      disabled={disabled}
      title="Change the limit"
      className={`w-full py-3.5 pr-5 text-left focus-highlight hover:bg-gray-50/80 transition-colors ${isUnderParent ? 'pl-10' : 'pl-5'}`}
    >
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate text-sm font-semibold text-gray-800">
          {budget.name}
          {place && <span className="ml-1.5 text-xs font-normal text-gray-400">{place}</span>}
        </p>
        <p className={`shrink-0 text-sm font-bold tabular-nums ${LEFT_COLOR[level]}`}>{leftWords(budget.remaining, money)}</p>
      </div>
      <BudgetBar percentUsed={budget.percent_used} level={level} pace={budget.pace} />
      <div className="mt-1.5 flex justify-between gap-3 text-xs text-gray-400 tabular-nums">
        <span>{money(budget.spent)} of {money(budget.limit)}</span>
        <span>
          {percentWords(budget.percent_used)}
          <span className="ml-2.5 font-semibold text-accent">Edit</span>
        </span>
      </div>
      {notes && <p className={`mt-0.5 text-xs ${level === 'near' ? 'text-amber-700' : 'text-gray-500'}`}>{notes}</p>}
    </button>
  );
}
