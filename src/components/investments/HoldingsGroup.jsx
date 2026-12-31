import Card from '../common/Card';
import Return, { Unknown } from './Return';
import SortHeader from './SortHeader';
import { formatINR } from '../../utils/formatters';
import {
  formatQuantity, formatUnits, formatUSD, gainColor, GOLD_NOTE, isGold, noCostReason, noReturnReason, noValueReason, ownerLabel,
  priceDay, returnLabel, returnOf, signedMoney, sortRows,
} from '../../utils/investments';
import { D } from '../../utils/money';

/**
 * The holdings of one of the groups: a table, and on a small screen a list.
 * `hint` says what is missing in it; a press opens its first holding.
 */
export default function HoldingsGroup({ group, dollar, sort, onSort, onOpen, hint, ...shown }) {
  const { mode, hidden } = shown;
  const rows = sortRows(group.total.rows, sort, mode);
  const keyOf = (h) => `${h.owner}:${h.isin}`;
  return (
    <section id={`holdings-${group.key}`} aria-label={group.title} className="scroll-mt-4">
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-5 pt-4 pb-2">
          <h3 className="text-base font-bold text-gray-900">
            {group.title} <span className="ml-1 text-xs font-medium text-gray-400">{rows.length}</span>
          </h3>
          {group.key === 'us' && dollar && !hidden && (
            <p className={`text-xs ${dollar.stale ? 'text-amber-700' : 'text-gray-400'}`}>
              A dollar counted at {formatINR(dollar.rate)}, of {priceDay(dollar.date)}
            </p>
          )}
          {group.key === 'gold' && <p className="text-xs text-gray-400">{GOLD_NOTE}</p>}
          {hint && (
            <button type="button" onClick={() => onOpen(rows[0])} className="w-full pt-1 text-left text-xs font-medium text-amber-700 hover:underline">
              {hint}
            </button>
          )}
        </div>

        <table className="hidden w-full table-fixed tabular-nums lg:table">
          <thead>
            <tr className="border-b border-gray-100 text-right">
              <SortHeader className="pl-5 pr-3 text-left">Name</SortHeader>
              <SortHeader className="w-[11%] px-3">{group.key === 'gold' ? 'Weight' : 'Units'}</SortHeader>
              <SortHeader className="w-[15%] px-3">Invested</SortHeader>
              <SortHeader className="w-[16%] px-3" sortKey="value" sort={sort} onSort={onSort}>Current value</SortHeader>
              <SortHeader className="w-[15%] px-3" sortKey="gain" sort={sort} onSort={onSort}>Gain</SortHeader>
              <SortHeader className="w-[13%] pl-3 pr-5" sortKey="return" sort={sort} onSort={onSort}>{returnLabel(mode)}</SortHeader>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {rows.map((h) => <HoldingRow key={keyOf(h)} holding={h} onOpen={onOpen} {...shown} />)}
          </tbody>
        </table>

        <ul className="divide-y divide-gray-50 border-t border-gray-50 tabular-nums lg:hidden">
          {rows.map((h) => <HoldingItem key={keyOf(h)} holding={h} onOpen={onOpen} {...shown} />)}
        </ul>
      </Card>
    </section>
  );
}

/** "for 40 of 47 units": the part of a holding that has a cost; '' when all has, or none. */
function costPart(h, hidden) {
  if (!h.cost_pending || noCostReason(h)) return '';
  return hidden ? 'for part of the units' : `for ${formatUnits(D(h.units).minus(D(h.cost_pending_units)))} of ${formatUnits(h.units)} units`;
}

const Name = ({ holding: h, showOwner, className = '' }) => (
  // The press reaches the row, which opens the details.
  <button type="button" className={`text-left font-semibold text-gray-800 ${className}`}>
    {h.name || h.symbol || h.isin}
    {showOwner && <span className="ml-1.5 text-xs font-normal text-gray-400">{ownerLabel(h.owner)}</span>}
  </button>
);

/** What a gram of gold is worth; '' for anything else, and while it is not known or hidden. */
const gramPrice = (h, hidden) => (isGold(h) && h.price != null && !hidden ? `${formatINR(h.price)} a gram` : '');

const ownPriceDay = (h, priceDate) => (h.price_date && h.price_date !== priceDate ? `price of ${priceDay(h.price_date)}` : '');

function HoldingRow({ holding: h, onOpen, mode, priceDate, sourceless, showOwner, money, hidden }) {
  const amountColor = hidden ? 'text-gray-400' : 'text-gray-900';
  const symbol = gramPrice(h, hidden) || (h.symbol !== h.name ? h.symbol : '');
  const day = ownPriceDay(h, priceDate);
  const noValue = noValueReason(h, sourceless);
  const noCost = noCostReason(h);
  const part = costPart(h, hidden);
  return (
    <tr onClick={() => onOpen(h)} className="cursor-pointer text-right align-top text-sm transition-colors hover:bg-gray-50/80">
      <td className="py-3 pl-5 pr-3 text-left">
        <Name holding={h} showOwner={showOwner} className="break-words" />
        {(symbol || day) && (
          <p className="text-xs text-gray-400">
            {symbol}{symbol && day && ' · '}{day && <span className={h.price_stale ? 'text-amber-700' : ''}>{day}</span>}
          </p>
        )}
      </td>
      <td className="px-3 py-3 text-gray-600">{hidden ? '••••' : formatQuantity(h)}</td>
      <td className="px-3 py-3 text-gray-600">
        {noCost ? <Unknown reason={noCost} /> : money(h.invested)}
        {part && <p className="text-[11px] text-amber-700">{part}</p>}
      </td>
      <td className="px-3 py-3">
        {noValue
          ? <span className="text-xs text-gray-400">{noValue}</span>
          : <span className={`font-bold ${amountColor}`}>{money(h.value)}</span>}
        {h.currency === 'USD' && h.value_in_currency != null && !hidden && (
          <p className="text-xs text-gray-400">{formatUSD(h.value_in_currency)}</p>
        )}
      </td>
      <td className="px-3 py-3"><Gain holding={h} reason={noValue || noCost} money={money} hidden={hidden} /></td>
      <td className="py-3 pl-3 pr-5 font-semibold">
        <Return percent={returnOf(h, mode)} reason={noReturnReason(h, mode, sourceless)} />
      </td>
    </tr>
  );
}

function Gain({ holding: h, reason, money, hidden }) {
  if (h.gain == null) return <Unknown reason={reason} />;
  if (hidden) return <span className="text-gray-400">{money(h.gain)}</span>;
  return <span className={`font-medium ${gainColor(h.gain)}`}>{signedMoney(h.gain, money)}</span>;
}

function HoldingItem({ holding: h, onOpen, mode, priceDate, sourceless, showOwner, money, hidden }) {
  const noValue = noValueReason(h, sourceless);
  const noCost = noCostReason(h);
  const day = h.price_stale ? ownPriceDay(h, priceDate) : '';
  const part = costPart(h, hidden);
  const price = gramPrice(h, hidden);
  return (
    <li onClick={() => onOpen(h)} className="cursor-pointer px-5 py-3 transition-colors hover:bg-gray-50/80">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <Name holding={h} showOwner={showOwner} className="min-w-0 truncate" />
        {noValue
          ? <span className="shrink-0 text-xs text-gray-400">{noValue}</span>
          : <span className={`shrink-0 font-bold ${hidden ? 'text-gray-400' : 'text-gray-900'}`}>{money(h.value)}</span>}
      </div>
      <div className="mt-1 flex items-baseline justify-between gap-3 text-xs">
        <span className="text-gray-400">{noCost ? 'Cost not known yet' : `Invested ${money(h.invested)}`}</span>
        <span className="flex shrink-0 items-baseline gap-2">
          {h.gain != null && !hidden && <Gain holding={h} money={money} />}
          <span className="font-bold"><Return percent={returnOf(h, mode)} reason={noReturnReason(h, mode, sourceless)} /></span>
        </span>
      </div>
      {isGold(h) && !hidden && (
        <p className="mt-0.5 text-xs text-gray-400">{formatQuantity(h)}{price && ` · ${price}`}</p>
      )}
      {(part || day) && <p className="mt-0.5 text-[11px] text-amber-700">{[part && `Cost known ${part}`, day].filter(Boolean).join(' · ')}</p>}
    </li>
  );
}
