import { useState } from 'react';
import api from '../../api/client';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import ConfirmDialog from '../common/ConfirmDialog';
import Modal from '../common/Modal';
import Select from '../common/Select';
import AmountInput from '../forms/AmountInput';
import { currentMonthKey, monthLabel, shiftMonth } from '../reports/insightsUi';
import { averageWords, budgetCategoryOptions, periodWords, rounded } from '../../utils/budgets';
import { formatWholeINR } from '../../utils/formatters';
import { errorClass, labelClass } from '../../utils/formStyles';
import { D, round2 } from '../../utils/money';

/** How far back a limit can be made to start here. */
const EARLIER_MONTHS = 11;

const PERIODS = [['month', 'Monthly'], ['year', 'Yearly']];

const shortMonth = (key) => monthLabel(key, { month: 'short', year: 'numeric' });

// The month on the screen comes first: it is why someone would look for this.
function fromOptions(shown) {
  const now = currentMonthKey();
  const earlier = Array.from({ length: EARLIER_MONTHS }, (_, i) => shiftMonth(now, -1 - i));
  const months = shown < now ? [shown, ...earlier.filter((m) => m !== shown)] : earlier;
  return [{ value: '', label: 'This month' }, ...months.map((m) => ({ value: m, label: shortMonth(m) }))];
}

/**
 * Sets, changes and removes a limit. `category` ({ id, name }) is null to
 * choose one; `budgets` are those of the current month, `shownMonth` is the
 * month on the page.
 */
export default function BudgetModal({ category, budgets, suggestions, shownMonth, onClose, onSaved }) {
  const { categories } = useData();
  const toast = useToast();
  const [categoryId, setCategoryId] = useState(category ? String(category.id) : '');
  const budget = budgets.find((b) => String(b.category_id) === categoryId) ?? null;
  const [amount, setAmount] = useState(budget ? D(budget.limit).toString() : '');
  const [period, setPeriod] = useState(budget?.period ?? 'month');
  const [from, setFrom] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);

  const name = category?.name ?? categories.find((c) => String(c.id) === categoryId)?.name ?? '';
  const suggestion = budget ? null : suggestions.find((s) => String(s.category_id) === categoryId);
  const average = budget?.average_spent ?? suggestion?.average_spent;

  function change(set) {
    return (value) => {
      set(value);
      setErrors({});
    };
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const errs = {};
    if (!categoryId) errs.category = 'Select a category.';
    if (!D(amount).gt(0)) errs.amount = 'Enter a limit.';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setBusy(true);
    try {
      const limit = round2(D(amount));
      await api.saveBudget(categoryId, { limit: limit.toString(), period, ...(from ? { from_month: from } : {}) });
      toast.success(`${name}: ${formatWholeINR(limit)} ${periodWords(period)}`);
      onSaved();
    } catch (err) {
      setErrors({ submit: err.message });
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await api.deleteBudget(categoryId);
      toast.success('Budget removed');
      onSaved();
    } catch (err) {
      setErrors({ submit: err.message });
      setBusy(false);
    }
  }

  return (
    <Modal isOpen onClose={onClose} title={category ? `Budget · ${name}` : 'Add a budget'} maxWidth="max-w-md">
      <form onSubmit={handleSubmit} className="space-y-4">
        {!category && (
          <div>
            <label className={labelClass}>Category</label>
            <Select
              value={categoryId}
              onChange={(e) => change(setCategoryId)(e.target.value)}
              options={budgetCategoryOptions(categories, new Set(budgets.map((b) => b.category_id)))}
              placeholder="Select category"
            />
            {errors.category && <p className={errorClass}>{errors.category}</p>}
          </div>
        )}

        <div>
          <AmountInput id="budget-limit" label="Limit" value={amount} onChange={change(setAmount)} error={errors.amount} />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            {D(average).gt(0) && <p className="text-xs text-gray-500">You spend {averageWords(average)}</p>}
            {suggestion && (
              <button
                type="button"
                onClick={() => {
                  change(setAmount)(D(suggestion.suggested_limit).toString());
                  setPeriod(suggestion.period);
                }}
                className="rounded-lg bg-accent-light px-3 py-1.5 text-xs font-semibold text-brand hover:bg-accent-light/70 transition-colors"
              >
                Use {formatWholeINR(suggestion.suggested_limit)} {periodWords(suggestion.period)}
              </button>
            )}
          </div>
        </div>

        <div>
          <div className="grid grid-cols-2 gap-2">
            {PERIODS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={period === value}
                onClick={() => change(setPeriod)(value)}
                className={`rounded-xl border py-2.5 text-xs font-semibold transition-colors ${
                  period === value
                    ? 'bg-brand text-white border-brand'
                    : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-gray-400">
            {period === 'year'
              ? `One amount for the year${D(amount).gt(0) ? `, about ${formatWholeINR(rounded(D(amount).div(12)))} a month` : ''}. It starts again from zero each budget year.`
              : 'It starts again from zero each month. Nothing carries over.'}
          </p>
        </div>

        <div>
          <label className={labelClass}>Applies from</label>
          <Select value={from} onChange={(e) => change(setFrom)(e.target.value)} options={fromOptions(shownMonth)} />
        </div>

        {errors.submit && <p className="text-sm text-rose-500">{errors.submit}</p>}

        <div className="flex items-center gap-2 pt-2">
          {budget && (
            <button
              type="button"
              onClick={() => setIsRemoving(true)}
              disabled={busy}
              className="mr-auto rounded-xl px-3 py-2.5 text-sm font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50 transition-colors"
            >
              Remove budget
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-500 hover:bg-gray-50 transition-colors ${budget ? '' : 'flex-1'}`}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className={`rounded-xl bg-brand px-6 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50 transition-colors ${budget ? '' : 'flex-1'}`}
          >
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>

      {isRemoving && (
        <ConfirmDialog
          title="Remove this budget?"
          text={`${name} has no limit from ${shortMonth(currentMonthKey())} on. Earlier months keep theirs, and your transactions stay as they are.`}
          action="Remove"
          cancel="Keep it"
          onConfirm={remove}
          onClose={() => setIsRemoving(false)}
        />
      )}
    </Modal>
  );
}
