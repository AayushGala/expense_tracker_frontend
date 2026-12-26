import { describe, it, expect } from 'vitest';
import {
  attention, commonPriceDate, formatUnits, holdingGainPercent, holdingGroups, holdingsOf, investmentTotals,
  noValueReason, priceDay, signedMoney, signedPercent, valueHistory, valueRange,
} from './investments';

const holding = (values) => ({
  isin: 'INF000X01AA3', name: 'Sample Fund', symbol: '', kind: 'fund', currency: 'INR', units: '100', cost: '1000.00',
  average_price: '10.00', cost_pending_units: '0', cost_pending: false, yahoo_symbol: '', price: '12.00',
  price_date: '2026-12-24', price_stale: false, no_price_expected: false, value: '1200.00', gain: '200.00', ...values,
});
const US = holding({
  isin: 'US:AAPL', name: 'Apple', symbol: 'AAPL', kind: 'us', yahoo_symbol: 'AAPL', currency: 'USD', units: '1', cost: '100.00',
  price: '110.00', value: '9900.00', gain: '900.00',
});
const NO_COST = { cost: null, average_price: null, gain: null, cost_pending_units: '100', cost_pending: true };
const NO_PRICE = { price: null, price_date: null, value: null, gain: null };

describe('groups', () => {
  it('go by the kind that the server gives', () => {
    const kinds = ['us', 'bond', 'stock', 'etf', 'fund'].map((kind) => holding({ kind, name: kind }));
    expect(holdingGroups(kinds).map((g) => [g.key, g.rows.map((h) => h.name)])).toEqual([
      ['funds', ['fund']], ['stocks', ['bond', 'etf', 'stock']], ['us', ['us']],
    ]);
  });

  it('are sorted by value, what has none last, and leaves out the empty ones', () => {
    const groups = holdingGroups([
      holding({ name: 'None', ...NO_PRICE }), holding({ name: 'Small', value: '900.00' }), holding({ name: 'Large', value: '10000.00' }), US,
    ]);
    expect(groups.map((g) => [g.title, g.value.toString()])).toEqual([['Mutual funds', '10900'], ['US stocks', '9900']]);
    expect(groups[0].rows.map((h) => h.name)).toEqual(['Large', 'Small', 'None']);
  });

  it('are of everyone or of one owner', () => {
    const owners = [{ owner: 'Asha', holdings: [holding()] }, { owner: 'Ravi', holdings: [US] }];
    expect(holdingsOf(owners).map((h) => h.owner)).toEqual(['Asha', 'Ravi']);
    expect(holdingsOf(owners, 'Ravi').map((h) => h.name)).toEqual(['Apple']);
  });
});

describe('investmentTotals', () => {
  const plain = (t) => ({ ...t, value: t.value.toString(), cost: t.cost.toString(), gain: t.gain.toString() });

  it('counts dollars at the rate, the cost too', () => {
    expect(plain(investmentTotals([holding(), US], '90.00'))).toEqual({
      value: '11100', cost: '10000', gain: '1100', gainPercent: 11, hasValue: true, hasCost: true,
      knownPercent: 100, isAllKnown: true, unpriced: 0,
    });
    expect(holdingGainPercent(US, '90.00')).toBe(10);
  });

  it('gives the gain of the known part alone, and how much of the value that is', () => {
    // 50 of the 100 units: 600 of 2,400 rupees.
    const part = holding({ cost: '500.00', cost_pending_units: '50', gain: '100.00' });
    const totals = plain(investmentTotals([part, holding(NO_COST)], null));
    expect(totals).toMatchObject({ value: '2400', cost: '500', gain: '100', gainPercent: 20, knownPercent: 25, isAllKnown: false });
  });

  it('leaves out what has no price, its cost too', () => {
    const totals = plain(investmentTotals([holding(), holding(NO_PRICE)], null));
    expect(totals).toMatchObject({ value: '1200', cost: '1000', gain: '200', unpriced: 1, isAllKnown: true });
  });

  it('has no gain when no cost is known, and no percentage of nothing', () => {
    expect(investmentTotals([holding(NO_COST)], null)).toMatchObject({ hasCost: false, knownPercent: 0, isAllKnown: false });
    expect(investmentTotals([holding(NO_PRICE)], null)).toMatchObject({ hasValue: false, hasCost: false });
    expect(holdingGainPercent(holding({ cost: '0.00', gain: '1200.00' }))).toBeNull();
  });
});

describe('words', () => {
  it('writes units, days and signed amounts', () => {
    expect(formatUnits('1500.250')).toBe('1,500.25');
    expect(priceDay('2026-12-24', new Date(2026, 11, 26))).toBe('24 Dec');
    expect(priceDay('2025-12-24', new Date(2026, 11, 26))).toBe('24 Dec 2025');
    expect([16.04, -0.42, 0.01].map(signedPercent)).toEqual(['+16.0%', '−0.4%', '0.0%']);
    const money = (v) => `₹${v}`;
    expect(['200.00', '-200.00', '0.00'].map((v) => signedMoney(v, money))).toEqual(['+₹200', '−₹200', '₹0']);
  });

  it('takes the day of most prices, the later one of two', () => {
    const on = (...days) => commonPriceDate(days.map((price_date) => ({ price_date })));
    expect(on('2026-12-23', '2026-12-24', '2026-12-23', null)).toBe('2026-12-23');
    expect(on('2026-12-23', '2026-12-24')).toBe('2026-12-24');
    expect(on(null)).toBeNull();
  });

  it('says why there is no value', () => {
    const none = new Set(['INF000X01AA3']);
    expect(noValueReason(holding(), none)).toBe('');
    expect(noValueReason(holding(NO_PRICE), none)).toBe('No price');
    expect(noValueReason(holding(NO_PRICE), new Set())).toBe('No price yet');
    expect(noValueReason(holding({ ...NO_PRICE, no_price_expected: true }), new Set())).toBe('No price');
    expect(noValueReason({ ...US, value: null }, none)).toBe('Waiting for the dollar rate');
    expect(noValueReason(holding({ units: '-5', value: null }), none)).toBe('Earlier units are missing');
  });
});

describe('the value over time', () => {
  const day = (date, value) => ({ date, value });
  const owners = [
    { owner: 'Asha', days: [day('2026-12-22', '100.00'), day('2026-12-24', '120.00')] },
    { owner: 'Ravi', days: [day('2026-12-23', '50.00')] },
  ];
  const shape = (points) => points.map((p) => [p.date, p.value]);

  it('adds everyone up, with the last value of who has none that day', () => {
    expect(shape(valueHistory(owners))).toEqual([['2026-12-22', 100], ['2026-12-23', 150], ['2026-12-24', 170]]);
    expect(shape(valueHistory(owners, 'Ravi'))).toEqual([['2026-12-23', 50]]);
    expect(valueHistory([])).toEqual([]);
  });

  it('does not blow up a small change', () => {
    const [low, high] = valueRange([{ value: 1000 }, { value: 1001 }]);
    expect(high - low).toBeGreaterThanOrEqual(100);
    expect(valueRange([{ value: 0 }, { value: 1000 }])).toEqual([0, 1150]);
  });
});

describe('attention', () => {
  const checks = (values) => ({ differences: [], mails: [], no_price_source: [], last_refresh: null, ...values });
  const failure = (security, symbol, error = 'Yahoo did not answer') => ({ security, symbol, source: 'yahoo', error });
  const refreshed = (...failed) => checks({ last_refresh: { at: '2026-12-24T23:00:00+05:30', outcome: 'partial', priced: 1, failed } });

  it('is empty when all is well, and before the checks are there', () => {
    expect(attention(checks(), []).isEmpty).toBe(true);
    expect(attention(refreshed(), []).isEmpty).toBe(true);
    expect(attention(null, []).isEmpty).toBe(true);
  });

  it('lets a symbol that brought nothing be mended, but not one that failed once', () => {
    const held = [
      holding({ isin: 'A', name: 'Bank', yahoo_symbol: 'BANK.NS', ...NO_PRICE }),
      holding({ isin: 'B', name: 'Tea', yahoo_symbol: 'TEA.NS' }), holding({ isin: 'C', name: 'Steel', yahoo_symbol: 'STEEL.NS' }),
    ];
    const rate = { security: '', symbol: '', source: 'frankfurter', error: 'The source of the dollar rate did not answer' };
    const found = attention(refreshed(
      failure('A', 'BANK.NS', 'Yahoo does not know this symbol'), failure('B', 'TEA.NS'), failure('C', 'STEEL.NS'), rate,
    ), held);
    expect(found.symbols).toEqual([{ isin: 'A', name: 'Bank', tried: 'BANK.NS', error: 'Yahoo does not know this symbol' }]);
    expect(found.failures).toEqual([
      { error: 'Yahoo did not answer', names: ['Tea', 'Steel'] }, { error: rate.error, names: [] },
    ]);
  });

  it('forgets a failure once the security has another symbol, needs no price or is sold', () => {
    const held = [
      holding({ isin: 'A', yahoo_symbol: 'NEW.NS', ...NO_PRICE }),
      holding({ isin: 'B', yahoo_symbol: 'GOLD.NS', no_price_expected: true, ...NO_PRICE }),
    ];
    expect(attention(refreshed(failure('A', 'OLD.NS'), failure('B', 'GOLD.NS'), failure('C', 'SOLD.NS')), held).isEmpty).toBe(true);
  });
});
