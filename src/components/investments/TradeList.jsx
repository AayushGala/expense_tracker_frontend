import { useState } from 'react';
import api from '../../api/client';
import LoadingSpinner from '../common/LoadingSpinner';
import { useApiResource } from '../../hooks/useApiResource';
import { formatINR, formatWholeINR } from '../../utils/formatters';
import { formatUnits, formatUSD, gainColor, priceDay, signedMoney, tradeWords } from '../../utils/investments';

const STEP = 10;

/** All of them: the server has everyone's in one list, so a page can have few of one person. */
async function loadTrades(isin, owner) {
  const trades = [];
  for (let page = 1, pages = 1; page <= pages; page += 1) {
    const answer = await api.getSecurityTrades(isin, page);
    trades.push(...answer.results);
    pages = answer.pages;
  }
  return trades.filter((t) => t.owner === owner);
}

/** What `owner` did with a security, newest first. */
export default function TradeList({ isin, owner, hidden }) {
  const [limit, setLimit] = useState(STEP);
  const { data: trades, error, refetch } = useApiResource(() => loadTrades(isin, owner), [isin, owner]);
  const rest = (trades?.length ?? 0) - limit;
  return (
    <section aria-label="Purchases and sales">
      <h3 className="mb-1 text-sm font-bold text-gray-900">
        Purchases and sales
        {trades?.length > 0 && <span className="ml-1.5 text-xs font-medium text-gray-400">{trades.length}</span>}
      </h3>
      {error && (
        <p className="py-3 text-sm text-rose-600">
          {error.message} <button type="button" onClick={refetch} className="font-semibold underline">Try again</button>
        </p>
      )}
      {!trades && !error && <div className="flex justify-center py-6"><LoadingSpinner /></div>}
      {trades?.length === 0 && <p className="py-3 text-sm text-gray-400">None are known.</p>}
      {trades?.length > 0 && (
        <ul className="divide-y divide-gray-100 tabular-nums">
          {trades.slice(0, limit).map((t, i) => <Trade key={i} trade={t} security={isin} hidden={hidden} />)}
        </ul>
      )}
      {rest > 0 && (
        <button
          type="button"
          onClick={() => setLimit((n) => n + STEP * 2)}
          className="mt-2 w-full rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50"
        >
          Show more ({rest})
        </button>
      )}
    </section>
  );
}

function Trade({ trade: t, security, hidden }) {
  const { title, units } = tradeWords(t, security);
  const formatPrice = t.currency === 'USD' ? formatUSD : formatINR;
  const isDollar = t.currency === 'USD' && t.amount != null;
  const amount = t.amount_inr != null ? formatWholeINR(t.amount_inr) : t.amount != null ? formatPrice(t.amount) : '';
  const howMany = units != null && `${formatUnits(units)} units${t.price != null ? ` at ${formatPrice(t.price)}` : ''}`;
  return (
    <li className="py-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 break-words text-sm font-medium text-gray-800">{title}</p>
        {!hidden && amount && <p className="shrink-0 text-sm font-semibold text-gray-900">{amount}</p>}
      </div>
      <div className="mt-0.5 flex items-baseline justify-between gap-3 text-xs text-gray-400">
        <p>{[priceDay(t.date), !hidden && howMany].filter(Boolean).join(' · ')}</p>
        {!hidden && isDollar && t.amount_inr != null && <p className="shrink-0">{formatUSD(t.amount)}</p>}
        {!hidden && t.realised_gain != null && (
          <p className={`shrink-0 ${gainColor(t.realised_gain)}`}>{signedMoney(t.realised_gain, formatWholeINR)} gained</p>
        )}
      </div>
      {t.note && <p className="mt-0.5 break-words text-xs text-gray-400">{t.note}</p>}
    </li>
  );
}
