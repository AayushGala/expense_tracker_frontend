import { describe, it, expect } from 'vitest';
import {
  attention, commonPriceDate, formatUnits, groupOf, holdingGainPercent, holdingGroups, holdingsOf, investmentTotals,
  noValueReason, priceDay, signedMoney, signedPercent, valueHistory, valueRange,
} from './investments';

const holding = (values) => ({
  isin: 'INF000X01AA3', name: 'Sample Fund', symbol: '', currency: 'INR', units: '100', cost: '1000.00',
  average_price: '10.00', pending_units: '0', price_pending: false, yahoo_symbol: '', price: '12.00',
  price_date: '2026-12-24', price_stale: false, value: '1200.00', gain: '200.00', ...values,
});
const US = holding({
  isin: 'US:AAPL', name: 'Apple', symbol: 'AAPL', yahoo_symbol: 'AAPL', currency: 'USD', units: '1', cost: '100.00',
  price: '110.00', value: '9900.00', gain: '900.00',
});
const NO_COST = { cost: null, average_price: null, gain: null, pending_units: '100', price_pending: true };
const NO_PRICE = { price: null, price_date: null, value: null, gain: null };

describe('groups', () => {
  it('tells funds from what is traded on an exchange', () => {
    expect(groupOf(holding())).toBe('funds');
    expect(groupOf(holding({ symbol: 'SAMPLEBEE' }))).toBe('stocks');
    expect(groupOf(holding({ name: 'SMP ETF NIFTY50' }))).toBe('stocks');
    expect(groupOf(holding({ name: 'SAMPLE NIFTYBEES' }))).toBe('stocks');
    expect(groupOf(holding({ isin: 'INE090A01021' }))).toBe('stocks');
    expect(groupOf(US)).toBe('us');
  });

  it('keeps a fund among the funds when its price is asked at Yahoo', () => {
    expect(groupOf(holding({ yahoo_symbol: '0P0000XVAA.BO' }))).toBe('funds');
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
    const part = holding({ cost: '500.00', pending_units: '50', gain: '100.00' });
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
    expect(noValueReason(holding(NO_PRICE), new Set())).toBe('Price pending');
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
  const checks = (values) => ({
    differences: [], mails: [], no_price_source: [], prices: { last_run: '2026-12-24T23:00:00+05:30', last_status: 'ok' }, ...values,
  });
  const fund = { isin: 'INF000X01AA3', name: 'Sample Fund' };
  const stock = { isin: 'INE090A01021', name: 'ICICI BANK LTD' };
  const status = (last_status, last_run = '2026-12-24T23:00:00+05:30') => ({ prices: { last_run, last_status } });

  it('is empty when all is well, and before the checks are there', () => {
    expect(attention(checks(), []).isEmpty).toBe(true);
    expect(attention(null, []).isEmpty).toBe(true);
  });

  it('asks no symbol of a fund before the file of all funds was read', () => {
    const names = (values) => attention(checks({ no_price_source: [fund, stock], ...values }), []).symbols.map((s) => s.name);
    expect(names()).toEqual(['Sample Fund', 'ICICI BANK LTD']);
    expect(names(status('', ''))).toEqual(['ICICI BANK LTD']);
    expect(names(status('error: AMFI: timeout'))).toEqual(['ICICI BANK LTD']);
  });

  it('lets a symbol that brought nothing be mended, but not one that failed once', () => {
    const held = [
      holding({ ...stock, yahoo_symbol: 'ICICI.NS', ...NO_PRICE }), holding({ isin: 'INE1', yahoo_symbol: 'TCS.NS' }),
    ];
    const found = attention(checks(status('error: ICICI.NS: not found; TCS.NS: timeout')), held);
    expect(found.symbols).toEqual([{ ...stock, tried: 'ICICI.NS' }]);
    expect(found.failures).toEqual(['TCS.NS: timeout']);
  });

  it('has only the newest difference of a holding', () => {
    const difference = (date, isin = 'A') => ({ owner: 'Asha', isin, date });
    const found = attention(checks({ differences: [difference('2026-10-31'), difference('2026-11-30'), difference('2026-10-31', 'B')] }), []);
    expect(found.differences.map((d) => [d.isin, d.date])).toEqual([['A', '2026-11-30'], ['B', '2026-10-31']]);
  });
});
