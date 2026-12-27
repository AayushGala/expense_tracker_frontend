import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../api/client';
import Card from '../components/common/Card';
import Dropdown from '../components/common/Dropdown';
import EmptyState from '../components/common/EmptyState';
import LoadingSpinner from '../components/common/LoadingSpinner';
import Modal from '../components/common/Modal';
import CategoryCards from '../components/investments/CategoryCards';
import HoldingDetail from '../components/investments/HoldingDetail';
import HoldingsGroup from '../components/investments/HoldingsGroup';
import InvestmentsSummary from '../components/investments/InvestmentsSummary';
import NeedsAttention from '../components/investments/NeedsAttention';
import ValueChart from '../components/investments/ValueChart';
import { useToast } from '../context/ToastContext';
import { useApiResource } from '../hooks/useApiResource';
import { useHideAmounts } from '../hooks/useHideAmounts';
import { useReturnMode } from '../hooks/useReturnMode';
import { formatWholeINR, MASKED_AMOUNT } from '../utils/formatters';
import {
  attention, commonPriceDate, GROUPS, holdingsOf, nextSort, performance, returnLabel, signedMoney, soldOf, valueHistory,
} from '../utils/investments';

export default function InvestmentsPage() {
  const toast = useToast();
  const [hidden, toggleHidden] = useHideAmounts();
  const money = (v) => (hidden ? MASKED_AMOUNT : formatWholeINR(v));
  const [version, setVersion] = useState(0);
  const [mode, setMode] = useReturnMode();
  const [sort, setSort] = useState({ key: 'value', isAscending: false });
  const [opened, setOpened] = useState(null); // { owner, isin }
  const [params, setParams] = useSearchParams();
  const pickedOwner = params.get('owner') ?? '';
  const [isRefreshing, setIsRefreshing] = useState(false);

  const { data, error } = useApiResource(() => api.getHoldings(), [version]);
  const { data: history } = useApiResource(() => api.getValuations(), [version]);
  const { data: sales } = useApiResource(() => api.getSoldHoldings(), [version]);
  const { data: checks, error: checksError } = useApiResource(() => api.getInvestmentChecks(), [version]);

  const holders = useMemo(() => (data?.owners ?? []).filter((o) => o.holdings.length > 0), [data]);
  // Someone who was picked and has sold everything is no choice any more.
  const owner = holders.length > 1 && holders.some((o) => o.owner === pickedOwner) ? pickedOwner : '';
  const shown = useMemo(() => holders.filter((o) => !owner || o.owner === owner), [holders, owner]);
  const holdings = useMemo(() => holdingsOf(shown), [shown]);
  // Of one person their own figures; of the household those the server has for all.
  const whole = shown.length === 1 ? shown[0] : data?.all;
  const total = useMemo(() => performance(whole, holdings), [whole, holdings]);
  const groups = useMemo(
    () => GROUPS.map((group) => ({ ...group, total: performance(whole, holdings, group) })).filter((group) => group.total),
    [whole, holdings],
  );
  const found = useMemo(() => attention(checks, holdingsOf(holders)), [checks, holders]);
  const points = useMemo(() => valueHistory(history?.owners ?? [], owner), [history, owner]);
  const sold = useMemo(() => soldOf(sales?.owners ?? [], owner), [sales, owner]);
  const openHolding = opened && holdings.find((h) => h.owner === opened.owner && h.isin === opened.isin);

  const dollar = data?.usd_inr;
  const priceDate = commonPriceDate(holdings);
  const sourceless = new Set(found.symbols.map((s) => s.isin));
  // US stocks are in no statement, so they do not wait for one.
  const waiting = shown
    .filter((o) => !o.start_date && o.holdings.some((h) => h.currency !== 'USD'))
    .map((o) => o.owner);
  // A mail can be of someone who has no holdings yet.
  const people = new Set([...holders, ...found.mails, ...found.differences].map((x) => x.owner));
  const isMixed = holders.length > 1 && !owner;

  const reload = () => setVersion((v) => v + 1);

  async function refresh() {
    setIsRefreshing(true);
    try {
      const { outcome } = await api.refreshPrices();
      if (outcome === 'ok') toast.success('Prices refreshed');
      else if (outcome === 'failed') toast.error('No prices came. The last known ones stay.');
      else toast.info('Prices refreshed, but not all of them came');
      reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsRefreshing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="hidden md:block">
          <h1 className="text-2xl font-bold text-gray-900">Investments</h1>
          <p className="text-sm text-gray-400 mt-1">What you hold in funds and stocks, and what it is worth.</p>
        </div>
        {holders.length > 0 && (
          <div className="flex items-center justify-between gap-3">
            {holders.length > 1 && (
              <Dropdown
                value={owner}
                onChange={(picked) => setParams(picked ? { owner: picked } : {}, { replace: true })}
                options={[{ value: '', label: 'Combined' }, ...holders.map((o) => ({ value: o.owner, label: o.owner }))]}
                className="min-w-[130px]"
              />
            )}
            <button
              type="button"
              onClick={refresh}
              disabled={isRefreshing}
              className="shrink-0 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 transition-colors"
            >
              {isRefreshing ? 'Refreshing…' : 'Refresh prices'}
            </button>
          </div>
        )}
      </div>

      {error && <Card className="px-5 py-4 text-sm text-rose-600">{error.message}</Card>}
      {!data && !error && <div className="py-16 flex justify-center"><LoadingSpinner size="h-8 w-8" /></div>}

      {data && holders.length === 0 && (
        <Card>
          <EmptyState
            message={sold.rows.length > 0 ? 'Nothing is held now' : 'No holdings yet'}
            description={sold.rows.length > 0 ? undefined : 'They appear here when the first monthly statement mail arrives.'}
            className="!py-10"
          />
        </Card>
      )}

      {data && holders.length > 0 && (
        <InvestmentsSummary
          total={total}
          mode={mode}
          onModeChange={setMode}
          priceDate={priceDate}
          isStale={holdings.some((h) => h.price_date === priceDate && h.price_stale)}
          refresh={checks?.last_refresh}
          waiting={waiting}
          money={money}
          hidden={hidden}
          onToggleHidden={toggleHidden}
        />
      )}

      {/* Also without holdings: the first statement may be what could not be read. */}
      {data && <NeedsAttention found={found} showOwner={people.size > 1} hidden={hidden} onChanged={reload} />}
      {checksError && <Card className="px-5 py-4 text-sm text-rose-600">Could not check the investment mails: {checksError.message}</Card>}

      {data && holders.length > 0 && (
        <>
          <ValueChart points={points} money={money} hidden={hidden} />
          <CategoryCards
            groups={groups}
            value={total.value}
            mode={mode}
            money={money}
            hidden={hidden}
            onOpen={(key) => document.getElementById(`holdings-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          />
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-gray-900">Holdings</h2>
              {/* The table has it in its column titles. */}
              <div role="group" aria-label="Sort by" className="flex items-center gap-1 lg:hidden">
                <span className="mr-1 text-xs text-gray-400">Sort by</span>
                {[['value', 'Value'], ['gain', 'Gain'], ['return', returnLabel(mode)]].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={sort.key === key}
                    onClick={() => setSort(nextSort(sort, key))}
                    className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
                      sort.key === key ? 'bg-white text-gray-900 shadow-sm ring-1 ring-gray-200' : 'text-gray-500 hover:text-gray-700'
                    }`}
                  >
                    {label}{sort.key === key && (sort.isAscending ? ' ↑' : ' ↓')}
                  </button>
                ))}
              </div>
            </div>
            {groups.map((group) => (
              <HoldingsGroup
                key={group.key}
                group={group}
                dollar={dollar}
                sort={sort}
                onSort={(key) => setSort(nextSort(sort, key))}
                onOpen={({ owner: whose, isin }) => setOpened({ owner: whose, isin })}
                mode={mode}
                priceDate={priceDate}
                sourceless={sourceless}
                showOwner={isMixed}
                money={money}
                hidden={hidden}
              />
            ))}
          </div>
        </>
      )}

      {sold.rows.length > 0 && (
        <Link
          to={{ pathname: '/investments/sold', search: owner && `?owner=${encodeURIComponent(owner)}` }}
          className="block rounded-xl py-2 text-center text-sm text-gray-500 transition-colors hover:text-gray-800"
        >
          Sold holdings · realised gain {hidden ? money(sold.realisedGain) : signedMoney(sold.realisedGain, money)} <span aria-hidden="true">→</span>
        </Link>
      )}

      <Modal isOpen={Boolean(openHolding)} onClose={() => setOpened(null)} title={openHolding?.name || openHolding?.isin}>
        {openHolding && <HoldingDetail holding={openHolding} sourceless={sourceless} money={money} hidden={hidden} />}
      </Modal>
    </div>
  );
}
