import Facts from './Facts';
import Return from './Return';
import TradeList from './TradeList';
import { formatINR } from '../../utils/formatters';
import {
  daysHeld, formatUnits, formatUSD, gainColor, noCostReason, noReturnReason, noValueReason, priceDay, signedMoney,
} from '../../utils/investments';
import { D } from '../../utils/money';

/** Below this many days a yearly return says little. */
const SHORT = 30;

/** Everything about one holding, and its purchases and sales. */
export default function HoldingDetail({ holding: h, sourceless, money, hidden }) {
  const isDollar = h.currency === 'USD';
  const formatPrice = isDollar ? formatUSD : formatINR;
  const secret = (text) => (hidden ? '••••' : text);
  const noValue = noValueReason(h, sourceless);
  const noCost = noCostReason(h);
  const days = h.first_bought && daysHeld(h.first_bought);
  const gain = (amount) => (hidden
    ? <span className="text-gray-400">{money(amount)}</span>
    : <span className={gainColor(amount)}>{signedMoney(amount, money)}</span>);
  const result = (mode) => <Return percent={mode === 'xirr' ? h.xirr : h.absolute_return} reason={noReturnReason(h, mode, sourceless)} />;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs text-gray-400">
          {[h.owner, h.symbol !== h.name && h.symbol, h.isin.startsWith('US:') ? 'US stock' : h.isin].filter(Boolean).join(' · ')}
        </p>
        <p className={`mt-1 text-2xl font-bold tabular-nums ${hidden || noValue ? 'text-gray-400' : 'text-gray-900'}`}>
          {noValue || money(h.value)}
        </p>
        {isDollar && h.value_in_currency != null && !hidden && (
          <p className="text-xs text-gray-400 tabular-nums">{formatUSD(h.value_in_currency)}</p>
        )}
      </div>

      <Facts
        facts={[
          ['Invested', noCost ? '–' : money(h.invested), noCost || (h.cost_pending && 'Some units have no known cost yet')],
          ['Gain', h.gain == null ? '–' : gain(h.gain)],
          ['XIRR, a year', result('xirr'), h.xirr != null && days != null && days < SHORT && `Held for ${days} ${days === 1 ? 'day' : 'days'} only, so it says little`],
          ['Absolute return', result('absolute')],
          ['Units', secret(formatUnits(h.units)), !D(h.cost_pending_units).isZero() && !hidden && `${formatUnits(h.cost_pending_units)} without a known cost`],
          ['Average price', h.average_price == null ? '–' : secret(formatPrice(h.average_price))],
          [
            'Current price', h.price == null ? '–' : secret(formatPrice(h.price)),
            h.price_date && (h.price_stale
              ? <span className="font-semibold text-amber-700">of {priceDay(h.price_date)}, more than 4 days old</span>
              : `of ${priceDay(h.price_date)}`),
          ],
          ['First bought', h.first_bought ? priceDay(h.first_bought) : '–', h.first_bought && 'of what is held now'],
          h.realised_gain != null && ['Realised so far', gain(h.realised_gain), 'from the units already sold'],
        ].filter(Boolean)}
      />

      <TradeList key={`${h.owner}:${h.isin}`} isin={h.isin} owner={h.owner} hidden={hidden} />
    </div>
  );
}
