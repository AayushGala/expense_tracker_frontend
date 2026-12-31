import { isoDay, shortDay } from './orders';
import { D, sum, toNumber, ZERO } from './money';

// Holdings, their returns, what was sold, their history and what is wrong
// with them, from /api/investments. `cost_pending` and `cost_pending_units`
// are about what was paid; what a security is worth now is `price`. Amounts
// are in rupees, but for `cost`, `average_price`, `price` and the
// `..._in_currency` ones. The server works out every return.

const unitsFormatter = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 6 });
const dollarFormatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export const formatUnits = (units) => unitsFormatter.format(toNumber(units));
export const formatUSD = (amount) => dollarFormatter.format(toNumber(amount));

/** "24 Dec", with the year when it is another one: "31 Dec 2025" */
export function priceDay(day, today = new Date()) {
  const year = day.slice(0, 4);
  return year === String(today.getFullYear()) ? shortDay(day) : fullDay(day);
}

/** "24 Dec 2026", where years are compared. */
export const fullDay = (day) => `${shortDay(day)} ${day.slice(0, 4)}`;

// ---- groups ----

export const GROUPS = [
  { key: 'funds', title: 'Mutual funds', kinds: ['fund'] },
  { key: 'stocks', title: 'Stocks & ETFs', kinds: ['stock', 'etf', 'bond'] },
  { key: 'us', title: 'US stocks', kinds: ['us'] },
  { key: 'gold', title: 'Gold', kinds: ['gold'] },
];

// What the household owns together, the gold, has the owner ''. Where one owner
// can be picked, null is everyone.

/** What to call an owner. */
export const ownerLabel = (owner) => owner || 'Shared';

const isOf = (owner) => (o) => owner == null || o.owner === owner;

/** Everyone's holdings, or those of `owner`, in one list; each knows its owner. */
export function holdingsOf(owners, owner = null) {
  return owners
    .filter(isOf(owner))
    .flatMap((o) => o.holdings.map((h) => ({ ...h, owner: o.owner })));
}

// ---- gold ----

export const GOLD_NOTE = 'IBJA rate for 999 gold, without GST and making charges.';

/** Of physical gold a unit is a gram, and so its price is that of a gram. */
export const isGold = (h) => h.kind === 'gold';

/** "5 g" of gold, else the units. */
export const formatQuantity = (h) => (isGold(h) ? `${formatUnits(h.units)} g` : formatUnits(h.units));

/** A purchase of gold in the fields of a holding, for its return and why there is none. */
export const purchaseAsHolding = (p) => ({
  units: p.grams, invested: p.amount, first_bought: p.date, price: null,
  value: p.value, gain: p.gain, absolute_return: p.absolute_return, xirr: p.xirr,
});

/** The date in India, wherever the browser is: the server takes no later one. */
export const todayInIndia = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

// ---- returns ----

/** The two ways to say what came of the money: a yearly rate, or percent of what was paid. */
export const RETURN_MODES = [{ key: 'xirr', label: 'XIRR' }, { key: 'absolute', label: 'Absolute' }];

export const returnLabel = (mode) => RETURN_MODES.find((m) => m.key === mode).label;

/** The return of a holding, a group or an owner, in percent; null when it is not known. */
export const returnOf = (figures, mode) => (mode === 'absolute' ? figures.absolute_return : figures.xirr);

/** The gain in percent of what was paid; null when nothing was. */
export function gainPercent(gain, cost) {
  return gain != null && D(cost).gt(0) ? toNumber(D(gain).div(D(cost)).times(100)) : null;
}

/**
 * What came of `holdings`, all of them or those of one of GROUPS; null when
 * there are none. `whole` is where the server says it: an owner, or `all` of
 * the household. An amount is null when it is not known of any holding.
 */
export function performance(whole, holdings, group = null) {
  const rows = holdings.filter((h) => !group || group.kinds.includes(h.kind));
  if (rows.length === 0) return null;
  const figures = group ? whole.groups[group.key] : whole;
  const known = (key) => (rows.some((h) => h[key] != null) ? figures[key] : null);
  return {
    rows,
    value: known('value'),
    invested: known('invested'),
    gain: known('gain'),
    absolute_return: figures.absolute_return,
    xirr: figures.xirr,
    incomplete: figures.incomplete,
    unpriced: rows.filter((h) => h.value == null).length,
    costUnknown: rows.filter((h) => noCostReason(h) || h.cost_pending).length,
  };
}

/** Why it is not known what a holding cost; '' when some of it is. */
export function noCostReason(h) {
  if (h.invested != null) return '';
  return h.cost == null ? 'What was paid is not known yet' : 'The dollar rate of the day it was bought is not known yet';
}

const NO_YEARLY_RETURN = 'No yearly return can be worked out from these dates and amounts';
const isBoughtToday = (h, today) => h.first_bought != null && h.first_bought >= isoDay(today);

/** Why a holding has no return; '' when it has one. */
export function noReturnReason(h, mode, sourceless, today = new Date()) {
  if (returnOf(h, mode) != null) return '';
  const known = noValueReason(h, sourceless) || noCostReason(h);
  if (known) return known;
  if (mode === 'absolute') return 'Nothing was paid for it';
  if (h.cost_pending) return 'What was paid for some of the units is not known yet';
  if (h.first_bought == null) return 'It is not known when all of it was bought';
  return isBoughtToday(h, today) ? 'Held for less than a day' : NO_YEARLY_RETURN;
}

/** The same for what `performance` gives. */
export function noTotalReturnReason(total, mode, today = new Date()) {
  if (returnOf(total, mode) != null) return '';
  if (total.value == null) return 'There are no prices yet';
  if (total.gain == null) return 'What was paid is not known yet';
  if (mode === 'absolute') return 'Nothing was paid for it';
  if (total.incomplete) return 'Too little is known of what was paid, and when';
  return total.rows.every((h) => isBoughtToday(h, today)) ? 'Held for less than a day' : NO_YEARLY_RETURN;
}

// ---- what was sold ----

/** Of everyone or of `owner`: the securities that are no longer held, and their totals. */
export function soldOf(owners, owner = null) {
  const shown = owners.filter(isOf(owner));
  const rows = shown.flatMap((o) => o.sold.map((s) => ({
    ...s, owner: o.owner, absolute_return: gainPercent(s.realised_gain, s.invested),
  })));
  const total = (key) => sum(shown.map((o) => o[key]));
  return {
    rows,
    invested: total('invested'),
    proceeds: total('proceeds'),
    realisedGain: total('realised_gain'),
    unknown: rows.filter((s) => s.realised_gain == null).length,
  };
}

const daysFrom = (from, to) => Math.round((new Date(`${to}T00:00:00`) - new Date(`${from}T00:00:00`)) / 86400000);

/** How many days ago something was bought. */
export const daysHeld = (firstBought, today = new Date()) => daysFrom(firstBought, isoDay(today));

/** Why something that was sold has no return; '' when it has one. */
export function noSoldReturnReason(s, mode) {
  if (returnOf(s, mode) != null) return '';
  if (s.realised_gain == null) return 'Not all of its purchases and sales are known';
  if (mode === 'absolute') return 'Nothing was paid for it';
  // The server gives none below that.
  const isShort = s.first_bought && daysFrom(s.first_bought, s.last_sold) < 30;
  return isShort ? 'Held for less than 30 days, too short for a yearly return' : NO_YEARLY_RETURN;
}

// ---- sorting ----

const numberOf = (v) => (v == null ? null : toNumber(v));

/** What a list can be sorted by. */
const SORT_VALUES = {
  value: (h) => numberOf(h.value),
  gain: (h) => numberOf(h.gain),
  return: (row, mode) => numberOf(returnOf(row, mode)),
  invested: (row) => numberOf(row.invested),
  proceeds: (s) => numberOf(s.proceeds),
  realised_gain: (s) => numberOf(s.realised_gain),
  last_sold: (s) => s.last_sold,
};

/** `sort` is { key, isAscending }. What is not known comes last either way; equal ones go by name. */
export function sortRows(rows, { key, isAscending }, mode) {
  const valueOf = (row) => SORT_VALUES[key](row, mode);
  return [...rows].sort((a, b) => {
    const [x, y] = [valueOf(a), valueOf(b)];
    if (x == null || y == null) return (x == null) - (y == null) || a.name.localeCompare(b.name);
    const order = x < y ? -1 : x > y ? 1 : 0;
    return (isAscending ? order : -order) || a.name.localeCompare(b.name);
  });
}

/** The sort after a press on a column: the largest first, and the other way round at a second press. */
export const nextSort = (sort, key) => ({ key, isAscending: sort.key === key && !sort.isAscending });

// ---- trades ----

const PLAIN_TYPES = { buy: 'Bought', sell: 'Sold', opening: 'Held at the start', remove: 'Taken out' };

/**
 * An entry of /trades from the side of `security`: what happened in plain
 * words, and how many units (null: a demerger leaves them as they are).
 */
export function tradeWords(trade, security) {
  const { type, units } = trade;
  if (type === 'convert' || type === 'demerger') {
    if (trade.isin !== security) {
      return { title: `Came from ${type === 'demerger' ? 'the demerger of ' : ''}${trade.name}`, units: trade.to_units };
    }
    return type === 'demerger'
      ? { title: `Demerger, ${trade.to_name} came out of it`, units: null }
      : { title: `Became ${trade.to_name}`, units };
  }
  // The depository told only that units moved.
  if (trade.source === 'cdsl' && trade.amount == null) return { title: type === 'buy' ? 'Units came in' : 'Units went out', units };
  return { title: PLAIN_TYPES[type] ?? type, units };
}

// ---- words ----

/** Green for a gain, red for a loss. */
export function gainColor(amount) {
  const n = D(amount);
  return n.isZero() ? 'text-gray-500' : n.gt(0) ? 'text-emerald-700' : 'text-rose-600';
}

/** "+16.0%", "−0.4%" */
export function signedPercent(percent) {
  const n = toNumber(percent);
  const text = Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  if (text === '0.0') return '0.0%';
  return `${n < 0 ? '−' : '+'}${text}%`;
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

/** Why a holding has no value; '' when it has one. `sourceless` has the ISINs nobody gives a price for. */
export function noValueReason(h, sourceless) {
  if (h.value != null) return '';
  if (D(h.units).lt(0)) return 'Earlier units are missing';
  if (h.price != null) return 'Waiting for the dollar rate';
  return h.no_price_expected || sourceless.has(h.isin) ? 'No price' : 'No price yet';
}

// ---- the value over time ----

/**
 * One point a day: the value of everyone, or of `owner`. On a day that
 * someone's prices were not asked their last value counts on.
 */
export function valueHistory(owners, owner = null) {
  const shown = owners.filter(isOf(owner));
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

/** What did not come and why, the same reason once: [{ error, names }] */
function byError(failures, nameOf) {
  const groups = new Map();
  for (const f of failures) groups.set(f.error, [...(groups.get(f.error) ?? []), ...(f.security ? [nameOf(f)] : [])]);
  return [...groups].map(([error, names]) => ({ error, names }));
}

/** Of what the funds hold and how large the companies are, not of a price. */
export const isContentFailure = (f) => f.source === 'advisorkhoj' || f.source === 'amfi_sizes';

/**
 * What a person should look at. `symbols` are the securities whose price
 * nobody gives: those without a source, and those whose symbol brought nothing
 * (`tried`, and why in `error`). `source` is who is asked with a symbol: 'nse'
 * for a bond, which Yahoo Finance does not have, else 'yahoo'. A failure of the last refresh says
 * nothing any more once the security was sold, has another symbol or needs
 * no price. `compositions` are the securities of which it is not known what
 * they are made of, and `contentFailures` what did not come of the others.
 */
export function attention(checks, holdings) {
  const held = new Map(holdings.map((h) => [h.isin, h]));
  const nameOf = (f) => held.get(f.security).name || f.symbol;
  const allFailed = checks?.last_refresh?.failed ?? [];
  const compositions = checks?.no_composition ?? [];
  const unknown = new Set(compositions.map((s) => s.isin));
  const contentFailures = byError(
    allFailed.filter((f) => isContentFailure(f) && (!f.security || (held.has(f.security) && !unknown.has(f.security)))),
    nameOf,
  );
  const failed = allFailed.filter((f) => {
    if (isContentFailure(f)) return false;
    const h = held.get(f.security);
    return !f.security || (h && (h.nse_symbol || h.yahoo_symbol) === f.symbol && !h.no_price_expected);
  });
  const sourceOf = (isin) => (held.get(isin)?.kind === 'bond' ? 'nse' : 'yahoo');
  // Gold has one source and no symbol.
  const isMendable = (f) => {
    const h = held.get(f.security);
    return Boolean(h) && !isGold(h) && (h.price == null || h.price_stale);
  };
  const symbols = [
    ...(checks?.no_price_source ?? []).map((s) => ({ isin: s.isin, name: s.name, source: sourceOf(s.isin), tried: '', error: '' })),
    ...failed.filter(isMendable).map((f) => ({
      isin: f.security, name: nameOf(f), source: sourceOf(f.security), tried: f.symbol, error: f.error,
    })),
  ];
  // What can be mended by another symbol is said beside its form.
  const failures = byError(failed.filter((f) => !isMendable(f)), nameOf);
  const differences = checks?.differences ?? [];
  const mails = checks?.mails ?? [];
  return {
    differences,
    mails,
    symbols,
    failures,
    compositions,
    contentFailures,
    isEmpty: [differences, mails, symbols, failures, compositions, contentFailures].every((list) => list.length === 0),
  };
}
