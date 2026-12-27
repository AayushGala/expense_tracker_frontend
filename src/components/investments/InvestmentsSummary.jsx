import Card from '../common/Card';
import HideAmountsToggle from '../common/HideAmountsToggle';
import Return from './Return';
import ReturnSwitch from './ReturnSwitch';
import { gainColor, noTotalReturnReason, priceDay, returnLabel, returnOf, signedMoney } from '../../utils/investments';
import { momentLabel } from '../../utils/orders';

const labelClass = 'text-[11px] text-gray-400 uppercase tracking-wider font-semibold';

const holdings = (n) => (n === 1 ? '1 holding' : `${n} holdings`);

/**
 * What everything is worth, what was paid for it, the difference and the
 * return. `total` is from `performance`; `priceDate` is the day of most
 * prices; `refresh` how the last refresh went; `waiting` names those whose
 * first statement has not come, so that units may be missing.
 */
export default function InvestmentsSummary({
  total, mode, onModeChange, priceDate, isStale, refresh, waiting, money, hidden, onToggleHidden,
}) {
  const amountColor = hidden ? 'text-gray-400' : 'text-gray-900';
  const notes = [
    total.unpriced > 0 && `${holdings(total.unpriced)} without a value: not in the current value, the gain and the return.`,
    total.costUnknown > 0 && `It is not known yet what all units of ${holdings(total.costUnknown)} cost. Invested, gain and return are of the others.`,
    ...waiting.map((owner) => `${owner}’s first monthly statement has not come yet, so some holdings may be missing.`),
  ].filter(Boolean);

  return (
    <section aria-label="Total">
      <Card className="overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 pt-5">
          <div className="flex items-center gap-2.5">
            <p className={labelClass}>Current value</p>
            <HideAmountsToggle hidden={hidden} onToggle={onToggleHidden} />
          </div>
          <ReturnSwitch mode={mode} onChange={onModeChange} />
        </div>
        <div className="px-5 pb-5">
          <p className={`text-3xl font-bold tracking-tight tabular-nums md:text-4xl ${amountColor}`}>
            {total.value == null ? 'Not known yet' : money(total.value)}
          </p>
          <p className="mt-1.5 text-xs text-gray-400">
            {priceDate && (
              <span className={isStale ? 'font-semibold text-amber-700' : ''}>
                Prices of {priceDay(priceDate)}{isStale && ', more than 4 days old'}
              </span>
            )}
            {priceDate && refresh && ' · '}
            {refresh && <>Last refreshed: {momentLabel(refresh.at)}{refresh.outcome === 'failed' && ', but no prices came'}</>}
          </p>
        </div>
        <dl className="grid grid-cols-[1.1fr_1.1fr_1fr] divide-x divide-gray-100 border-t border-gray-100 tabular-nums">
          <Figure label="Invested">
            <span className={amountColor}>{total.invested == null ? '–' : money(total.invested)}</span>
          </Figure>
          <Figure label="Gain">
            {total.gain == null
              ? <span className="text-gray-400">–</span>
              : <span className={hidden ? 'text-gray-400' : gainColor(total.gain)}>{hidden ? money(total.gain) : signedMoney(total.gain, money)}</span>}
          </Figure>
          <Figure label={mode === 'xirr' ? 'XIRR, a year' : 'Absolute return'}>
            <TotalReturn total={total} mode={mode} />
          </Figure>
        </dl>
        {notes.length > 0 && (
          <div className="space-y-1 border-t border-gray-100 bg-gray-50/50 px-5 py-3 text-xs text-gray-500">
            {notes.map((note) => <p key={note}>{note}</p>)}
          </div>
        )}
      </Card>
    </section>
  );
}

function Figure({ label, children }) {
  return (
    <div className="px-3 py-3.5 first:pl-5 sm:px-5 sm:py-4">
      <dt className="text-[11px] font-semibold text-gray-400 sm:uppercase sm:tracking-wider">{label}</dt>
      <dd className="mt-1 text-[13px] font-bold sm:text-lg">{children}</dd>
    </div>
  );
}

/** The return of `performance`; of several people their XIRRs, one below the other. */
function TotalReturn({ total, mode }) {
  if (mode === 'xirr' && total.xirrs.length > 0) {
    return total.xirrs.map(({ owner, xirr }) => (
      <span key={owner} className="flex flex-wrap items-baseline gap-x-1.5 text-[13px] leading-5 sm:text-sm">
        <span className="font-medium text-gray-500">{owner}</span>
        <Return percent={xirr} reason={`No ${returnLabel(mode)} can be told for ${owner} yet`} />
      </span>
    ));
  }
  return <Return percent={returnOf(total, mode)} reason={noTotalReturnReason(total, mode)} />;
}
