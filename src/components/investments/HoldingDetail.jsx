import Facts from './Facts';
import GoldPurchases from './GoldPurchases';
import Return from './Return';
import TradeList from './TradeList';
import { formatINR } from '../../utils/formatters';
import {
  daysHeld, formatQuantity, formatUnits, formatUSD, gainColor, GOLD_NOTE, isGold, noCostReason, noReturnReason, noValueReason,
  ownerLabel, priceDay, returnOf, signedMoney,
} from '../../utils/investments';
import { D } from '../../utils/money';

/** Below this many days a yearly return says little. */
const SHORT = 30;

/**
 * Everything about one holding, and its purchases and sales. Those of gold are
 * entered here: `onAddGold` asks for one, `onChanged` tells that one is gone,
 * and a new `version` reads them again.
 */
export default function HoldingDetail({ holding: h, mode, version, sourceless, money, hidden, onAddGold, onChanged }) {
  const isDollar = h.currency === 'USD';
  const formatPrice = isDollar ? formatUSD : formatINR;
  const secret = (text) => (hidden ? '••••' : text);
  const noValue = noValueReason(h, sourceless);
  const noCost = noCostReason(h);
  const days = h.first_bought && daysHeld(h.first_bought);
  const gain = (amount) => (hidden
    ? <span className="text-gray-400">{money(amount)}</span>
    : <span className={gainColor(amount)}>{signedMoney(amount, money)}</span>);
  const result = (way) => <Return percent={returnOf(h, way)} reason={noReturnReason(h, way, sourceless)} />;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs text-gray-400">
          {[ownerLabel(h.owner), h.symbol !== h.name && h.symbol, h.isin.startsWith('US:') ? 'US stock' : !isGold(h) && h.isin].filter(Boolean).join(' · ')}
        </p>
        <p className={`mt-1 text-2xl font-bold tabular-nums ${hidden || noValue ? 'text-gray-400' : 'text-gray-900'}`}>
          {noValue || money(h.value)}
        </p>
        {isDollar && h.value_in_currency != null && !hidden && (
          <p className="text-xs text-gray-400 tabular-nums">{formatUSD(h.value_in_currency)}</p>
        )}
        {isGold(h) && <p className="text-xs text-gray-400">{GOLD_NOTE}</p>}
      </div>

      <Facts
        facts={[
          ['Invested', noCost ? '–' : money(h.invested), noCost || (h.cost_pending && 'Some units have no known cost yet')],
          ['Gain', h.gain == null ? '–' : gain(h.gain)],
          ['XIRR, a year', result('xirr'), h.xirr != null && days != null && days < SHORT && `Held for ${days} ${days === 1 ? 'day' : 'days'} only, so it says little`],
          ['Absolute return', result('absolute')],
          [isGold(h) ? 'Weight' : 'Units', secret(formatQuantity(h)), !D(h.cost_pending_units).isZero() && !hidden && `${formatUnits(h.cost_pending_units)} without a known cost`],
          [isGold(h) ? 'Average price, a gram' : 'Average price', h.average_price == null ? '–' : secret(formatPrice(h.average_price))],
          [
            isGold(h) ? 'Current price, a gram' : 'Current price', h.price == null ? '–' : secret(formatPrice(h.price)),
            h.price_date && (h.price_stale
              ? <span className="font-semibold text-amber-700">of {priceDay(h.price_date)}, more than 4 days old</span>
              : `of ${priceDay(h.price_date)}`),
          ],
          ['First bought', h.first_bought ? priceDay(h.first_bought) : '–', h.first_bought && 'of what is held now'],
          h.realised_gain != null && ['Realised so far', gain(h.realised_gain), 'from the units already sold'],
        ].filter(Boolean)}
      />

      {isGold(h)
        ? <GoldPurchases mode={mode} version={version} money={money} hidden={hidden} onAdd={onAddGold} onChanged={onChanged} />
        : <TradeList key={`${h.owner}:${h.isin}`} isin={h.isin} owner={h.owner} hidden={hidden} />}
    </div>
  );
}
