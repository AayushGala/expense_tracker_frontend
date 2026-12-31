import { describe, it, expect } from 'vitest';
import {
  attention, commonPriceDate, formatQuantity, formatUnits, gainColor, GROUPS, holdingsOf, nextSort, noCostReason, noReturnReason,
  noSoldReturnReason, noTotalReturnReason, noValueReason, ownerLabel, performance, priceDay, purchaseAsHolding, returnOf, signedMoney, signedPercent,
  soldOf, sortRows, todayInIndia, tradeWords, valueHistory, valueRange,
} from './investments';

const holding = (values) => ({
  isin: 'INF000X01AA3', name: 'Sample Fund', symbol: '', kind: 'fund', currency: 'INR', units: '100', cost: '1000.00',
  average_price: '10.00', cost_pending_units: '0', cost_pending: false, yahoo_symbol: '', price: '12.00',
  price_date: '2026-12-24', price_stale: false, no_price_expected: false, value: '1200.00', gain: '200.00',
  invested: '1000.00', first_bought: '2025-12-24', xirr: '19.90', absolute_return: '20.00', nse_symbol: '', ...values,
});
const US = holding({
  isin: 'US:AAPL', name: 'Apple', symbol: 'AAPL', kind: 'us', yahoo_symbol: 'AAPL', currency: 'USD', units: '1', cost: '100.00',
  price: '110.00', value: '9900.00', gain: '900.00', invested: '9000.00', xirr: '9.90', absolute_return: '10.00',
});
const NO_RETURN = { gain: null, xirr: null, absolute_return: null };
const NO_COST = { ...NO_RETURN, cost: null, average_price: null, invested: null, cost_pending_units: '100', cost_pending: true };
const NO_PRICE = { ...NO_RETURN, price: null, price_date: null, value: null };

const figures = (values) => ({
  invested: '0.00', value: '0.00', gain: '0.00', xirr: null, absolute_return: null, incomplete: false, ...values,
});
const ASHA = {
  owner: 'Asha', ...figures({ invested: '10000.00', value: '11100.00', gain: '1100.00', xirr: '12.30', absolute_return: '11.00' }),
  groups: {
    funds: figures({ invested: '1000.00', value: '1200.00', gain: '200.00', xirr: '19.90', absolute_return: '20.00' }),
    stocks: figures(),
    us: figures({ invested: '9000.00', value: '9900.00', gain: '900.00', xirr: '9.90', absolute_return: '10.00' }),
  },
  holdings: [holding(), US],
};
const RAVIS_FUND = figures({ invested: '3000.00', value: '2400.00', gain: '-600.00', xirr: '-20.00', absolute_return: '-20.00' });
const RAVI = {
  owner: 'Ravi', ...RAVIS_FUND, groups: { funds: RAVIS_FUND, stocks: figures(), us: figures() },
  holdings: [holding({ invested: '3000.00', value: '2400.00', gain: '-600.00', xirr: '-20.00', absolute_return: '-20.00' })],
};
const [funds, stocks, us] = GROUPS;

describe('performance', () => {
  const ofAsha = (group) => performance(ASHA, ASHA.holdings, group);

  it('is what the server says of all and of each group', () => {
    expect(ofAsha()).toEqual({
      rows: ASHA.holdings, value: '11100.00', invested: '10000.00', gain: '1100.00', absolute_return: '11.00', xirr: '12.30',
      incomplete: false, unpriced: 0, costUnknown: 0,
    });
    expect(ofAsha(us)).toMatchObject({ rows: [US], value: '9900.00', xirr: '9.90' });
    expect(ofAsha(stocks)).toBeNull();
    expect(performance(undefined, [])).toBeNull();
  });

  it('takes the figures of the household, not a sum of its people', () => {
    const all = { ...figures({ value: '13500.00', xirr: '4.40' }), groups: { ...ASHA.groups, funds: figures({ xirr: '-8.10' }) } };
    const everything = holdingsOf([ASHA, RAVI]);
    expect(performance(all, everything)).toMatchObject({ value: '13500.00', xirr: '4.40' });
    expect(performance(all, everything, funds)).toMatchObject({ xirr: '-8.10' });
    expect(performance(all, everything, funds).rows).toHaveLength(2);
  });

  it('says what is missing, and null for an amount that nothing is known of', () => {
    expect(performance(ASHA, [...ASHA.holdings, holding({ ...NO_PRICE })])).toMatchObject({ value: '11100.00', unpriced: 1, costUnknown: 0 });
    expect(performance({ ...RAVI, ...figures() }, [holding({ ...NO_COST, value: null })]))
      .toMatchObject({ value: null, invested: null, gain: null, unpriced: 1, costUnknown: 1 });
  });

  it('knows whose holding it is', () => {
    expect(holdingsOf([ASHA, RAVI]).map((h) => h.owner)).toEqual(['Asha', 'Asha', 'Ravi']);
    expect(holdingsOf([ASHA, RAVI], 'Ravi')).toHaveLength(1);
  });
});

describe('the return', () => {
  const today = new Date(2026, 11, 26);

  it('is the one that was chosen', () => {
    expect([returnOf(holding(), 'xirr'), returnOf(holding(), 'absolute')]).toEqual(['19.90', '20.00']);
  });

  it('has a reason when a holding has none', () => {
    const why = (values, mode = 'xirr') => noReturnReason(holding({ xirr: null, absolute_return: null, ...values }), mode, new Set(), today);
    expect(noReturnReason(holding(), 'xirr', new Set(), today)).toBe('');
    expect(why(NO_PRICE)).toBe('No price yet');
    expect(why(NO_COST)).toBe('What was paid is not known yet');
    expect(why({ currency: 'USD', invested: null, gain: null })).toBe('The dollar rate of the day it was bought is not known yet');
    expect(why({ cost_pending: true, cost_pending_units: '50' })).toBe('What was paid for some of the units is not known yet');
    expect(why({ first_bought: null })).toBe('It is not known when all of it was bought');
    expect(why({ first_bought: '2026-12-26' })).toBe('Held for less than a day');
    expect(why({})).toMatch(/^No yearly return/);
    expect(why({ invested: '0.00' }, 'absolute')).toBe('Nothing was paid for it');
    expect(noCostReason(holding())).toBe('');
  });

  it('has a reason when a total has none', () => {
    const why = (values, mode = 'xirr') => noTotalReturnReason({ ...performance(ASHA, ASHA.holdings), xirr: null, absolute_return: null, ...values }, mode, today);
    expect(noTotalReturnReason(performance(ASHA, ASHA.holdings), 'xirr', today)).toBe('');
    expect(why({ value: null })).toBe('There are no prices yet');
    expect(why({ gain: null }, 'absolute')).toBe('What was paid is not known yet');
    expect(why({ incomplete: true })).toBe('Too little is known of what was paid, and when');
    expect(why({ rows: [holding({ first_bought: '2026-12-26' })] })).toBe('Held for less than a day');
  });
});

describe('sorting', () => {
  const rows = [
    holding({ name: 'None', ...NO_PRICE }),
    holding({ name: 'Small', value: '900.00', gain: '50.00', xirr: '30.00', absolute_return: '5.00' }),
    holding({ name: 'Large', value: '10000.00', gain: '-100.00', xirr: null, absolute_return: '-1.00' }),
    holding({ name: 'Also small', value: '900.00', gain: '300.00', xirr: '9.00', absolute_return: '40.00' }),
  ];
  const names = (key, isAscending = false, mode = 'xirr') => sortRows(rows, { key, isAscending }, mode).map((h) => h.name);

  it('has the largest first and what is not known last, either way', () => {
    expect(names('value')).toEqual(['Large', 'Also small', 'Small', 'None']);
    expect(names('value', true)).toEqual(['Also small', 'Small', 'Large', 'None']);
    expect(names('gain')).toEqual(['Also small', 'Small', 'Large', 'None']);
  });

  it('by return follows the chosen percentage', () => {
    expect(names('return')).toEqual(['Small', 'Also small', 'Large', 'None']);
    expect(names('return', false, 'absolute')).toEqual(['Also small', 'Small', 'Large', 'None']);
  });

  it('turns round at a second press, and starts over with another column', () => {
    const once = nextSort({ key: 'value', isAscending: false }, 'value');
    expect(once).toEqual({ key: 'value', isAscending: true });
    expect(nextSort(once, 'gain')).toEqual({ key: 'gain', isAscending: false });
  });
});

describe('what was sold', () => {
  const sold = (values) => ({
    name: 'Tea', first_bought: '2023-01-02', last_sold: '2024-01-02', invested: '1000.00', proceeds: '1100.00', realised_gain: '100.00', xirr: '10.00', ...values,
  });
  const owners = [
    { owner: 'Asha', invested: '1000.00', proceeds: '1100.00', realised_gain: '100.00', sold: [sold(), sold({ invested: null, proceeds: null, realised_gain: null, xirr: null })] },
    { owner: 'Ravi', invested: '500.00', proceeds: '400.00', realised_gain: '-100.00', sold: [sold({ invested: '500.00', realised_gain: '-100.00' })] },
  ];

  it('is added up, of everyone or of one', () => {
    const all = soldOf(owners);
    expect([all.invested, all.proceeds, all.realisedGain].map(String)).toEqual(['1500', '1500', '0']);
    expect(all.unknown).toBe(1);
    expect(all.rows.map((s) => [s.owner, s.absolute_return])).toEqual([['Asha', 10], ['Asha', null], ['Ravi', -20]]);
    expect(soldOf(owners, 'Ravi').realisedGain.toString()).toBe('-100');
  });

  it('says why there is no return', () => {
    expect(noSoldReturnReason(sold(), 'xirr')).toBe('');
    expect(noSoldReturnReason(sold({ xirr: null, first_bought: '2023-12-20' }), 'xirr')).toMatch(/less than 30 days/);
    expect(noSoldReturnReason(sold({ xirr: null, realised_gain: null }), 'xirr')).toMatch(/^Not all/);
  });
});

describe('tradeWords', () => {
  const trade = (values) => ({ type: 'buy', isin: 'A', name: 'Old Bank', units: '10', amount: '100.00', source: 'tradebook', to_isin: null, to_name: null, to_units: null, ...values });
  const words = (values, security = 'A') => tradeWords(trade(values), security);

  it('says what happened', () => {
    expect(words({})).toEqual({ title: 'Bought', units: '10' });
    expect(words({ type: 'sell' }).title).toBe('Sold');
    expect(words({ type: 'opening', amount: null, source: 'statement' }).title).toBe('Held at the start');
    expect(words({ source: 'cdsl', amount: null }).title).toBe('Units came in');
    expect(words({ source: 'cdsl', amount: null, type: 'sell' }).title).toBe('Units went out');
  });

  it('tells a merger from the side of the security that is looked at', () => {
    const merger = { type: 'convert', to_isin: 'B', to_name: 'New Bank', to_units: '5' };
    expect(words(merger)).toEqual({ title: 'Became New Bank', units: '10' });
    expect(words(merger, 'B')).toEqual({ title: 'Came from Old Bank', units: '5' });
    expect(words({ ...merger, type: 'demerger', units: '0' })).toEqual({ title: 'Demerger, New Bank came out of it', units: null });
    expect(words({ ...merger, type: 'demerger' }, 'B')).toEqual({ title: 'Came from the demerger of Old Bank', units: '5' });
  });
});

describe('words', () => {
  it('writes units, days and signed amounts', () => {
    expect(formatUnits('1500.250')).toBe('1,500.25');
    expect(priceDay('2026-12-24', new Date(2026, 11, 26))).toBe('24 Dec');
    expect(priceDay('2025-12-24', new Date(2026, 11, 26))).toBe('24 Dec 2025');
    expect([16.04, -0.42, 0.01].map(signedPercent)).toEqual(['+16.0%', '−0.4%', '0.0%']);
    expect(['1240.55', '-0.40'].map(signedPercent)).toEqual(['+1,240.6%', '−0.4%']);
    expect(['1.00', '-1.00', '0.00'].map(gainColor)).toEqual(['text-emerald-700', 'text-rose-600', 'text-gray-500']);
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
    expect(found.symbols).toEqual([{ isin: 'A', name: 'Bank', source: 'yahoo', tried: 'BANK.NS', error: 'Yahoo does not know this symbol' }]);
    expect(found.failures).toEqual([
      { error: 'Yahoo did not answer', names: ['Tea', 'Steel'] }, { error: rate.error, names: [] },
    ]);
  });

  it('asks for the NSE symbol of a bond', () => {
    const bond = holding({ isin: 'A', name: 'Gold bond', kind: 'bond', ...NO_PRICE });
    const wanted = attention(checks({ no_price_source: [{ isin: 'A', name: 'Gold bond' }] }), [bond]);
    expect(wanted.symbols).toEqual([{ isin: 'A', name: 'Gold bond', source: 'nse', tried: '', error: '' }]);
    const tried = attention(refreshed(failure('A', 'SGBX', 'not traded')), [{ ...bond, nse_symbol: 'SGBX' }]);
    expect(tried.symbols).toMatchObject([{ source: 'nse', tried: 'SGBX', error: 'not traded' }]);
    // What Yahoo said before it had one says nothing any more.
    expect(attention(refreshed(failure('A', 'GOLD.NS')), [{ ...bond, yahoo_symbol: 'GOLD.NS', nse_symbol: 'SGBX' }]).isEmpty).toBe(true);
  });

  it('keeps what the funds hold apart from the prices', () => {
    const held = [holding({ isin: 'A', name: 'New fund', ...NO_PRICE }), holding({ isin: 'B', name: 'Old fund' })];
    const contents = (security, error) => ({ security, symbol: '', source: 'advisorkhoj', error });
    const none = { isin: 'A', name: 'New fund', symbol: '', reason: 'No page' };
    const found = attention({
      ...refreshed(contents('A', 'No page'), contents('B', 'No answer'), contents('SOLD', 'No answer'), { ...contents('', 'No list'), source: 'amfi_sizes' }),
      no_composition: [none],
    }, held);
    expect(found).toMatchObject({ symbols: [], failures: [], compositions: [none], isEmpty: false });
    expect(found.contentFailures).toEqual([{ error: 'No answer', names: ['Old fund'] }, { error: 'No list', names: [] }]);
  });

  it('forgets a failure once the security has another symbol, needs no price or is sold', () => {
    const held = [
      holding({ isin: 'A', yahoo_symbol: 'NEW.NS', ...NO_PRICE }),
      holding({ isin: 'B', yahoo_symbol: 'GOLD.NS', no_price_expected: true, ...NO_PRICE }),
    ];
    expect(attention(refreshed(failure('A', 'OLD.NS'), failure('B', 'GOLD.NS'), failure('C', 'SOLD.NS')), held).isEmpty).toBe(true);
  });
});

describe('gold', () => {
  const gold = { isin: 'GOLD-24K', name: 'Gold (24 karat)', kind: 'gold', units: '2.5', price: null, yahoo_symbol: '', nse_symbol: '', owner: '' };

  it('counts by the day in India', () => {
    expect(todayInIndia(new Date('2026-12-27T19:00:00Z'))).toBe('2026-12-28');
  });

  it('is in grams', () => {
    expect(formatQuantity(gold)).toBe('2.5 g');
    expect(formatQuantity({ kind: 'stock', units: '2.5' })).toBe('2.5');
  });

  it('is shared, which is not the same as of everyone', () => {
    const owners = [{ owner: 'Asha', holdings: [{ isin: 'A' }] }, { owner: '', holdings: [gold] }];
    expect(holdingsOf(owners)).toHaveLength(2);
    expect(holdingsOf(owners, '').map((h) => h.isin)).toEqual(['GOLD-24K']);
    expect(ownerLabel('')).toBe('Shared');
  });

  it('is asked for no symbol when its price did not come', () => {
    const checks = { last_refresh: { failed: [{ security: 'GOLD-24K', symbol: '', source: 'ibja', error: 'IBJA did not answer' }] } };
    const found = attention(checks, [gold]);
    expect(found.symbols).toEqual([]);
    expect(found.failures).toEqual([{ error: 'IBJA did not answer', names: ['Gold (24 karat)'] }]);
  });

  it('says why a purchase has no return', () => {
    const bought = { date: '2026-12-28', grams: '2', amount: '25000.00', price: '12500.00', value: null, gain: null, absolute_return: null, xirr: null };
    const reason = (p) => noReturnReason(purchaseAsHolding(p), 'xirr', new Set(), new Date('2026-12-28T12:00:00'));
    expect(reason(bought)).toBe('No price yet');
    expect(reason({ ...bought, value: '24000.00', gain: '-1000.00' })).toBe('Held for less than a day');
  });
});
