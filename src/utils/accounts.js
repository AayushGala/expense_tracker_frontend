import { gainPercent } from './investments';
import { D } from './money';

// The rows of /api/accounts/balances. `balance` is what the entries make it;
// an account valued by investments has a `market_value` too, null while it is
// not known.

/** The account that is worth the gold of the household: a payment into it is for gold. */
const isGoldAccount = (a) => a.type === 'asset' && !a.owner && a.is_active !== false && Boolean(a.valued_by_investments);

/** Whether a transaction can say how many grams of gold it bought: an investment into the gold account. */
export const takesGrams = ({ type, to_account_id }, accounts) => type === 'investment'
  && accounts.some((a) => isGoldAccount(a) && String(a.id) === String(to_account_id));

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
