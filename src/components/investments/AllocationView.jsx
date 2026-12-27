import { useState } from 'react';
import AllocationSources from './AllocationSources';
import AllocationSummary from './AllocationSummary';
import BucketList from './BucketList';
import SectorList from './SectorList';
import TopCompanies from './TopCompanies';
import api from '../../api/client';
import { useApiResource } from '../../hooks/useApiResource';
import { bucketRows, classRows, divisionOf, isUnread, sourcesOf } from '../../utils/allocation';
import { D } from '../../utils/money';
import Card from '../common/Card';
import EmptyState from '../common/EmptyState';
import LoadingSpinner from '../common/LoadingSpinner';

/** How many companies are listed at first, how many a press adds, and how many are asked for in any case. */
const FIRST = 10;
const MORE = 25;
const ASKED = 25;

/**
 * What the holdings of `owner`, or of everyone, are made of. A new `version`
 * reads it again. `attention` is shown under the total.
 */
export default function AllocationView({
  owner, version, isRefreshing, onRefresh, onChanged, attention, money, hidden, onToggleHidden,
}) {
  const [limit, setLimit] = useState(FIRST);
  const top = Math.max(limit, ASKED);
  const { data, error, isLoading } = useApiResource(() => api.getAllocation(top), [version, top]);
  const division = divisionOf(data, owner);

  if (error) {
    return <>{attention}<Card className="px-5 py-4 text-sm text-rose-600">{error.message}</Card></>;
  }
  if (!data) return <div className="py-16 flex justify-center"><LoadingSpinner size="h-8 w-8" /></div>;

  const rows = division ? bucketRows(division) : [];
  if (!division || !D(division.value).gt(0) || isUnread(rows)) {
    const isPriced = division && D(division.value).gt(0);
    return (
      <>
        <Card>
          <EmptyState
            message={isPriced ? 'It is not known yet what your holdings are made of' : 'There are no prices yet'}
            description={isPriced
              ? 'It is asked for each fund, which can take half a minute.'
              : 'The allocation appears here once your holdings have a value.'}
            actionLabel={isPriced ? (isRefreshing ? 'Refreshing…' : 'Refresh allocation') : undefined}
            onAction={isRefreshing ? () => {} : onRefresh}
            className="!py-10"
          />
        </Card>
        {attention}
      </>
    );
  }

  const shown = { money, hidden };
  return (
    <>
      <AllocationSummary division={division} rows={rows} classes={classRows(rows, division.value)} onToggleHidden={onToggleHidden} {...shown}>
        <AllocationSources sources={sourcesOf(data, division)} isRefreshing={isRefreshing} onRefresh={onRefresh} onChanged={onChanged} />
      </AllocationSummary>
      {attention}
      <BucketList rows={rows} {...shown} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <TopCompanies
          companies={division.companies}
          limit={limit}
          isLoading={isLoading}
          onShowMore={() => setLimit(limit + MORE)}
          {...shown}
        />
        <SectorList sectors={division.sectors} {...shown} />
      </div>
    </>
  );
}
