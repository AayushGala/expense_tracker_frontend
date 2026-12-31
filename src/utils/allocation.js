import { fullDay } from './investments';
import { D, sum, toNumber } from './money';

// How much of the money is in large, mid and small companies, debt, gold and
// so on, from /api/investments/allocation. The server looks inside the funds
// and adds up; this only groups, names and colours what it gives.

/**
 * In the order of the bar. Each class has its hue, and its buckets are steps of
 * it. `isLight` is for a colour that needs dark text on it.
 */
export const BUCKETS = [
  { key: 'large', title: 'Large cap', color: '#0f4a96' },
  { key: 'mid', title: 'Mid cap', color: '#338ced', isLight: true },
  { key: 'small', title: 'Small cap', color: '#84b9f3', isLight: true },
  { key: 'international', title: 'International', color: '#6a4ce2' },
  { key: 'debt', title: 'Debt', color: '#008f74' },
  { key: 'cash', title: 'Cash', color: '#5cc4aa', isLight: true },
  { key: 'gold', title: 'Gold', color: '#c98500', isLight: true },
  { key: 'silver', title: 'Silver', color: '#94a3b8', isLight: true },
  { key: 'other', title: 'Other', color: '#d6487e' },
  {
    key: 'unclassified', title: 'Unclassified', isLight: true, isUnknown: true,
    color: 'repeating-linear-gradient(135deg, #f59e0b 0 3px, #fde68a 3px 6px)',
  },
];

const CLASSES = [
  { key: 'equity', title: 'Indian equity', buckets: ['large', 'mid', 'small'] },
  { key: 'international', title: 'International', buckets: ['international'] },
  { key: 'fixed', title: 'Debt & cash', buckets: ['debt', 'cash'] },
  { key: 'metals', title: 'Gold & silver', buckets: ['gold', 'silver'] },
  { key: 'other', title: 'Other', buckets: ['other'] },
  { key: 'unclassified', title: 'Unclassified', buckets: ['unclassified'], isUnknown: true },
];

/** The buckets that a person can say something is made of. */
export const KNOWN_BUCKETS = BUCKETS.filter((b) => !b.isUnknown);

/** The part of the answer that is about `owner`, or about everyone (null); null when there is none. */
export function divisionOf(allocation, owner = null) {
  if (!allocation) return null;
  return owner == null ? allocation.all : allocation.owners.find((o) => o.owner === owner) ?? null;
}

/** `part` in percent of `whole`; null when there is no whole. */
export const shareOf = (part, whole) => (D(whole).gt(0) ? toNumber(D(part).div(D(whole)).times(100)) : null);

/** "46.2%"; what is there but rounds to nothing is "<0.1%". */
export function sharePercent(percent) {
  if (percent == null) return '–';
  const size = Math.abs(percent);
  if (size > 0 && size < 0.05) return '<0.1%';
  return `${percent < 0 ? '−' : ''}${size.toFixed(1)}%`;
}

/** What is in each bucket, without the empty ones: { ...bucket, value, percent, holdings }. */
export function bucketRows(division) {
  const given = new Map(division.buckets.map((b) => [b.bucket, b]));
  return BUCKETS
    .map((bucket) => ({ ...bucket, value: given.get(bucket.key)?.value ?? '0', holdings: given.get(bucket.key)?.holdings ?? [] }))
    .filter((row) => !D(row.value).isZero())
    .map((row) => ({ ...row, percent: shareOf(row.value, division.value) }));
}

/** The titles of the buckets with nothing in them; not "Unclassified", where that is good. */
export function emptyBuckets(rows) {
  const filled = new Set(rows.map((row) => row.key));
  return KNOWN_BUCKETS.filter((b) => !filled.has(b.key)).map((b) => b.title);
}

/** The same by asset class: { key, title, value, percent, parts }, `parts` being its rows. */
export function classRows(rows, whole) {
  return CLASSES
    .map((c) => ({ ...c, parts: rows.filter((row) => c.buckets.includes(row.key)) }))
    .filter((c) => c.parts.length > 0)
    .map((c) => {
      const value = sum(c.parts.map((row) => row.value));
      return { ...c, value, percent: shareOf(value, whole) };
    });
}

/** Whether nothing is known yet of what anything is made of. */
export const isUnread = (rows) => rows.every((row) => row.isUnknown);

/** "30 Nov 2026", or "31 Oct 2026 to 30 Nov 2026" when not all are of one day; '' without days. */
function daysWords(days) {
  const sorted = days.filter(Boolean).sort();
  if (sorted.length === 0) return '';
  const [first, last] = [sorted[0], sorted[sorted.length - 1]];
  return first === last ? fullDay(last) : `${fullDay(first)} to ${fullDay(last)}`;
}

/** Where the figures of `division` are from: the days, in words, and what a person entered. */
export function sourcesOf(allocation, division) {
  const held = new Set(division.buckets.flatMap((b) => b.holdings.map((h) => h.isin)));
  const from = (source) => allocation.securities.filter((s) => s.source === source && held.has(s.isin));
  return {
    portfolios: daysWords(from('advisorkhoj').map((s) => s.date)),
    sizes: daysWords(from('amfi_sizes').map((s) => s.date)),
    manual: from('manual'),
  };
}

/** What part of a company is held directly: 'none', 'part' or 'all'. */
export function directPart({ value, direct }) {
  if (!D(direct).gt(0)) return 'none';
  return D(direct).gte(D(value)) ? 'all' : 'part';
}

const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;

/**
 * What a person typed for each bucket: `total`, what is wrong with it, or the
 * `composition` to save, once it adds up to 100.
 */
export function readComposition(fields) {
  const filled = Object.entries(fields).map(([key, text]) => [key, text.trim()]).filter(([, text]) => text !== '');
  const wrong = filled.find(([, text]) => !PERCENT.test(text));
  if (wrong) return { total: null, error: `“${wrong[1]}” is no percentage with at most 2 decimal places`, composition: null };
  const total = sum(filled.map(([, text]) => text));
  const composition = total.eq(100) ? Object.fromEntries(filled.filter(([, text]) => D(text).gt(0))) : null;
  return { total: toNumber(total), error: '', composition };
}
