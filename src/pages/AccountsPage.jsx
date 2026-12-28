import { useEffect, useState, useMemo } from 'react';
import { useAccounts } from '../hooks/useAccounts';
import { useHideAmounts } from '../hooks/useHideAmounts';
import { useApiResource } from '../hooks/useApiResource';
import api from '../api/client';
import { useOwners } from '../hooks/useOwners';
import { useData } from '../context/DataContext';
import { formatINR, MASKED_AMOUNT, otherBeneficiary } from '../utils/formatters';
import { sum } from '../utils/money';
import Card from '../components/common/Card';
import AmountDisplay from '../components/common/AmountDisplay';
import HideAmountsToggle from '../components/common/HideAmountsToggle';
import Fold from '../components/common/Fold';
import ValuationNote from '../components/common/ValuationNote';
import EmptyState from '../components/common/EmptyState';
import LoadingSpinner from '../components/common/LoadingSpinner';
import Modal from '../components/common/Modal';
import Dropdown from '../components/common/Dropdown';
import TransactionDetail from '../components/transactions/TransactionDetail';
import { formatDate } from '../utils/formatters';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const ACCOUNT_SECTIONS = [
  { key: 'asset',      label: 'Assets',      badgeType: 'income' },
  { key: 'liability',  label: 'Liabilities',  badgeType: 'expense' },
  { key: 'receivable', label: 'Receivables',  badgeType: 'transfer' },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function subTypeLabel(sub) {
  if (!sub) return '';
  return sub.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

// ---------------------------------------------------------------------------
// AccountTypeBadge — inline colour chip for account type
// ---------------------------------------------------------------------------

function AccountTypeBadge({ type, subType }) {
  const colors = {
    asset:      'bg-accent-light text-brand ring-accent/30',
    liability:  'bg-brand text-white ring-brand/20',
    receivable: 'bg-gray-100 text-gray-600 ring-gray-200/60',
  };
  return (
    <span
      className={`inline-flex items-center rounded-lg px-2 py-0.5 text-[11px] font-semibold ring-1 ${
        colors[type] ?? 'bg-gray-50 text-gray-600 ring-gray-200/60'
      }`}
    >
      {subType ? subTypeLabel(subType) : type}
    </span>
  );
}

// ---------------------------------------------------------------------------
// AccountLedger — displayed inside a modal
// ---------------------------------------------------------------------------

function AccountLedger({ account, ledger, onEntryClick }) {
  if (ledger.length === 0) {
    return (
      <EmptyState
        message="No entries yet"
        description="Transactions involving this account will appear here."
        className="py-8"
      />
    );
  }

  // For debit-normal accounts (asset, receivable): debit = money in (+)
  // For credit-normal accounts (liability): credit = money in (+)
  const isDebitNormal = account.type === 'asset' || account.type === 'receivable';

  return (
    <div className="space-y-2">
      {ledger.map((entry) => {
        // Server ledger rows carry the transaction's texts; the
        // detail modal self-fetches the rest from this minimal seed.
        const label = entry.notes || entry.description || otherBeneficiary(entry.beneficiary);
        const isDebit = entry.side === 'debit';
        const isPositive = isDebitNormal ? isDebit : !isDebit;
        const txn = {
          id: entry.transaction_id,
          date: entry.date,
          notes: entry.notes,
          description: entry.description,
          beneficiary: entry.beneficiary,
        };

        return (
          <button
            key={entry.entry_id}
            type="button"
            onClick={() => entry.transaction_id && onEntryClick?.(txn)}
            disabled={!entry.transaction_id}
            className="w-full flex items-center gap-3 rounded-xl bg-gray-50 px-4 py-3 text-left hover:bg-gray-100 transition-colors disabled:cursor-default disabled:hover:bg-gray-50"
          >
            {/* Details */}
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-medium text-gray-800 truncate">
                {label || formatDate(entry.date)}
              </p>
              {label && (
                <p className="text-[11px] text-gray-400 mt-0.5">{formatDate(entry.date)}</p>
              )}
            </div>

            {/* Badge */}
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
              isPositive ? 'bg-accent-light text-brand' : 'bg-gray-200 text-gray-600'
            }`}>
              {isDebit ? 'DR' : 'CR'}
            </span>

            {/* Amount */}
            <p className={`text-[15px] font-semibold tabular-nums shrink-0 ${
              isPositive ? 'text-accent' : 'text-gray-800'
            }`}>
              {isPositive ? '+' : '-'}{formatINR(entry.amount)}
            </p>
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// AccountCard — single account tile
// ---------------------------------------------------------------------------

const ACCOUNT_ICONS = {
  bank:        'M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3',
  cash:        'M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z',
  wallet:      'M21 12a2 2 0 00-2-2h-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2h14a2 2 0 002-2v-2a2 2 0 00-2-2M17 12a1 1 0 110 2 1 1 0 010-2z',
  brokerage:   'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6',
  savings:     'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  credit_card: 'M3 10h18M7 15h.01M11 15h2M5 6h14a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2z',
  loan:        'M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z',
  receivable:  'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z',
  other:       'M4 7v10c0 2 1 3 3 3h10c2 0 3-1 3-3V7c0-2-1-3-3-3H7c-2 0-3 1-3 3z',
};

const ACCOUNT_ICON_COLORS = {
  asset:      'bg-accent-light text-brand',
  liability:  'bg-brand/10 text-brand',
  receivable: 'bg-gray-100 text-gray-500',
};

function AccountIcon({ type, subType }) {
  const path = ACCOUNT_ICONS[subType] ?? ACCOUNT_ICONS[type] ?? ACCOUNT_ICONS.other;
  const color = ACCOUNT_ICON_COLORS[type] ?? 'bg-gray-100 text-gray-500';
  return (
    <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${color} flex-shrink-0`}>
      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d={path} />
      </svg>
    </div>
  );
}

function AccountCard({ account, worth, valuation, hidden, onClick }) {
  return (
    <Card
      onClick={() => onClick(account)}
      className="p-4 flex flex-col justify-center"
    >
      <div className="flex items-center gap-3.5">
        <AccountIcon type={account.type} subType={account.sub_type} />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-gray-900 truncate">{account.name}</p>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <AccountTypeBadge type={account.type} subType={account.sub_type} />
            {account.owner && (
              <span className="inline-flex items-center rounded-lg px-2 py-0.5 text-[11px] font-semibold ring-1 bg-gray-100 text-gray-600 ring-gray-200/60">
                {account.owner}
              </span>
            )}
            {account.currency && account.currency !== 'INR' && (
              <span className="text-[11px] text-gray-400 font-medium">{account.currency}</span>
            )}
          </div>
        </div>
        <AmountDisplay
          amount={worth}
          variant={
            account.type === 'asset' || account.type === 'receivable' ? 'income' : 'expense'
          }
          hidden={hidden}
          className="text-base font-bold flex-shrink-0"
        />
      </div>
      {valuation && (
        <ValuationNote valuation={valuation} owner={account.owner} hidden={hidden} className="mt-3 border-t border-gray-100 pt-2.5" />
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// AccountSection — titled group of accounts
// ---------------------------------------------------------------------------

function AccountSection({ title, accounts, getWorth, getValuation, onAccountClick, balanceSummary, hidden }) {
  return (
    <section>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <h2 className="text-base font-bold text-gray-900">{title}</h2>
          <span className="text-xs font-medium text-gray-400">{accounts.length} account{accounts.length !== 1 ? 's' : ''}</span>
        </div>
        {balanceSummary !== undefined && (
          <AmountDisplay amount={balanceSummary} hidden={hidden} className="text-sm font-bold" />
        )}
      </div>

      {accounts.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-gray-200 py-10 flex items-center justify-center">
          <p className="text-sm text-gray-400">No {title.toLowerCase()} accounts yet.</p>
        </div>
      ) : (
        <AccountGrid accounts={accounts} getWorth={getWorth} getValuation={getValuation} hidden={hidden} onAccountClick={onAccountClick} />
      )}
    </section>
  );
}

function AccountGrid({ accounts, getWorth, getValuation, hidden, onAccountClick }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
      {accounts.map((account) => (
        <AccountCard
          key={account.id}
          account={account}
          worth={getWorth(account.id)}
          valuation={getValuation(account.id)}
          hidden={hidden}
          onClick={onAccountClick}
        />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// AccountsPage
// ---------------------------------------------------------------------------

export default function AccountsPage() {
  const { isLoading, dataVersion, addedAccountIds, markAccountsShown } = useData();
  const {
    accountsByType, getAccountWorth, getValuation, isUnused, hasBalances, isLoading: balancesLoading,
  } = useAccounts();
  const { owners, ownerOptions } = useOwners();
  const [hideAmounts, toggleHideAmounts] = useHideAmounts();

  const [ledgerAccount, setLedgerAccount] = useState(null); // account object | null
  const [selectedTxn, setSelectedTxn] = useState(null);
  const [ownerFilter, setOwnerFilter] = useState('');

  // An account that was just added has no entries, but is what someone comes to
  // see: it stays above the fold until the page is left.
  const [justAdded] = useState(() => new Set(addedAccountIds));
  useEffect(() => { markAccountsShown(); }, [markAccountsShown]);

  // Filter accounts by owner when a filter is active
  const filteredByType = useMemo(() => {
    if (!ownerFilter) return accountsByType;
    const result = {};
    for (const key of Object.keys(accountsByType)) {
      result[key] = (accountsByType[key] ?? []).filter(
        (a) => a.owner === ownerFilter
      );
    }
    return result;
  }, [accountsByType, ownerFilter]);

  const { used, added, unused } = useMemo(() => {
    const groups = { used: {}, added: [], unused: [] };
    for (const { key } of ACCOUNT_SECTIONS) {
      groups.used[key] = [];
      for (const account of filteredByType[key] ?? []) {
        if (!isUnused(account.id)) groups.used[key].push(account);
        else if (justAdded.has(account.id)) groups.added.push(account);
        else groups.unused.push(account);
      }
    }
    return groups;
  }, [filteredByType, isUnused, justAdded]);

  // Pre-compute section totals. Worths are Decimals — the `+` operator
  // would silently produce string concatenation (Decimal.valueOf returns a
  // string), so use the Decimal-aware sum helper.
  const assetTotal = useMemo(
    () => sum((filteredByType.asset ?? []).map((a) => getAccountWorth(a.id))),
    [filteredByType, getAccountWorth]
  );
  const liabilityTotal = useMemo(
    () => sum((filteredByType.liability ?? []).map((a) => getAccountWorth(a.id))),
    [filteredByType, getAccountWorth]
  );
  const receivableTotal = useMemo(
    () => sum((filteredByType.receivable ?? []).map((a) => getAccountWorth(a.id))),
    [filteredByType, getAccountWorth]
  );

  const sectionTotals = {
    asset: assetTotal,
    liability: liabilityTotal,
    receivable: receivableTotal,
  };

  // Ledger for the selected account — fetched on demand from the server when
  // the modal opens (server returns each entry with its running balance).
  const { data: ledgerData, isLoading: ledgerLoading } = useApiResource(
    () => api.getAccountLedger(ledgerAccount.id),
    [ledgerAccount?.id, dataVersion ?? 0],
    { skip: !ledgerAccount },
  );
  // Server sends oldest-first (it accumulates the running balance in that
  // order); show newest first.
  const ledgerEntries = useMemo(() => [...(ledgerData?.entries ?? [])].reverse(), [ledgerData]);
  const ledgerValuation = ledgerAccount && getValuation(ledgerAccount.id);

  // -------------------------------------------------------------------------
  // Handlers
  // -------------------------------------------------------------------------

  function handleAccountClick(account) {
    setLedgerAccount(account);
  }

  // -------------------------------------------------------------------------

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full min-h-[60vh]">
        <LoadingSpinner size="h-10 w-10" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="hidden md:block">
          <h1 className="text-2xl font-bold text-gray-900">Accounts</h1>
          <p className="text-sm text-gray-400 mt-1">Manage your financial accounts and track balances.</p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {owners.length > 0 && (
            <Dropdown
              value={ownerFilter}
              onChange={setOwnerFilter}
              options={ownerOptions}
              className="min-w-[130px]"
            />
          )}
        </div>
      </div>

      {/* Net worth summary bar */}
      <Card className="p-0 overflow-hidden">
        <div className="grid grid-cols-2 md:grid-cols-4 divide-x divide-gray-100">
          <div className="p-5">
            <p className="text-[11px] text-gray-400 mb-1.5 uppercase tracking-wider font-semibold">
              Total Assets
            </p>
            <AmountDisplay amount={assetTotal} variant="income" hidden={hideAmounts} className="text-xl font-bold" />
          </div>
          <div className="p-5">
            <p className="text-[11px] text-gray-400 mb-1.5 uppercase tracking-wider font-semibold">
              Total Liabilities
            </p>
            <AmountDisplay amount={liabilityTotal} variant="expense" hidden={hideAmounts} className="text-xl font-bold" />
          </div>
          <div className="p-5">
            <p className="text-[11px] text-gray-400 mb-1.5 uppercase tracking-wider font-semibold">
              Receivables
            </p>
            <AmountDisplay amount={receivableTotal} hidden={hideAmounts} className="text-xl font-bold" />
          </div>
          <div className="p-5 bg-gray-50/50">
            <div className="flex items-center justify-between mb-1.5">
              <p className="text-[11px] text-gray-400 uppercase tracking-wider font-semibold">
                Net Worth
              </p>
              <HideAmountsToggle hidden={hideAmounts} onToggle={toggleHideAmounts} />
            </div>
            <AmountDisplay
              amount={assetTotal.plus(receivableTotal).minus(liabilityTotal)}
              hidden={hideAmounts}
              className="text-xl font-bold"
            />
          </div>
        </div>
      </Card>

      {/* Sections. Until the balances are there nobody knows what is unused. */}
      {balancesLoading && !hasBalances ? (
        <div className="py-10 flex justify-center"><LoadingSpinner size="h-8 w-8" /></div>
      ) : (
        <>
          {ACCOUNT_SECTIONS.map(({ key, label }) => (
            // Empty only because all of it is further down: no word about it.
            (used[key].length > 0 || (filteredByType[key] ?? []).length === 0) && (
              <AccountSection
                key={key}
                title={label}
                accounts={used[key]}
                getWorth={getAccountWorth}
                getValuation={getValuation}
                onAccountClick={handleAccountClick}
                balanceSummary={sectionTotals[key]}
                hidden={hideAmounts}
              />
            )
          ))}

          {added.length > 0 && (
            <AccountSection
              title="Just added"
              accounts={added}
              getWorth={getAccountWorth}
              getValuation={getValuation}
              onAccountClick={handleAccountClick}
              hidden={hideAmounts}
            />
          )}

          {unused.length > 0 && (
            <Fold title={`Unused (${unused.length})`} text="Nothing recorded, so nothing to check">
              <AccountGrid accounts={unused} getWorth={getAccountWorth} getValuation={getValuation} hidden={hideAmounts} onAccountClick={handleAccountClick} />
            </Fold>
          )}
        </>
      )}

      {/* Account Ledger modal */}
      <Modal
        isOpen={ledgerAccount !== null}
        onClose={() => setLedgerAccount(null)}
        title={ledgerAccount ? `${ledgerAccount.name} — Ledger` : 'Ledger'}
        maxWidth="max-w-lg md:max-w-2xl"
      >
        {ledgerAccount && (
          <div className="flex flex-col gap-5">
            {/* Balance summary */}
            <div className="flex items-center justify-between rounded-2xl bg-brand px-5 py-4">
              <div>
                <p className="text-[11px] text-brand-muted font-medium uppercase tracking-wider">
                  {ledgerValuation?.value != null ? 'Current value' : 'Current Balance'}
                </p>
                <p className="text-2xl font-bold text-white tabular-nums mt-1">
                  {hideAmounts ? MASKED_AMOUNT : formatINR(getAccountWorth(ledgerAccount.id).abs())}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-brand-muted font-medium capitalize">{ledgerAccount.sub_type || ledgerAccount.type}</p>
                <p className="text-[11px] text-[#556d72]">{ledgerAccount.currency ?? 'INR'}</p>
              </div>
            </div>

            {ledgerValuation && (
              <div className="-mt-2 space-y-1 px-1 text-[11px] text-gray-400">
                <ValuationNote valuation={ledgerValuation} owner={ledgerAccount.owner} hidden={hideAmounts} />
                <p>The entries below are money put in.</p>
              </div>
            )}

            {/* Entries */}
            {ledgerLoading ? (
              <div className="py-10 flex items-center justify-center">
                <LoadingSpinner size="h-8 w-8" />
              </div>
            ) : (
              <AccountLedger
                account={ledgerAccount}
                ledger={ledgerEntries}
                onEntryClick={setSelectedTxn}
              />
            )}
          </div>
        )}
      </Modal>

      {/* Transaction Detail modal (opens on top of the ledger when an entry is clicked) */}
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
            onDeleted={() => setSelectedTxn(null)}
            onSelectTransaction={setSelectedTxn}
          />
        )}
      </Modal>
    </div>
  );
}
