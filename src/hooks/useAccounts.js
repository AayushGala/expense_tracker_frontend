import { useCallback, useMemo } from 'react';
import { useData } from '../context/DataContext';
import api from '../api/client';
import { useApiResource } from './useApiResource';
import { D, ZERO } from '../utils/money';
import { valuationOf, worthOf } from '../utils/accounts';

// Account list/grouping comes from the (light) in-context accounts array;
// balances + net worth are computed server-side (/api/accounts/balances/) so
// the heavy entries array no longer needs to live in memory. Per-account
// ledgers are fetched on demand by the consumer via api.getAccountLedger().
export function useAccounts() {
  const { accounts, dataVersion } = useData();

  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a._removed),
    [accounts]
  );

  const accountsByType = useMemo(() => {
    const grouped = { asset: [], liability: [], receivable: [] };
    for (const account of activeAccounts) {
      const key = account.type;
      if (Object.prototype.hasOwnProperty.call(grouped, key)) {
        grouped[key].push(account);
      }
    }
    return grouped;
  }, [activeAccounts]);

  const { data, isLoading } = useApiResource(
    () => api.getAccountBalances(),
    [dataVersion ?? 0],
  );

  // Keep the Decimal contract the components expect (AmountDisplay / sum()).
  // The balance is what the entries make it; the worth is what counts in
  // totals: the market value of an account valued by investments.
  const { rows, balances, worths } = useMemo(() => {
    const list = data?.balances ?? [];
    return {
      rows: new Map(list.map((b) => [b.account_id, b])),
      balances: new Map(list.map((b) => [b.account_id, D(b.balance)])),
      worths: new Map(list.map((b) => [b.account_id, worthOf(b)])),
    };
  }, [data]);

  const netWorth = useMemo(() => D(data?.net_worth ?? 0), [data]);

  // Which accounts have any entries (used to warn before delete). Server flags
  // this so we don't need the entries array in memory.
  const accountsWithEntries = useMemo(() => {
    const set = new Set();
    for (const b of data?.balances ?? []) {
      if (b.has_entries) set.add(b.account_id);
    }
    return set;
  }, [data]);

  // Nothing recorded, so nothing to check. Only what the server says so of: it
  // leaves out inactive accounts, and before it answers nothing is known. An
  // account with a market value counts, so it is not unused.
  const isUnused = useCallback(
    (accountId) => rows.has(accountId) && !accountsWithEntries.has(accountId) && rows.get(accountId).market_value == null,
    [rows, accountsWithEntries]
  );

  const getAccountBalance = useCallback(
    (accountId) => balances.get(accountId) ?? ZERO,
    [balances]
  );

  const getAccountWorth = useCallback(
    (accountId) => worths.get(accountId) ?? ZERO,
    [worths]
  );

  const getValuation = useCallback((accountId) => valuationOf(rows.get(accountId)), [rows]);

  return {
    accounts: activeAccounts,
    accountsByType,
    worths,
    netWorth,
    getAccountBalance,
    getAccountWorth,
    getValuation,
    accountsWithEntries,
    isUnused,
    hasBalances: data !== null,
    isLoading,
  };
}
