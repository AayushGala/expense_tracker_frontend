import { useMemo, useState } from 'react';
import api from '../api/client';
import Card from '../components/common/Card';
import Dropdown from '../components/common/Dropdown';
import EmptyState from '../components/common/EmptyState';
import LoadingSpinner from '../components/common/LoadingSpinner';
import HoldingsGroup from '../components/investments/HoldingsGroup';
import InvestmentsSummary from '../components/investments/InvestmentsSummary';
import NeedsAttention from '../components/investments/NeedsAttention';
import ValueChart from '../components/investments/ValueChart';
import { useToast } from '../context/ToastContext';
import { useApiResource } from '../hooks/useApiResource';
import { useHideAmounts } from '../hooks/useHideAmounts';
import { formatWholeINR, MASKED_AMOUNT } from '../utils/formatters';
import {
  attention, commonPriceDate, holdingGroups, holdingsOf, investmentTotals, valueHistory,
} from '../utils/investments';
import { momentLabel } from '../utils/orders';

export default function InvestmentsPage() {
  const toast = useToast();
  const [hidden, toggleHidden] = useHideAmounts();
  const money = (v) => (hidden ? MASKED_AMOUNT : formatWholeINR(v));
  const [version, setVersion] = useState(0);
  const [pickedOwner, setPickedOwner] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);

  const { data, error } = useApiResource(() => api.getHoldings(), [version]);
  const { data: history } = useApiResource(() => api.getValuations(), [version]);
  const { data: checks, error: checksError } = useApiResource(() => api.getInvestmentChecks(), [version]);

  const holders = useMemo(() => (data?.owners ?? []).filter((o) => o.holdings.length > 0), [data]);
  // Someone who was picked and has sold everything is no choice any more.
  const owner = holders.length > 1 && holders.some((o) => o.owner === pickedOwner) ? pickedOwner : '';
  const everything = useMemo(() => holdingsOf(holders), [holders]);
  const holdings = useMemo(() => holdingsOf(holders, owner), [holders, owner]);
  const found = useMemo(() => attention(checks, everything), [checks, everything]);
  const points = useMemo(() => valueHistory(history?.owners ?? [], owner), [history, owner]);

  const dollar = data?.usd_inr;
  const priceDate = commonPriceDate(holdings);
  const sourceless = new Set(found.symbols.map((s) => s.isin));
  // US stocks are in no statement, so they do not wait for one.
  const incomplete = holders
    .filter((o) => (!owner || o.owner === owner) && !o.start_date && o.holdings.some((h) => h.currency !== 'USD'))
    .map((o) => o.owner);
  // A mail can be of someone who has no holdings yet.
  const people = new Set([...holders, ...found.mails, ...found.differences].map((x) => x.owner));
  const isMixed = holders.length > 1 && !owner;

  const reload = () => setVersion((v) => v + 1);

  async function refresh() {
    setIsRefreshing(true);
    try {
      const { priced, failed } = await api.refreshPrices();
      if (failed.length === 0) toast.success('Prices refreshed');
      else if (priced === 0) toast.error('No prices came. The last known ones stay.');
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
                onChange={setPickedOwner}
                options={[{ value: '', label: 'All' }, ...holders.map((o) => ({ value: o.owner, label: o.owner }))]}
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
            message="No holdings yet"
            description="They appear here when the first monthly statement mail arrives."
            className="!py-10"
          />
        </Card>
      )}

      {data && holders.length > 0 && (
        <InvestmentsSummary
          totals={investmentTotals(holdings, dollar?.rate)}
          priceDate={priceDate}
          isStale={holdings.some((h) => h.price_date === priceDate && h.price_stale)}
          refreshed={momentLabel(checks?.prices.last_run)}
          incomplete={incomplete}
          money={money}
          hidden={hidden}
          onToggleHidden={toggleHidden}
        />
      )}

      {/* Also without holdings: the first statement may be what could not be read. */}
      {data && <NeedsAttention found={found} showOwner={people.size > 1} hidden={hidden} onSaved={reload} />}
      {checksError && <Card className="px-5 py-4 text-sm text-rose-600">Could not check the investment mails: {checksError.message}</Card>}

      {data && holders.length > 0 && (
        <>
          <ValueChart points={points} money={money} hidden={hidden} />
          {holdingGroups(holdings).map((group) => (
            <HoldingsGroup
              key={group.key}
              group={group}
              dollar={dollar}
              priceDate={priceDate}
              sourceless={sourceless}
              showOwner={isMixed}
              money={money}
              hidden={hidden}
            />
          ))}
        </>
      )}
    </div>
  );
}
