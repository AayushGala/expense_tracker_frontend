import { meter } from '../../utils/budgets';

const FILL = { ok: 'bg-accent', near: 'bg-amber-400', over: 'bg-rose-500' };

/**
 * How much of a limit is used. The tick is where an even spending would be
 * today. Over the limit the whole bar is what was spent, cut where the limit
 * was. The words beside it say the same, so it is hidden from screen readers.
 */
export default function BudgetBar({ percentUsed, level, pace, className = 'h-2' }) {
  const { filled, limitAt, paceAt } = meter(percentUsed, pace);
  return (
    <div aria-hidden="true" className={`relative rounded-full bg-gray-100 ${className}`}>
      <div className={`h-full rounded-full ${FILL[level]}`} style={{ width: `${filled}%` }} />
      {limitAt != null && (
        <div className="absolute inset-y-0 left-0 rounded-l-full border-r-2 border-white bg-white/50" style={{ width: `${limitAt}%` }} />
      )}
      {paceAt != null && (
        <div className="absolute -inset-y-0.5 w-0.5 bg-gray-500 ring-1 ring-white" style={{ left: `min(${paceAt}%, 100% - 2px)` }} />
      )}
    </div>
  );
}
