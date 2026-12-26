import { shortDay } from './orders';
import { D, sum, toNumber, ZERO } from './money';

// Holdings, their history and what is wrong with them, from /api/investments.
// In the API `price_pending` and `pending_units` are about what was paid; what
// a security is worth now is `price`.

const unitsFormatter = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 6 });
const dollarFormatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export const formatUnits = (units) => unitsFormatter.format(toNumber(units));
export const formatUSD = (amount) => dollarFormatter.format(toNumber(amount));

/** "24 Dec", with the year when it is another one: "31 Dec 2025" */
export function priceDay(day, today = new Date()) {
  const year = day.slice(0, 4);
  return year === String(today.getFullYear()) ? shortDay(day) : `${shortDay(day)} ${year}`;
}

// ---- groups ----

export const GROUPS = [
  { key: 'funds', title: 'Mutual funds' },
  { key: 'stocks', title: 'Stocks and ETFs' },
  { key: 'us', title: 'US stocks' },
];

const isFundISIN = (isin) => isin.startsWith('INF');

/**
 * The API does not say what a security is. The ISIN of a fund begins with INF,
 * that of an ETF too: it is told by its symbol on the exchange or its name.
 */
export function groupOf(holding) {
  if (holding.currency === 'USD') return 'us';
  if (!isFundISIN(holding.isin)) return 'stocks';
  const isTraded = holding.symbol || /\.NS$/.test(holding.yahoo_symbol) || /\bETF\b|BEES\b/i.test(holding.name);
  return isTraded ? 'stocks' : 'funds';
}

/** Largest first; what has no value comes last, by name. */
function byValue(a, b) {
  if (a.value == null || b.value == null) {
    return (a.value == null) - (b.value == null) || a.name.localeCompare(b.name);
  }
  return D(b.value).comparedTo(D(a.value)) || a.name.localeCompare(b.name);
}

/** The groups that have something, each with its holdings and what they are worth. */
export function holdingGroups(holdings) {
  return GROUPS.map((group) => {
    const rows = holdings.filter((h) => groupOf(h) === group.key).sort(byValue);
    return { ...group, rows, value: sum(rows.map((h) => h.value)), hasValue: rows.some((h) => h.value != null) };
  }).filter((group) => group.rows.length > 0);
}

/** Everyone's holdings, or those of `owner`, in one list; each knows its owner. */
export function holdingsOf(owners, owner = '') {
  return owners
    .filter((o) => !owner || o.owner === owner)
    .flatMap((o) => o.holdings.map((h) => ({ ...h, owner: o.owner })));
}

// ---- what it is worth, and what was paid ----

/** The part of a holding's units whose cost is known, 0 to 1. */
const knownPart = (h) => {
  const units = D(h.units);
  return h.cost == null || units.lte(0) ? ZERO : units.minus(D(h.pending_units)).div(units);
};

/** What was paid, in rupees; `rate` is what a dollar is counted at. */
const paid = (h, rate) => (h.currency === 'USD' ? D(h.cost).times(D(rate)) : D(h.cost));

/** The gain in percent of what was paid; null when nothing was. */
export function gainPercent(gain, cost) {
  return D(cost).gt(0) ? toNumber(D(gain).div(D(cost)).times(100)) : null;
}

export const holdingGainPercent = (h, rate) => (h.gain == null ? null : gainPercent(h.gain, paid(h, rate)));

/**
 * The sums at the top. `cost` and `gain` are of the same units, those with
 * both a price and a known cost, so that the one is a percentage of the
 * other; `knownPercent` says how much of the value that is.
 */
export function investmentTotals(holdings, rate) {
  const priced = holdings.filter((h) => h.value != null);
  const known = priced.filter((h) => h.gain != null);
  const value = sum(priced.map((h) => h.value));
  const cost = sum(known.map((h) => paid(h, rate)));
  const gain = sum(known.map((h) => h.gain));
  const knownValue = sum(known.map((h) => D(h.value).times(knownPart(h))));
  const isAllKnown = known.length === priced.length && known.every((h) => D(h.pending_units).isZero());
  return {
    value,
    cost,
    gain,
    gainPercent: gainPercent(gain, cost),
    hasValue: priced.length > 0,
    hasCost: known.length > 0,
    knownPercent: isAllKnown ? 100 : value.gt(0) ? toNumber(knownValue.div(value).times(100)) : 0,
    isAllKnown,
    unpriced: holdings.length - priced.length,
  };
}

/** "+16.0%", "−0.4%" */
export function signedPercent(percent) {
  const text = Math.abs(percent).toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  if (text === '0.0') return '0.0%';
  return `${percent < 0 ? '−' : '+'}${text}%`;
}

/** "+₹1,600", "−₹400"; `money` writes the amount without a sign. */
export function signedMoney(amount, money) {
  const text = money(D(amount).abs());
  if (D(amount).isZero()) return text;
  return `${D(amount).lt(0) ? '−' : '+'}${text}`;
}

/** The day most prices are of, and of equally many the later one; null without prices. */
export function commonPriceDate(holdings) {
  const counts = new Map();
  for (const { price_date: day } of holdings) {
    if (day) counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  const [most] = [...counts].sort(([a, n], [b, m]) => m - n || b.localeCompare(a));
  return most?.[0] ?? null;
}

/** Why a holding has no value; '' when it has one. */
export function noValueReason(h, sourceless) {
  if (h.value != null) return '';
  if (D(h.units).lt(0)) return 'Earlier units are missing';
  if (h.price != null) return 'Waiting for the dollar rate';
  return sourceless.has(h.isin) ? 'No price' : 'Price pending';
}

// ---- the value over time ----

/**
 * One point a day: the value of everyone, or of `owner`. On a day that
 * someone's prices were not asked their last value counts on.
 */
export function valueHistory(owners, owner = '') {
  const shown = owners.filter((o) => !owner || o.owner === owner);
  const days = [...new Set(shown.flatMap((o) => o.days.map((d) => d.date)))].sort();
  const last = shown.map(() => ZERO);
  const next = shown.map(() => 0);
  return days.map((date) => {
    shown.forEach((o, i) => {
      if (o.days[next[i]]?.date !== date) return;
      last[i] = D(o.days[next[i]].value);
      next[i] += 1;
    });
    return { date, time: new Date(`${date}T00:00:00`).getTime(), value: toNumber(sum(last)) };
  });
}

/**
 * The lowest and highest amount of the chart: at least a tenth of the value
 * apart, so that a quiet week does not look like a wild one.
 */
export function valueRange(points) {
  const values = points.map((p) => p.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const room = Math.max((high - low) * 0.15, (high * 0.1 - (high - low)) / 2, 1);
  return [Math.max(0, low - room), high + room];
}

// ---- what needs attention ----

const MAIL_KINDS = {
  demat: 'Demat transactions',
  coin: 'Coin allotment report',
  contract_note: 'Contract note',
  statement: 'Monthly statement',
  us_note: 'US contract note',
};

export const mailKind = (kind) => MAIL_KINDS[kind] ?? 'Investment mail';

const ERROR = /^error:\s*/;

/** The newest difference of each holding: the statement of a later month says it again. */
function newestDifferences(differences) {
  const newest = new Map();
  for (const d of differences) {
    const key = `${d.owner}:${d.isin}`;
    if (!newest.has(key) || newest.get(key).date <= d.date) newest.set(key, d);
  }
  return [...newest.values()];
}

/**
 * What a person should look at. `symbols` are the securities whose price
 * nobody gives: those without a source, and those whose Yahoo symbol brought
 * nothing (`tried`). As long as AMFI's file was not read, a fund without a
 * price is not one of them.
 */
export function attention(checks, holdings) {
  const { last_run: lastRun = '', last_status: status = '' } = checks?.prices ?? {};
  const failed = ERROR.test(status) ? status.replace(ERROR, '').split('; ') : [];
  const fundsWereAsked = lastRun !== '' && !failed.some((f) => f.startsWith('AMFI:'));
  const symbols = (checks?.no_price_source ?? [])
    .filter((s) => fundsWereAsked || !isFundISIN(s.isin))
    .map((s) => ({ isin: s.isin, name: s.name, tried: '' }));
  for (const h of holdings) {
    const isRefused = h.yahoo_symbol && failed.some((f) => f.startsWith(`${h.yahoo_symbol}: `));
    if (isRefused && (h.price == null || h.price_stale) && !symbols.some((s) => s.isin === h.isin)) {
      symbols.push({ isin: h.isin, name: h.name, tried: h.yahoo_symbol });
    }
  }
  // What can be mended by another symbol is said beside its form.
  const failures = failed.filter((f) => !symbols.some((s) => s.tried && f.startsWith(`${s.tried}: `)));
  const differences = newestDifferences(checks?.differences ?? []);
  const mails = checks?.mails ?? [];
  return {
    differences,
    mails,
    symbols,
    failures,
    isEmpty: differences.length + mails.length + symbols.length + failures.length === 0,
  };
}
