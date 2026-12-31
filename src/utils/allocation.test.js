import { describe, it, expect } from 'vitest';
import {
  bucketRows, classRows, directPart, divisionOf, emptyBuckets, isUnread, readComposition, shareOf, sharePercent, sourcesOf,
} from './allocation';

const NAMES = ['large', 'mid', 'small', 'international', 'debt', 'cash', 'gold', 'silver', 'other', 'unclassified'];
const division = (values, holdings = {}) => ({
  value: Object.values(values).reduce((a, b) => a + b, 0).toFixed(2),
  buckets: NAMES.map((bucket) => ({ bucket, value: (values[bucket] ?? 0).toFixed(2), holdings: holdings[bucket] ?? [] })),
});

describe('the buckets', () => {
  const d = division({ large: 500, small: 100, debt: 350, cash: -50, gold: 100 });
  const rows = bucketRows(d);

  it('are those with something in them, in their order', () => {
    expect(rows.map((r) => [r.key, r.percent])).toEqual([['large', 50], ['small', 10], ['debt', 35], ['cash', -5], ['gold', 10]]);
    expect(emptyBuckets(rows)).toEqual(['Mid cap', 'International', 'Silver', 'Other']);
  });

  it('add up by asset class', () => {
    expect(classRows(rows, d.value).map((c) => [c.title, c.value.toString(), c.percent, c.parts.length])).toEqual([
      ['Indian equity', '600', 60, 2], ['Debt & cash', '300', 30, 2], ['Gold & silver', '100', 10, 1],
    ]);
  });

  it('are unread as long as all is unclassified', () => {
    expect(isUnread(bucketRows(division({ unclassified: 10 })))).toBe(true);
    expect(isUnread(bucketRows(division({ unclassified: 10, gold: 1 })))).toBe(false);
  });
});

it('is of one owner, or of all', () => {
  const allocation = { all: { value: '3' }, owners: [{ owner: 'Asha', value: '1' }] };
  expect(divisionOf(allocation).value).toBe('3');
  expect(divisionOf(allocation, 'Asha').value).toBe('1');
  expect(divisionOf(allocation, 'Ravi')).toBeNull();
  expect(divisionOf({ ...allocation, owners: [...allocation.owners, { owner: '', value: '2' }] }, '').value).toBe('2');
  expect(divisionOf(null)).toBeNull();
});

it('writes a share with one decimal', () => {
  expect([46.24, 100, 0, 0.04, -5, null].map(sharePercent)).toEqual(['46.2%', '100.0%', '0.0%', '<0.1%', '−5.0%', '–']);
  expect(shareOf('1', '0')).toBeNull();
});

it('names the days of what is held only', () => {
  const securities = [
    { isin: 'A', source: 'advisorkhoj', date: '2026-11-30' }, { isin: 'B', source: 'advisorkhoj', date: '2026-10-31' },
    { isin: 'C', source: 'amfi_sizes', date: '2026-06-30' }, { isin: 'D', source: 'manual', date: null },
    { isin: 'E', source: 'rule', date: null },
  ];
  const of = (...isins) => sourcesOf({ securities }, division({ large: 1 }, { large: isins.map((isin) => ({ isin })) }));
  expect(of('A', 'B', 'C', 'E')).toEqual({ portfolios: '31 Oct 2026 to 30 Nov 2026', sizes: '30 Jun 2026', manual: [] });
  expect(of('A', 'D')).toEqual({ portfolios: '30 Nov 2026', sizes: '', manual: [securities[3]] });
});

it('tells how much of a company is held directly', () => {
  expect([['10', '0.00'], ['10', '4'], ['10', '10']].map(([value, direct]) => directPart({ value, direct }))).toEqual(['none', 'part', 'all']);
});

describe('a composition by hand', () => {
  it('is there once it adds up to 100, without what is empty or zero', () => {
    expect(readComposition({ large: ' 60.1 ', debt: '39.9', gold: '', cash: '0' })).toEqual({ total: 100, error: '', composition: { large: '60.1', debt: '39.9' } });
    expect(readComposition({ large: '60' })).toEqual({ total: 60, error: '', composition: null });
    expect(readComposition({})).toEqual({ total: 0, error: '', composition: null });
  });

  it('says what is no percentage', () => {
    for (const text of ['-5', '1.234', 'ten', '1e2']) {
      expect(readComposition({ large: '100', debt: text })).toMatchObject({ total: null, composition: null, error: expect.stringContaining(text) });
    }
  });
});
