import { gainPercent } from './investments';
import { D } from './money';

// The rows of /api/accounts/balances. `balance` is what the entries make it;
// an account valued by investments has a `market_value` too, null while it is
// not known.

/** What an account counts for in every total, as in the server's net worth. */
export const worthOf = (row) => D(row.market_value ?? row.balance);

/**
 * What an account valued by investments is worth beside the money put in;
 * null for any other account. `value`, `gain` and `percent` are null when not known.
 */
export function valuationOf(row) {
  if (!row?.valued_by_investments) return null;
  const putIn = D(row.balance);
  const isKnown = row.market_value != null;
  const gain = isKnown ? D(row.market_value).minus(putIn) : null;
  return {
    putIn,
    value: isKnown ? D(row.market_value) : null,
    gain,
    percent: gainPercent(gain, putIn),
    isIncomplete: Boolean(row.market_value_incomplete),
  };
}
