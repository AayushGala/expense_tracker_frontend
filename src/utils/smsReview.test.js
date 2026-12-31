import { describe, expect, it } from 'vitest';
import {
  buildConfirmPayload,
  buildTransactionPayload,
  valuesFromParsedSms,
  valuesFromTransaction,
  windowDateFrom,
} from './smsReview';

describe('windowDateFrom', () => {
  const today = new Date(2026, 6, 4); // 4 Jul 2026 local

  it('is inclusive of today', () => {
    expect(windowDateFrom('1', today)).toBe('2026-07-04');
    expect(windowDateFrom('3', today)).toBe('2026-07-02');
    expect(windowDateFrom('7', today)).toBe('2026-06-28');
  });

  it('returns empty for all-time and unknown values', () => {
    expect(windowDateFrom('all', today)).toBe('');
    expect(windowDateFrom('bogus', today)).toBe('');
  });
});

describe('valuesFromTransaction', () => {
  it('maps an expense (amount from category debit, from-account from credit)', () => {
    const values = valuesFromTransaction({
      type: 'expense', date: '2026-07-01', category_id: 9, owner: 'Aayush',
      beneficiary: 'Swiggy', tags: ['food', 'swiggy'], entries: [
        { side: 'debit', account_id: null, category_id: 9, amount: '450.00' },
        { side: 'credit', account_id: 1, category_id: null, amount: '450.00' },
      ],
    });
    expect(values.amount).toBe('450.00');
    expect(values.from_account_id).toBe('1');
    expect(values.category_id).toBe('9');
    expect(values.tags).toBe('food, swiggy');
  });

  it('maps a transfer with fee', () => {
    const values = valuesFromTransaction({
      type: 'transfer', date: '2026-07-01', category_id: null, entries: [
        { side: 'debit', account_id: 3, category_id: null, amount: '1000.00' },
        { side: 'debit', account_id: null, category_id: 7, amount: '25.00' },
        { side: 'credit', account_id: 1, category_id: null, amount: '1025.00' },
      ],
    });
    expect(values.amount).toBe('1000.00');
    expect(values.to_account_id).toBe('3');
    expect(values.from_account_id).toBe('1');
    expect(values.fee).toBe('25.00');
    expect(values.fee_category_id).toBe('7');
  });

  it('maps a transfer with bonus (amount is what the source paid)', () => {
    const values = valuesFromTransaction({
      type: 'transfer', date: '2026-07-01', category_id: null, entries: [
        { side: 'debit', account_id: 3, category_id: null, amount: '2500.00' },
        { side: 'credit', account_id: 1, category_id: null, amount: '2300.00' },
        { side: 'credit', account_id: null, category_id: 8, amount: '200.00' },
      ],
    });
    expect(values.amount).toBe('2300.00');
    expect(values.to_account_id).toBe('3');
    expect(values.from_account_id).toBe('1');
    expect(values.bonus).toBe('200.00');
    expect(values.bonus_category_id).toBe('8');
    expect(values.fee).toBe('');
  });

  it('maps income (amount and to-account from the account debit)', () => {
    const values = valuesFromTransaction({
      type: 'income', date: '2026-07-01', category_id: 5, entries: [
        { side: 'debit', account_id: 1, category_id: null, amount: '90000.00' },
        { side: 'credit', account_id: null, category_id: 5, amount: '90000.00' },
      ],
    });
    expect(values.amount).toBe('90000.00');
    expect(values.to_account_id).toBe('1');
  });
});

describe('buildTransactionPayload', () => {
  it('builds a complete expense PUT payload; the server derives the owner', () => {
    const payload = buildTransactionPayload({
      type: 'expense', date: '2026-07-01', amount: '450.00',
      from_account_id: '1', category_id: '9', owner: 'Aayush',
      beneficiary: 'Swiggy', description: '', platform: 'UPI',
      tags: 'food, swiggy ,', notes: '',
    });
    expect(payload).toMatchObject({
      type: 'expense', amount: '450.00', from_account_id: 1, category_id: 9,
      platform: 'UPI', tags: ['food', 'swiggy'],
    });
    expect(payload).not.toHaveProperty('to_account_id');
    expect(payload).not.toHaveProperty('owner');
  });

  it('keeps transfer fee fields', () => {
    const payload = buildTransactionPayload({
      type: 'transfer', date: '2026-07-01', amount: '1000',
      from_account_id: '1', to_account_id: '3', owner: '',
      fee: '25.00', fee_category_id: '7',
    });
    expect(payload.fee).toBe('25.00');
    expect(payload.fee_category_id).toBe(7);
  });

  it('keeps transfer bonus fields', () => {
    const payload = buildTransactionPayload({
      type: 'transfer', date: '2026-07-01', amount: '2300',
      from_account_id: '1', to_account_id: '3', owner: '',
      bonus: '200.00', bonus_category_id: '8',
    });
    expect(payload.bonus).toBe('200.00');
    expect(payload.bonus_category_id).toBe(8);
  });
});

describe('buildConfirmPayload', () => {
  it('omits empty fields so backend fallbacks apply', () => {
    const payload = buildConfirmPayload({
      type: 'expense', amount: '500', date: '2026-07-04',
      from_account_id: '1', category_id: '', beneficiary: '', owner: '',
    });
    expect(payload).toEqual({
      type: 'expense', amount: '500', date: '2026-07-04', from_account_id: 1,
    });
  });
});

describe('valuesFromParsedSms', () => {
  it('prefers parsed_type and prefills ids as strings', () => {
    const values = valuesFromParsedSms({
      parsed_type: 'bill_payment', parsed_direction: 'debit',
      parsed_amount: '30391.97', parsed_date: '2026-06-04',
      parsed_account_id: 4, parsed_to_account_id: 6, parsed_category_id: null,
    });
    expect(values.type).toBe('bill_payment');
    expect(values.from_account_id).toBe('4');
    expect(values.to_account_id).toBe('6');
  });

  it('prefills income into the parsed account when no destination was named', () => {
    const values = valuesFromParsedSms({ parsed_type: 'income', parsed_direction: 'credit', parsed_account_id: 4 });
    expect(values.to_account_id).toBe('4');
  });

  it('falls back to direction when parsed_type is unsupported', () => {
    const values = valuesFromParsedSms({ parsed_type: '', parsed_direction: 'credit' });
    expect(values.type).toBe('income');
  });
});

describe('the grams of gold', () => {
  const accounts = [{ id: 5, type: 'asset', owner: '', is_active: true, valued_by_investments: true }, { id: 6, type: 'asset', owner: '' }];
  const values = { type: 'investment', date: '2026-07-01', amount: '33000', from_account_id: '1', to_account_id: '5', gold_grams: ' 3 ' };

  it('are read from a transaction', () => {
    expect(valuesFromTransaction({ type: 'investment', entries: [], gold_grams: '3' }).gold_grams).toBe('3');
    expect(valuesFromTransaction({ type: 'investment', entries: [], gold_grams: null }).gold_grams).toBe('');
  });

  it('are sent for the gold account, and empty takes them away from a transaction', () => {
    expect(buildConfirmPayload(values, accounts).gold_grams).toBe('3');
    expect(buildConfirmPayload({ ...values, gold_grams: '' }, accounts)).not.toHaveProperty('gold_grams');
    expect(buildTransactionPayload(values, accounts).gold_grams).toBe('3');
    expect(buildTransactionPayload({ ...values, gold_grams: '' }, accounts).gold_grams).toBeNull();
  });

  it('are not sent for any other account', () => {
    expect(buildConfirmPayload({ ...values, to_account_id: '6' }, accounts)).not.toHaveProperty('gold_grams');
    expect(buildTransactionPayload({ ...values, to_account_id: '6' }, accounts)).not.toHaveProperty('gold_grams');
  });
});
