import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../api/client';
import Card from '../components/common/Card';
import Dropdown from '../components/common/Dropdown';
import EmptyState from '../components/common/EmptyState';
import HideAmountsToggle from '../components/common/HideAmountsToggle';
import LoadingSpinner from '../components/common/LoadingSpinner';
import Modal from '../components/common/Modal';
import Facts from '../components/investments/Facts';
import Return, { Unknown } from '../components/investments/Return';
import ReturnSwitch from '../components/investments/ReturnSwitch';
import SortHeader from '../components/investments/SortHeader';
import TradeList from '../components/investments/TradeList';
import { useApiResource } from '../hooks/useApiResource';
import { useHideAmounts } from '../hooks/useHideAmounts';
import { useReturnMode } from '../hooks/useReturnMode';
import { formatWholeINR, MASKED_AMOUNT } from '../utils/formatters';
import {
  formatUnits, fullDay, gainColor, nextSort, noSoldReturnReason, returnLabel, returnOf, signedMoney, soldOf, sortRows,
} from '../utils/investments';

const NOT_ALL_KNOWN = 'Not all of its purchases and sales are known';

/** What is no longer held, and what came of it: apart from the returns of what is held. */
export default function SoldHoldingsPage() {
  const [hidden, toggleHidden] = useHideAmounts();
  const money = (v) => (hidden ? MASKED_AMOUNT : formatWholeINR(v));
  const [mode, setMode] = useReturnMode();
  const [sort, setSort] = useState({ key: 'last_sold', isAscending: false });
  const [opened, setOpened] = useState(null);
  const [params, setParams] = useSearchParams();
  const { data, error } = useApiResource(() => api.getSoldHoldings(), []);

  const sellers = useMemo(() => (data?.owners ?? []).filter((o) => o.sold.length > 0), [data]);
  const picked = params.get('owner') ?? '';
  const owner = sellers.length > 1 && sellers.some((o) => o.owner === picked) ? picked : '';
  const sold = useMemo(() => soldOf(sellers, owner), [sellers, owner]);
  const rows = sortRows(sold.rows, sort, mode);
  const shown = { mode, showOwner: sellers.length > 1 && !owner, money, hidden, onOpen: setOpened };
  const onSort = (key) => setSort(nextSort(sort, key));
  const column = (sortKey) => ({ sortKey, sort, onSort });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link to={{ pathname: '/investments', search: picked && `?owner=${encodeURIComponent(picked)}` }} className="text-sm text-gray-400 transition-colors hover:text-gray-600">
            <span aria-hidden="true">←</span> Investments
          </Link>
          <h1 className="mt-1 hidden text-2xl font-bold text-gray-900 md:block">Sold holdings</h1>
          <p className="mt-1 text-sm text-gray-400">What you no longer hold, and what came of it.</p>
        </div>
        {sellers.length > 1 && (
          <Dropdown
            value={owner}
            onChange={(next) => setParams(next ? { owner: next } : {}, { replace: true })}
            options={[{ value: '', label: 'Combined' }, ...sellers.map((o) => ({ value: o.owner, label: o.owner }))]}
            className="min-w-[130px]"
          />
        )}
      </div>

      {error && <Card className="px-5 py-4 text-sm text-rose-600">{error.message}</Card>}
      {!data && !error && <div className="flex justify-center py-16"><LoadingSpinner size="h-8 w-8" /></div>}
      {data && rows.length === 0 && (
        <Card><EmptyState message="Nothing was sold yet" description="What you sell all units of appears here." className="!py-10" /></Card>
      )}

      {rows.length > 0 && (
        <>
          <section aria-label="Total">
            <Card className="overflow-hidden">
              <div className="flex items-start justify-between gap-3 px-5 pt-5">
                <div className="flex items-center gap-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Realised gain</p>
                  <HideAmountsToggle hidden={hidden} onToggle={toggleHidden} />
                </div>
                <ReturnSwitch mode={mode} onChange={setMode} />
              </div>
              <p className={`px-5 pb-5 text-3xl font-bold tracking-tight tabular-nums ${hidden ? 'text-gray-400' : gainColor(sold.realisedGain)}`}>
                {hidden ? money(sold.realisedGain) : signedMoney(sold.realisedGain, money)}
              </p>
              <dl className="grid grid-cols-2 divide-x divide-gray-100 border-t border-gray-100 tabular-nums">
                {[['Invested', sold.invested], ['Proceeds', sold.proceeds]].map(([label, amount]) => (
                  <div key={label} className="px-5 py-3.5">
                    <dt className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">{label}</dt>
                    <dd className={`mt-1 text-lg font-bold ${hidden ? 'text-gray-400' : 'text-gray-900'}`}>{money(amount)}</dd>
                  </div>
                ))}
              </dl>
              {sold.unknown > 0 && (
                <p className="border-t border-gray-100 bg-gray-50/50 px-5 py-3 text-xs text-gray-500">
                  Without {sold.unknown === 1 ? '1 holding' : `${sold.unknown} holdings`} of which not all purchases and sales are known.
                </p>
              )}
            </Card>
          </section>

          <section aria-label="Sold holdings">
            <Card className="overflow-hidden">
              <table className="hidden w-full table-fixed tabular-nums lg:table">
                <thead>
                  <tr className="border-b border-gray-100 text-right">
                    <SortHeader className="pl-5 pr-3 text-left">Name</SortHeader>
                    <SortHeader className="w-[21%] px-3" {...column('last_sold')}>Bought – sold</SortHeader>
                    <SortHeader className="w-[13%] px-3" {...column('invested')}>Invested</SortHeader>
                    <SortHeader className="w-[13%] px-3" {...column('proceeds')}>Proceeds</SortHeader>
                    <SortHeader className="w-[15%] px-3" {...column('realised_gain')}>Realised gain</SortHeader>
                    <SortHeader className="w-[11%] pl-3 pr-5" {...column('return')}>{returnLabel(mode)}</SortHeader>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {rows.map((s) => <SoldRow key={`${s.owner}:${s.isin}`} sold={s} {...shown} />)}
                </tbody>
              </table>
              <ul className="divide-y divide-gray-50 tabular-nums lg:hidden">
                {rows.map((s) => <SoldItem key={`${s.owner}:${s.isin}`} sold={s} {...shown} />)}
              </ul>
            </Card>
          </section>
        </>
      )}

      <Modal isOpen={opened !== null} onClose={() => setOpened(null)} title={opened?.name}>
        {opened && <SoldDetail sold={opened} money={money} hidden={hidden} />}
      </Modal>
    </div>
  );
}

const when = (s) => `${s.first_bought ? fullDay(s.first_bought) : 'Not known'} – ${fullDay(s.last_sold)}`;

const Name = ({ sold: s, showOwner, className = '' }) => (
  // The press reaches the row, which opens the details.
  <button type="button" className={`text-left font-semibold text-gray-800 ${className}`}>
    {s.name}
    {showOwner && <span className="ml-1.5 text-xs font-normal text-gray-400">{s.owner}</span>}
  </button>
);

function RealisedGain({ sold: s, money, hidden }) {
  if (s.realised_gain == null) return <Unknown reason={NOT_ALL_KNOWN} />;
  if (hidden) return <span className="text-gray-400">{money(s.realised_gain)}</span>;
  return <span className={gainColor(s.realised_gain)}>{signedMoney(s.realised_gain, money)}</span>;
}

const SoldReturn = ({ sold: s, mode }) => <Return percent={returnOf(s, mode)} reason={noSoldReturnReason(s, mode)} />;

function SoldRow({ sold: s, mode, showOwner, money, hidden, onOpen }) {
  const amount = (v) => (v == null ? <Unknown reason={NOT_ALL_KNOWN} /> : money(v));
  return (
    <tr onClick={() => onOpen(s)} className="cursor-pointer text-right align-top text-sm text-gray-600 transition-colors hover:bg-gray-50/80">
      <td className="py-3 pl-5 pr-3 text-left">
        <Name sold={s} showOwner={showOwner} className="break-words" />
        {s.symbol && s.symbol !== s.name && <p className="text-xs text-gray-400">{s.symbol}</p>}
      </td>
      <td className="px-3 py-3 text-xs leading-5 text-gray-500">{when(s)}</td>
      <td className="px-3 py-3">{amount(s.invested)}</td>
      <td className="px-3 py-3">{amount(s.proceeds)}</td>
      <td className="px-3 py-3 font-bold"><RealisedGain sold={s} money={money} hidden={hidden} /></td>
      <td className="py-3 pl-3 pr-5 font-semibold"><SoldReturn sold={s} mode={mode} /></td>
    </tr>
  );
}

function SoldItem({ sold: s, mode, showOwner, money, hidden, onOpen }) {
  return (
    <li onClick={() => onOpen(s)} className="cursor-pointer px-5 py-3 transition-colors hover:bg-gray-50/80">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <Name sold={s} showOwner={showOwner} className="min-w-0 truncate" />
        <span className="shrink-0 font-bold"><RealisedGain sold={s} money={money} hidden={hidden} /></span>
      </div>
      <div className="mt-1 flex items-baseline justify-between gap-3 text-xs">
        <span className="text-gray-400">{when(s)}</span>
        <span className="shrink-0 font-bold"><SoldReturn sold={s} mode={mode} /></span>
      </div>
    </li>
  );
}

function SoldDetail({ sold: s, money, hidden }) {
  const amount = (v) => (v == null ? '–' : money(v));
  return (
    <div className="space-y-5">
      <p className="text-xs text-gray-400">{[s.owner, s.symbol !== s.name && s.symbol, 'No longer held'].filter(Boolean).join(' · ')}</p>
      <Facts
        facts={[
          ['Realised gain', <RealisedGain sold={s} money={money} hidden={hidden} />],
          ['Units sold', hidden ? '••••' : formatUnits(s.units_bought)],
          ['Invested', amount(s.invested)],
          ['Proceeds', amount(s.proceeds)],
          ['XIRR, a year', <SoldReturn sold={s} mode="xirr" />],
          ['Absolute return', <SoldReturn sold={s} mode="absolute" />],
          ['First bought', s.first_bought ? fullDay(s.first_bought) : 'Not known'],
          ['Last sold', fullDay(s.last_sold)],
        ]}
      />
      <TradeList isin={s.isin} owner={s.owner} hidden={hidden} />
    </div>
  );
}
