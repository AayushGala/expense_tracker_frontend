import Card from '../common/Card';
import { formatINR } from '../../utils/formatters';
import {
  formatUnits, formatUSD, holdingGainPercent, noValueReason, priceDay, signedMoney, signedPercent,
} from '../../utils/investments';
import { D } from '../../utils/money';

/** One of the groups, largest holding first, with what it is worth together. */
export default function HoldingsGroup({ group, dollar, priceDate, sourceless, showOwner, money, hidden }) {
  return (
    <section aria-label={group.title}>
      <Card className="overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-2">
          <div>
            <h2 className="text-base font-bold text-gray-900">{group.title}</h2>
            {group.key === 'us' && dollar && !hidden && (
              <p className={`text-xs ${dollar.stale ? 'text-amber-700' : 'text-gray-400'}`}>
                A dollar counted at {formatINR(dollar.rate)}, of {priceDay(dollar.date)}
              </p>
            )}
          </div>
          {group.hasValue && (
            <p className={`text-sm font-bold tabular-nums ${hidden ? 'text-gray-400' : 'text-gray-900'}`}>{money(group.value)}</p>
          )}
        </div>
        <ul className="divide-y divide-gray-50">
          {group.rows.map((holding) => (
            <li key={`${holding.owner}:${holding.isin}`}>
              <HoldingRow
                holding={holding}
                rate={dollar?.rate}
                priceDate={priceDate}
                sourceless={sourceless}
                showOwner={showOwner}
                money={money}
                hidden={hidden}
              />
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

function HoldingRow({ holding: h, rate, priceDate, sourceless, showOwner, money, hidden }) {
  const formatPrice = h.currency === 'USD' ? formatUSD : formatINR;
  // Units and price together would tell the hidden value.
  const units = `${hidden ? '••••' : formatUnits(h.units)} ${D(h.units).eq(1) && !hidden ? 'unit' : 'units'}`;
  const price = h.price != null && !hidden ? `${formatPrice(h.price)} each` : '';
  const symbol = h.symbol !== h.name ? h.symbol : '';
  const ownDate = h.price_date && h.price_date !== priceDate ? `price of ${priceDay(h.price_date)}` : '';
  const reason = noValueReason(h, sourceless);

  return (
    <div className="flex items-start justify-between gap-4 px-5 py-3.5">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-gray-800 break-words">
          {h.name || h.symbol || h.isin}
          {showOwner && <span className="ml-1.5 text-xs font-normal text-gray-400">{h.owner}</span>}
        </p>
        <p className="mt-0.5 text-xs text-gray-400 tabular-nums">
          {[symbol, units, price].filter(Boolean).join(' · ')}
          {ownDate && <span className={h.price_stale ? 'text-amber-700' : ''}> · {ownDate}</span>}
        </p>
      </div>
      <div className="shrink-0 text-right tabular-nums">
        {reason
          ? <p className="text-xs leading-5 text-gray-400">{reason}</p>
          : <p className={`text-sm font-bold ${hidden ? 'text-gray-400' : 'text-gray-900'}`}>{money(h.value)}</p>}
        {h.cost == null && <p className="mt-0.5 text-[11px] text-gray-400">Cost not known yet</p>}
        {h.gain != null && <HoldingGain holding={h} rate={rate} money={money} hidden={hidden} />}
      </div>
    </div>
  );
}

function HoldingGain({ holding: h, rate, money, hidden }) {
  const percent = holdingGainPercent(h, rate);
  const words = [
    !hidden && signedMoney(h.gain, money),
    percent != null && (hidden ? signedPercent(percent) : `(${signedPercent(percent)})`),
  ].filter(Boolean).join(' ');
  const isPart = !D(h.cost_pending_units).isZero();
  return (
    <>
      <p className={`mt-0.5 text-xs font-medium ${D(h.gain).gt(0) ? 'text-accent' : 'text-gray-500'}`}>{words}</p>
      {isPart && (
        <p className="text-[11px] text-gray-400">
          {hidden ? 'for part of the units' : `for ${formatUnits(D(h.units).minus(D(h.cost_pending_units)))} of the units`}
        </p>
      )}
    </>
  );
}
