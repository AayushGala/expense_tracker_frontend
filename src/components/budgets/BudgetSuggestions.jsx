import { useState } from 'react';
import api from '../../api/client';
import { useToast } from '../../context/ToastContext';
import Card from '../common/Card';
import AmountInput from '../forms/AmountInput';
import { averageWords, periodWords, suggestionLines, suggestionProblems } from '../../utils/budgets';
import { formatWholeINR } from '../../utils/formatters';
import { errorClass } from '../../utils/formStyles';
import { D, round2 } from '../../utils/money';

/** The first limits, chosen from what is usually spent. `data` is GET /api/budgets/suggestions. */
export default function BudgetSuggestions({ data, onSaved }) {
  const toast = useToast();
  const [lines, setLines] = useState(() => suggestionLines(data.suggestions));
  const [busy, setBusy] = useState(false);
  const on = lines.filter((l) => l.isOn);
  const problems = suggestionProblems(lines);

  function change(id, values) {
    setLines((all) => all.map((l) => (l.suggestion.category_id === id ? { ...l, problem: '', ...values } : l)));
  }

  // One after the other, parents first. What is refused stays, with the reason
  // beside it, unless something was saved: then the page shows the budgets.
  async function save() {
    setBusy(true);
    const refused = [];
    for (const { suggestion, amount } of on) {
      try {
        await api.saveBudget(suggestion.category_id, { limit: round2(D(amount)).toString(), period: suggestion.period });
      } catch (err) {
        refused.push(suggestion.name);
        change(suggestion.category_id, { problem: err.message });
      }
    }
    const saved = on.length - refused.length;
    if (refused.length > 0) toast.error(`Not saved: ${refused.join(', ')}`);
    if (saved > 0) {
      toast.success(saved === 1 ? '1 budget saved' : `${saved} budgets saved`);
      onSaved();
    } else {
      setBusy(false);
    }
  }

  return (
    <Card className="p-5">
      <h2 className="text-base font-bold text-gray-900">Suggested limits</h2>
      <p className="mt-1 text-sm text-gray-400">
        Each limit starts from what you usually spend. Tick what you want to watch and change what does not fit.
      </p>
      <ul className="mt-3 divide-y divide-gray-100">
        {lines.map(({ suggestion: s, isUnderParent, isOn, amount, problem }) => {
          const sentence = problems[s.category_id] ?? problem;
          return (
            <li key={s.category_id} className={`py-2.5 ${isUnderParent ? 'pl-8' : ''}`}>
              <div className="flex min-h-[42px] flex-wrap items-center gap-x-3 gap-y-2 sm:flex-nowrap">
                <label className={`flex min-w-0 cursor-pointer items-center gap-3 ${isOn ? 'basis-full sm:flex-1' : 'flex-1'}`}>
                  <input
                    type="checkbox"
                    checked={isOn}
                    onChange={(e) => change(s.category_id, { isOn: e.target.checked })}
                    className="h-4 w-4 shrink-0 accent-brand"
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold text-gray-800">{s.name}</span>
                    <span className="block text-[11px] text-gray-400">
                      {/* A monthly average of a yearly bill helps nobody. */}
                      {s.period === 'year'
                        ? `Spent on in ${s.active_months} of the last ${data.history_months} months`
                        : `You spend ${averageWords(s.average_spent)}`}
                    </span>
                  </span>
                </label>
                {isOn ? (
                  <div className="ml-7 w-36 shrink-0 sm:ml-0" title={`Limit for ${s.name}`}>
                    <AmountInput
                      id={`limit-${s.category_id}`}
                      label=""
                      variant="compact"
                      value={amount}
                      onChange={(value) => change(s.category_id, { amount: value })}
                    />
                  </div>
                ) : (
                  <span className="shrink-0 text-sm tabular-nums text-gray-400">{formatWholeINR(s.suggested_limit)}</span>
                )}
                <span className="w-14 shrink-0 text-xs text-gray-400">{periodWords(s.period)}</span>
              </div>
              {sentence && <p className={errorClass}>{sentence}</p>}
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={save}
        disabled={busy || on.length === 0 || Object.keys(problems).length > 0}
        className="mt-3 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50 transition-colors"
      >
        {busy ? 'Saving…' : { 0: 'Save budgets', 1: 'Save 1 budget' }[on.length] ?? `Save ${on.length} budgets`}
      </button>
    </Card>
  );
}
