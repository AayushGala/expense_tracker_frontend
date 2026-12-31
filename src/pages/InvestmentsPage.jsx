import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../api/client';
import Card from '../components/common/Card';
import EmptyState from '../components/common/EmptyState';
import LoadingSpinner from '../components/common/LoadingSpinner';
import Modal from '../components/common/Modal';
import AllocationView from '../components/investments/AllocationView';
import CategoryCards from '../components/investments/CategoryCards';
import GoldForm from '../components/investments/GoldForm';
import HoldingDetail from '../components/investments/HoldingDetail';
import HoldingsGroup from '../components/investments/HoldingsGroup';
import InvestmentsSummary from '../components/investments/InvestmentsSummary';
import NeedsAttention from '../components/investments/NeedsAttention';
import OwnerPicker from '../components/investments/OwnerPicker';
import PaymentsWithoutGrams from '../components/investments/PaymentsWithoutGrams';
import ValueChart from '../components/investments/ValueChart';
import ViewTabs, { VIEWS } from '../components/investments/ViewTabs';
import { useToast } from '../context/ToastContext';
import { useApiResource } from '../hooks/useApiResource';
import { useHideAmounts } from '../hooks/useHideAmounts';
import { useReturnMode } from '../hooks/useReturnMode';
import { formatWholeINR, MASKED_AMOUNT } from '../utils/formatters';
import {
  attention, commonPriceDate, GROUPS, holdingsOf, isContentFailure, isGold, nextSort, performance, returnLabel, signedMoney, soldOf, valueHistory,
} from '../utils/investments';

export default function InvestmentsPage() {
  const toast = useToast();
  const [hidden, toggleHidden] = useHideAmounts();
  const money = (v) => (hidden ? MASKED_AMOUNT : formatWholeINR(v));
  const [version, setVersion] = useState(0);
  const [mode, setMode] = useReturnMode();
  const [sort, setSort] = useState({ key: 'value', isAscending: false });
  const [opened, setOpened] = useState(null); // { owner, isin }
  const [isAddingGold, setIsAddingGold] = useState(false);
  const [isAddingGrams, setIsAddingGrams] = useState(false);
  const [params, setParams] = useSearchParams();
  const pickedOwner = params.get('owner'); // null: everyone, '': what is shared
  const view = VIEWS.some((v) => v.key === params.get('view')) ? params.get('view') : 'holdings';
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isAllocating, setIsAllocating] = useState(false);

  const { data, error } = useApiResource(() => api.getHoldings(), [version]);
  const { data: history } = useApiResource(() => api.getValuations(), [version]);
  const { data: sales } = useApiResource(() => api.getSoldHoldings(), [version]);
  const gold = useApiResource(() => api.getGoldPurchases(), [version]);
  const { data: checks, error: checksError } = useApiResource(() => api.getInvestmentChecks(), [version]);

  const holders = useMemo(() => (data?.owners ?? []).filter((o) => o.holdings.length > 0), [data]);
  // Someone who was picked and has sold everything is no choice any more.
  const owner = holders.length > 1 && holders.some((o) => o.owner === pickedOwner) ? pickedOwner : null;
  const shown = useMemo(() => holders.filter((o) => owner == null || o.owner === owner), [holders, owner]);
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

  // Without holdings there is nothing to switch: the page says so.
  const isAllocation = holders.length > 0 && view === 'allocation';
  const isHoldings = holders.length > 0 && !isAllocation;
  const dollar = data?.usd_inr;
  const priceDate = commonPriceDate(holdings);
  const sourceless = new Set(found.symbols.map((s) => s.isin));
  const hasGold = holders.some((o) => o.holdings.some(isGold));
  const withoutGrams = gold.data?.without_grams ?? [];
  const goldHint = withoutGrams.length > 0
    && `${withoutGrams.length === 1 ? '1 payment' : `${withoutGrams.length} payments`} for gold without grams`;
  // US stocks and gold are in no statement, so they do not wait for one.
  const waiting = shown
    .filter((o) => !o.start_date && o.owner && o.holdings.some((h) => h.currency !== 'USD'))
    .map((o) => o.owner);
  // A mail can be of someone who has no holdings yet.
  const people = new Set([...holders.filter((o) => o.owner), ...found.mails, ...found.differences].map((x) => x.owner));
  const isMixed = holders.length > 1 && owner == null;

  const reload = () => setVersion((v) => v + 1);

  async function refresh() {
    setIsRefreshing(true);
    try {
      const { outcome, failed } = await api.refreshPrices();
      const isContentOnly = failed.length > 0 && failed.every(isContentFailure);
      if (outcome === 'ok') toast.success('Prices refreshed');
      else if (outcome === 'failed') toast.error('No prices came. The last known ones stay.');
      else if (isContentOnly) toast.info('Prices refreshed, but not everything came of what the funds hold');
      else toast.info('Prices refreshed, but not all of them came');
      reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsRefreshing(false);
    }
  }

  async function refreshAllocation() {
    setIsAllocating(true);
    try {
      const { outcome, failed } = await api.refreshAllocation();
      const reasons = [...new Set(failed.map((f) => f.error))].join('. ');
      if (outcome === 'ok') toast.success('Allocation refreshed');
      else if (outcome === 'failed') toast.error(`Nothing came, so what was known stays. ${reasons}.`);
      else toast.info(`Allocation refreshed, but not all of it came. ${reasons}.`);
      reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsAllocating(false);
    }
  }

  // What is chosen stays in the address: { owner } and/or { view }, null for the usual one.
  function choose(choice) {
    setParams((before) => {
      const next = new URLSearchParams(before);
      for (const [key, value] of Object.entries(choice)) {
        if (value == null) next.delete(key);
        else next.set(key, value);
      }
      return next;
    }, { replace: true });
  }

  const problems = <NeedsAttention found={found} showOwner={people.size > 1} hidden={hidden} onChanged={reload} />;

  return (
    <div className="space-y-6">
      <div className={`flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${isAllocation && holders.length === 1 ? 'max-md:hidden' : ''}`}>
        <div className="hidden md:block">
          <h1 className="text-2xl font-bold text-gray-900">Investments</h1>
          <p className="text-sm text-gray-400 mt-1">What you hold in funds, stocks and gold, and what it is worth.</p>
        </div>
        {holders.length > 0 && (
          <div className="flex items-center justify-between gap-3">
            {holders.length > 1 && (
              <OwnerPicker owners={holders} owner={owner} onChange={(picked) => choose({ owner: picked })} />
            )}
            {view === 'holdings' && (
              <button
                type="button"
                onClick={refresh}
                disabled={isRefreshing}
                className="shrink-0 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 transition-colors"
              >
                {isRefreshing ? 'Refreshing…' : 'Refresh prices'}
              </button>
            )}
          </div>
        )}
      </div>

      {holders.length > 0 && <ViewTabs view={view} onChange={(next) => choose({ view: next === 'holdings' ? null : next })} />}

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

      {isAllocation && (
        <AllocationView
          owner={owner}
          version={version}
          isRefreshing={isAllocating}
          onRefresh={refreshAllocation}
          onChanged={reload}
          attention={problems}
          money={money}
          hidden={hidden}
          onToggleHidden={toggleHidden}
        />
      )}

      {isHoldings && (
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
      {data && !isAllocation && problems}
      {checksError && <Card className="px-5 py-4 text-sm text-rose-600">Could not check the investment mails: {checksError.message}</Card>}

      {isHoldings && (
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
                hint={group.key === 'gold' && goldHint}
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

      {!isAllocation && sold.rows.length > 0 && (
        <Link
          to={{ pathname: '/investments/sold', search: owner == null ? '' : `?owner=${encodeURIComponent(owner)}` }}
          className="block rounded-xl py-2 text-center text-sm text-gray-500 transition-colors hover:text-gray-800"
        >
          Sold holdings · realised gain {hidden ? money(sold.realisedGain) : signedMoney(sold.realisedGain, money)} <span aria-hidden="true">→</span>
        </Link>
      )}

      {/* The next purchases are added where the gold is. */}
      {data && !isAllocation && !hasGold && owner == null && (
        <div className="flex flex-wrap justify-center text-sm">
          {goldHint && (
            <button type="button" onClick={() => setIsAddingGrams(true)} className="rounded-xl px-4 py-2 font-medium text-amber-700 hover:underline">
              {goldHint}
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsAddingGold(true)}
            className="rounded-xl px-4 py-2 text-gray-500 transition-colors hover:text-gray-800"
          >
            Add gold
          </button>
        </div>
      )}

      <Modal isOpen={Boolean(openHolding)} onClose={() => setOpened(null)} title={openHolding?.name || openHolding?.isin}>
        {openHolding && (
          <HoldingDetail
            holding={openHolding}
            mode={mode}
            gold={gold}
            sourceless={sourceless}
            money={money}
            hidden={hidden}
            onAddGold={() => setIsAddingGold(true)}
            onChanged={reload}
          />
        )}
      </Modal>

      <Modal isOpen={isAddingGrams} onClose={() => setIsAddingGrams(false)} title="Gold">
        <PaymentsWithoutGrams payments={withoutGrams} money={money} onChanged={() => { setIsAddingGrams(false); reload(); }} />
      </Modal>

      <Modal isOpen={isAddingGold} onClose={() => setIsAddingGold(false)} title="Add gold">
        <GoldForm onSaved={() => { setIsAddingGold(false); reload(); }} />
      </Modal>
    </div>
  );
}
