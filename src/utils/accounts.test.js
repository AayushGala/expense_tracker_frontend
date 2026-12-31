import { describe, it, expect } from 'vitest';
import { takesGrams, valuationOf, worthOf } from './accounts';

const row = (fields) => ({ balance: '100000.00', valued_by_investments: true, market_value: '120000.50', market_value_incomplete: false, ...fields });

describe('worthOf', () => {
  it('is the market value where there is one, else the balance', () => {
    expect(worthOf(row()).toFixed(2)).toBe('120000.50');
    expect(worthOf(row({ market_value: '0.00' })).toFixed(2)).toBe('0.00');
    expect(worthOf(row({ market_value: null })).toFixed(2)).toBe('100000.00');
    expect(worthOf({ balance: '7.10' }).toFixed(2)).toBe('7.10');
  });
});

describe('takesGrams', () => {
  const gold = { id: 5, type: 'asset', owner: '', is_active: true, valued_by_investments: true };
  const into = (id, type = 'investment') => ({ type, to_account_id: id });

  it('is of an investment into the gold account only', () => {
    expect(takesGrams(into('5'), [gold])).toBe(true);
    expect(takesGrams(into(5, 'transfer'), [gold])).toBe(false);
    expect(takesGrams(into('6'), [gold, { ...gold, id: 6, valued_by_investments: false }])).toBe(false);
    expect(takesGrams(into('6'), [gold, { ...gold, id: 6, owner: 'Asha' }])).toBe(false);
    expect(takesGrams(into('5'), [{ ...gold, is_active: false }])).toBe(false);
    expect(takesGrams(into(''), [])).toBe(false);
  });
});

describe('valuationOf', () => {
  it('is only of an account valued by investments', () => {
    expect(valuationOf(undefined)).toBeNull();
    expect(valuationOf(row({ valued_by_investments: false, market_value: null }))).toBeNull();
  });

  it('has the gain over the money put in, also when it is a loss', () => {
    const gain = valuationOf(row({ market_value_incomplete: true }));
    expect(gain.gain.toFixed(2)).toBe('20000.50');
    expect(gain.percent).toBeCloseTo(20.0005);
    expect(gain.isIncomplete).toBe(true);
    expect(valuationOf(row({ market_value: '90000.00' })).percent).toBeCloseTo(-10);
  });

  it('has no percent when nothing was put in, and nothing but that when the value is not known', () => {
    expect(valuationOf(row({ balance: '0.00' }))).toMatchObject({ percent: null });
    expect(valuationOf(row({ market_value: null }))).toMatchObject({ value: null, gain: null, percent: null });
  });
});
