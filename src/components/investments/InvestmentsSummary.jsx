import Card from '../common/Card';
import HideAmountsToggle from '../common/HideAmountsToggle';
import { percentWords } from '../../utils/budgets';
import { priceDay, signedMoney, signedPercent } from '../../utils/investments';
import { momentLabel } from '../../utils/orders';

const labelClass = 'text-[11px] text-gray-400 mb-1.5 uppercase tracking-wider font-semibold';

/** How much of the value the money put in and the gain are about; '' when it is all of it. */
function costWords({ hasCost, isAllKnown, knownPercent }) {
  if (isAllKnown) return '';
  if (!hasCost) return 'What was paid for these holdings is not known yet, so there is no gain to show.';
  return `The cost is known for ${percentWords(knownPercent)} of the holdings. Money put in and gain are for that part only.`;
}

const unpricedWords = (n) => (n === 1 ? '1 holding has no value and is not counted.' : `${n} holdings have no value and are not counted.`);

/**
 * What everything is worth, what was paid for it and the difference.
 * `priceDate` is the day of most prices; `refresh` how the last refresh went; `incomplete` names those whose first
 * statement has not come, so that units may be missing.
 */
export default function InvestmentsSummary({ totals, priceDate, isStale, refresh, incomplete, money, hidden, onToggleHidden }) {
  const { value, cost, gain, gainPercent, hasValue, hasCost, unpriced } = totals;
  const amountColor = hidden ? 'text-gray-400' : 'text-gray-900';
  const notes = [
    hasValue && costWords(totals),
    unpriced > 0 && unpricedWords(unpriced),
    ...incomplete.map((owner) => `${owner}’s first monthly statement has not come yet, so some holdings may be missing.`),
  ].filter(Boolean);

  return (
    <section aria-label="Total">
      <Card className="p-0 overflow-hidden">
        <div className="grid grid-cols-2 md:grid-cols-3 md:divide-x divide-gray-100">
          <div className="col-span-2 p-5 md:col-span-1">
            <div className="flex items-center justify-between">
              <p className={labelClass}>Current value</p>
              <HideAmountsToggle hidden={hidden} onToggle={onToggleHidden} />
            </div>
            <p className={`text-2xl font-bold tabular-nums ${amountColor}`}>{hasValue ? money(value) : 'Not known yet'}</p>
            {priceDate && (
              <p className={`mt-1 text-xs ${isStale ? 'font-semibold text-amber-700' : 'text-gray-400'}`}>
                Prices of {priceDay(priceDate)}{isStale && ', more than 4 days old'}
              </p>
            )}
            {refresh && (
              <p className="mt-0.5 text-xs text-gray-400">
                Last refreshed: {momentLabel(refresh.at)}{refresh.outcome === 'failed' && ', but no prices came'}
              </p>
            )}
          </div>
          <div className="border-t border-gray-100 p-5 md:border-t-0">
            <p className={labelClass}>Money put in</p>
            {hasCost
              ? <p className={`text-lg font-bold tabular-nums md:text-xl ${amountColor}`}>{money(cost)}</p>
              : <p className="text-sm text-gray-400">Not known yet</p>}
          </div>
          <div className="border-t border-l border-gray-100 p-5 md:border-t-0">
            <p className={labelClass}>Gain</p>
            {hasCost ? (
              <>
                <p className={`text-lg font-bold tabular-nums md:text-xl ${hidden ? 'text-gray-400' : gain.gt(0) ? 'text-accent' : 'text-gray-900'}`}>
                  {hidden ? money(gain) : signedMoney(gain, money)}
                </p>
                {gainPercent != null && <p className="mt-0.5 text-xs text-gray-500 tabular-nums">{signedPercent(gainPercent)}</p>}
              </>
            ) : <p className="text-sm text-gray-400">Not known yet</p>}
          </div>
        </div>
        {notes.length > 0 && (
          <div className="space-y-1 border-t border-gray-100 bg-gray-50/50 px-5 py-3 text-xs text-gray-500">
            {notes.map((note) => <p key={note}>{note}</p>)}
          </div>
        )}
      </Card>
    </section>
  );
}
