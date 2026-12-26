import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import { useMessages } from '../hooks/useMessages';
import { useUrlFilters } from '../hooks/useUrlFilters';
import Card from '../components/common/Card';
import Modal from '../components/common/Modal';
import MultiSelect from '../components/common/MultiSelect';
import Select from '../components/common/Select';
import CalendarPicker from '../components/common/CalendarPicker';
import EmptyState from '../components/common/EmptyState';
import LoadingSpinner from '../components/common/LoadingSpinner';
import SMSStatusBadge from '../components/sms/SMSStatusBadge';
import SMSDetailDrawer from '../components/sms/SMSDetailDrawer';
import TransactionDetail from '../components/transactions/TransactionDetail';
import { formatINR } from '../utils/formatters';
import { STATUS_OPTIONS, messageDays, sourceLabel, timeLabel } from '../utils/sms';
import { ORDER_FILTERS, isOrder } from '../utils/orders';

// The page opens with the mails, as on the phone.
const SOURCE_OPTIONS = [
  { value: 'email', label: 'Mails' },
  { value: 'sms', label: 'SMS' },
  { value: 'all', label: 'Mails and SMS' },
];

const ORDER_OPTIONS = [{ value: '', label: 'Payments and orders' }, ...ORDER_FILTERS];

const PARSE_WINDOW_LABELS = {
  1: 'today',
  3: '3 days',
  7: '7 days',
  30: '30 days',
  all: 'all',
};

const EMPTY_FILTERS = {
  source: 'email',
  statuses: [],     // default: show all statuses
  owners: [],
  orders: '',       // a value of ORDER_FILTERS
  dateFrom: '',
  dateTo: '',
  search: '',
};

// Schema for useUrlFilters — statuses/owners are repeated params, the rest
// are single-value strings.
const FILTER_SCHEMA = {
  source:   {},
  statuses: { array: true },
  owners:   { array: true },
  orders:   {},
  dateFrom: {},
  dateTo:   {},
  search:   {},
};

function bodyPreview(body, max = 80) {
  if (!body) return '';
  const collapsed = body.replace(/\s+/g, ' ').trim();
  return collapsed.length > max ? collapsed.slice(0, max - 1) + '…' : collapsed;
}

export default function SMSPage() {
  const [owners, setOwners] = useState([]);
  // Filters are URL-backed: reload preserves them, links can be shared, and
  // browser back/forward works as expected.
  const [filters, setFilters] = useUrlFilters(FILTER_SCHEMA, EMPTY_FILTERS);
  // Debounced copy of filters.search — actual API trigger. Updates 300ms after
  // the user stops typing so we don't fire a request per keystroke.
  const [debouncedSearch, setDebouncedSearch] = useState(filters.search);

  const [selectedSms, setSelectedSms] = useState(null);
  const [selectedTxn, setSelectedTxn] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkResult, setBulkResult] = useState(null);
  // How far back "Parse pending" reaches — avoids resurrecting a month-old
  // backlog by accident. Days as string, or 'all'. Today by default: parsing
  // is a daily ritual.
  const [parseWindow, setParseWindow] = useState('1');

  // Debounce search input → debouncedSearch
  useEffect(() => {
    const id = setTimeout(() => setDebouncedSearch(filters.search ?? ''), 300);
    return () => clearTimeout(id);
  }, [filters.search]);

  // Auto-clear the bulk-parse toast after 4s
  useEffect(() => {
    if (!bulkResult) return;
    const id = setTimeout(() => setBulkResult(null), 4000);
    return () => clearTimeout(id);
  }, [bulkResult]);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    const orderFilter = ORDER_FILTERS.find((f) => f.value === filters.orders);
    if (filters.source !== 'all') params.set('source', filters.source);
    for (const s of filters.statuses.length > 0 ? filters.statuses : orderFilter?.statuses ?? []) params.append('status', s);
    for (const s of orderFilter?.states ?? []) params.append('order_state', s);
    for (const o of filters.owners) params.append('owner', o);
    if (filters.dateFrom) params.set('date_from', filters.dateFrom);
    if (filters.dateTo)   params.set('date_to',   filters.dateTo);
    if (debouncedSearch)  params.set('search',    debouncedSearch);
    return params.toString();
  }, [filters, debouncedSearch]);

  const {
    messages, count, hasMore, isLoading, isLoadingMore, error, moreError, reload, loadMore,
  } = useMessages(query);
  const days = useMemo(() => messageDays(messages), [messages]);

  useEffect(() => {
    api.getMessageOwners()
      .then((data) => setOwners(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

  function onFilterChange(key, value) {
    setFilters({ [key]: value });
  }

  function resetFilters() {
    setFilters(EMPTY_FILTERS);
  }

  async function handleParsePending() {
    setBulkBusy(true);
    setBulkResult(null);
    try {
      const result = await api.parsePendingMessages(parseWindow);
      setBulkResult(result);
      await reload();
    } catch (err) {
      setBulkResult({ error: err.message });
    } finally {
      setBulkBusy(false);
    }
  }

  function openConfirmDrawer(sms) {
    setSelectedSms(sms);
  }

  const ownerOptions = useMemo(
    () => owners.map((o) => ({ value: o, label: o })),
    [owners],
  );

  const hasActiveFilters = useMemo(() => {
    return (
      filters.source !== EMPTY_FILTERS.source ||
      filters.statuses.length > 0 ||
      filters.owners.length > 0 ||
      filters.orders ||
      filters.dateFrom ||
      filters.dateTo ||
      filters.search
    );
  }, [filters]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="hidden md:block">
          <h1 className="text-2xl font-bold text-gray-900">Mails</h1>
          <p className="text-sm text-gray-400 mt-1">
            Everything the tracker received, with what became of it.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/sms/review"
            className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover transition-colors"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 11l3 3L22 4" />
              <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" />
            </svg>
            Review
          </Link>
          {/* Split button: the label carries the window ("Parse today"), so the
              dropdown segment is chevron-only — an invisible select sits over it. */}
          <div className="shrink-0 inline-flex items-stretch rounded-xl border border-gray-200 bg-white overflow-hidden">
            <button
              onClick={handleParsePending}
              disabled={bulkBusy}
              className="inline-flex items-center gap-2 pl-4 pr-3 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 transition-colors"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3 text-accent" viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5v14l11-7z" />
              </svg>
              {bulkBusy ? 'Sending…' : `Parse ${PARSE_WINDOW_LABELS[parseWindow]}`}
            </button>
            <span className="w-px self-stretch bg-gray-200" aria-hidden="true" />
            <div className="relative inline-flex items-center px-2 hover:bg-gray-50 transition-colors">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="6 9 12 15 18 9" />
              </svg>
              <select
                value={parseWindow}
                onChange={(e) => setParseWindow(e.target.value)}
                aria-label="How far back to parse"
                className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
              >
                <option value="1">Today</option>
                <option value="3">Last 3 days</option>
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="all">All time</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Bulk result toast — parses run in the background queue, so the
          response just reports how many were queued, not the outcome. */}
      {bulkResult && !bulkResult.error && (
        <div className="rounded-xl border border-accent/30 bg-accent-light/30 px-4 py-2.5 text-xs text-brand">
          {bulkResult.queued > 0
            ? `Sent ${bulkResult.queued} to the parser. Reload in a moment to see the results.`
            : 'Nothing is waiting for the parser.'}
        </div>
      )}
      {bulkResult?.error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {bulkResult.error}
        </div>
      )}

      {/* Filters */}
      <Card className="px-5 py-4 overflow-visible">
        <div className="flex flex-wrap items-center gap-2.5 py-1">
          <Select
            value={filters.source}
            onChange={(e) => onFilterChange('source', e.target.value)}
            options={SOURCE_OPTIONS}
            className="flex-1 min-w-[calc(50%-0.375rem)] sm:min-w-[150px] sm:flex-none"
          />
          <MultiSelect
            value={filters.statuses}
            onChange={(arr) => onFilterChange('statuses', arr)}
            options={STATUS_OPTIONS}
            placeholder="All statuses"
            singularLabel="status"
            className="flex-1 min-w-[calc(50%-0.375rem)] sm:min-w-[160px] sm:flex-none"
          />
          <Select
            value={filters.orders}
            onChange={(e) => onFilterChange('orders', e.target.value)}
            options={ORDER_OPTIONS}
            className="flex-1 min-w-[calc(50%-0.375rem)] sm:min-w-[200px] sm:flex-none"
          />
          {ownerOptions.length > 0 && (
            <MultiSelect
              value={filters.owners}
              onChange={(arr) => onFilterChange('owners', arr)}
              options={ownerOptions}
              placeholder="All owners"
              singularLabel="owner"
              className="flex-1 min-w-[calc(50%-0.375rem)] sm:min-w-[150px] sm:flex-none"
            />
          )}
          <div className="flex items-center gap-1.5 w-full sm:w-auto">
            <CalendarPicker
              value={filters.dateFrom}
              onChange={(val) => onFilterChange('dateFrom', val)}
              placeholder="From"
              compact
              className="flex-1 sm:flex-none"
            />
            <span className="text-gray-300 text-sm">→</span>
            <CalendarPicker
              value={filters.dateTo}
              onChange={(val) => onFilterChange('dateTo', val)}
              placeholder="To"
              min={filters.dateFrom || undefined}
              compact
              className="flex-1 sm:flex-none"
            />
          </div>
          <input
            type="text"
            value={filters.search}
            onChange={(e) => onFilterChange('search', e.target.value)}
            placeholder="Search in the text..."
            className="flex-1 min-w-[calc(50%-0.375rem)] sm:min-w-[180px] sm:flex-none rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
          />
          {hasActiveFilters && (
            <button
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-medium text-gray-500 hover:bg-gray-50 hover:text-gray-700 transition-colors"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
              Reset
            </button>
          )}
        </div>
      </Card>

      {/* Body */}
      {error && <Card className="px-5 py-4 text-sm text-rose-600">{error}</Card>}
      {messages.length > 0 ? (
        <Card className="p-0 overflow-hidden">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-100">
                  <th className="py-3 pl-5 pr-3 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400">Time</th>
                  <th className="py-3 px-3 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400">Sender</th>
                  <th className="py-3 px-3 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400">Text</th>
                  <th className="py-3 px-3 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400">Owner</th>
                  <th className="py-3 px-3 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-400">Status</th>
                  <th className="py-3 pl-3 pr-5 text-right text-[11px] font-semibold uppercase tracking-wider text-gray-400">Amount</th>
                </tr>
              </thead>
              {days.map((day) => (
                <tbody key={day.day} className="divide-y divide-gray-50">
                  <tr>
                    <th scope="rowgroup" colSpan={6} className="bg-gray-50 py-2 px-5 text-left text-xs font-semibold text-gray-500">
                      {day.label}
                    </th>
                  </tr>
                  {day.messages.map((sms) => (
                    <SMSRow key={sms.id} sms={sms} onClick={openConfirmDrawer} />
                  ))}
                </tbody>
              ))}
            </table>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden">
            {days.map((day) => (
              <section key={day.day} className="divide-y divide-gray-50">
                <h2 className="bg-gray-50 py-2 px-4 text-xs font-semibold text-gray-500">{day.label}</h2>
                {day.messages.map((sms) => (
                  <SMSCard key={sms.id} sms={sms} onClick={openConfirmDrawer} />
                ))}
              </section>
            ))}
          </div>

          <div className="flex flex-col items-center gap-2 border-t border-gray-100 px-5 py-4">
            <p className="text-xs text-gray-400">
              {hasMore ? `Showing ${messages.length} of ${count}` : `All ${count} shown`}
            </p>
            {moreError && <p className="text-xs text-rose-600">{moreError}</p>}
            {hasMore && (
              <button
                type="button"
                onClick={loadMore}
                disabled={isLoadingMore || isLoading}
                className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 transition-colors"
              >
                {isLoadingMore ? 'Loading…' : 'Load more'}
              </button>
            )}
          </div>
        </Card>
      ) : isLoading ? (
        <div className="flex items-center justify-center py-16">
          <LoadingSpinner />
        </div>
      ) : !error && (
        hasActiveFilters
          ? <EmptyState message="Nothing matches" description="Try another word or fewer filters." />
          : <EmptyState message="No mails yet" description="The mails that the tracker receives show up here." />
      )}

      {/* Confirm drawer */}
      <Modal
        isOpen={selectedSms !== null}
        onClose={() => setSelectedSms(null)}
        title={isOrder(selectedSms) ? 'Order' : 'Confirm as transaction'}
        maxWidth="max-w-lg"
      >
        {selectedSms && (
          <SMSDetailDrawer
            sms={selectedSms}
            onClose={() => setSelectedSms(null)}
            onSuccess={() => { setSelectedSms(null); reload(); }}
            onChanged={reload}
            onViewLinkedTransaction={(txnId) => {
              if (txnId) {
                setSelectedSms(null);
                // TransactionDetail self-fetches the full record from this seed.
                setSelectedTxn({ id: txnId });
              }
            }}
          />
        )}
      </Modal>

      {/* Linked transaction modal */}
      <Modal
        isOpen={selectedTxn !== null}
        onClose={() => setSelectedTxn(null)}
        title="Transaction Details"
        maxWidth="max-w-lg"
      >
        {selectedTxn && (
          <TransactionDetail
            transaction={selectedTxn}
            onClose={() => setSelectedTxn(null)}
            onDeleted={() => { setSelectedTxn(null); reload(); }}
            onSelectTransaction={setSelectedTxn}
          />
        )}
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Row (desktop)
// ---------------------------------------------------------------------------

function SMSRow({ sms, onClick }) {
  return (
    <tr
      tabIndex={0}
      onClick={() => onClick(sms)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(sms); } }}
      className="hover:bg-gray-50/80 cursor-pointer transition-colors"
    >
      <td className="py-3 pl-5 pr-3 whitespace-nowrap text-sm text-gray-700">{timeLabel(sms.received_at)}</td>
      <td className="py-3 px-3 text-sm text-gray-700 whitespace-nowrap">{sms.sender}</td>
      <td className="py-3 px-3 text-sm text-gray-600 max-w-md break-words">{bodyPreview(sms.body, 100)}</td>
      <td className="py-3 px-3 text-xs text-gray-500 whitespace-nowrap">{[sms.owner, sourceLabel(sms.source)].filter(Boolean).join(' · ') || '—'}</td>
      <td className="py-3 px-3"><SMSStatusBadge message={sms} /></td>
      <td className="py-3 pl-3 pr-5 text-right text-sm font-medium text-gray-700 tabular-nums whitespace-nowrap">
        {sms.parsed_amount ? formatINR(sms.parsed_amount) : '—'}
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// Card (mobile)
// ---------------------------------------------------------------------------

function SMSCard({ sms, onClick }) {
  return (
    <button
      type="button"
      onClick={() => onClick(sms)}
      className="w-full text-left px-4 py-3 space-y-2 hover:bg-gray-50/80 transition-colors"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs text-gray-400 whitespace-nowrap">{timeLabel(sms.received_at)}</span>
          <span className="text-xs font-semibold text-gray-700 truncate">{sms.sender}</span>
          {(sms.owner || sms.source) && (
            <span className="text-[10px] text-gray-400">· {[sms.owner, sourceLabel(sms.source)].filter(Boolean).join(' · ')}</span>
          )}
        </div>
        <SMSStatusBadge message={sms} />
      </div>
      <p className="text-xs text-gray-600 break-words">{bodyPreview(sms.body, 140)}</p>
      <div className="flex items-center justify-end">
        <span className="text-sm font-semibold tabular-nums text-gray-700">
          {sms.parsed_amount ? formatINR(sms.parsed_amount) : '—'}
        </span>
      </div>
    </button>
  );
}
