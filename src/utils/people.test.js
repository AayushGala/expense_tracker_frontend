import { describe, it, expect } from 'vitest';
import { groupByPerson, balanceOf, balanceSentence, receivableOf } from './people';
import { D } from './money';

const rows = [
  { id: 1, person_name: 'Aditi', amount: '-1000', transaction_date: '2026-10-01' },
  { id: 2, person_name: 'aditi ', amount: '700', transaction_date: '2026-10-02' },
  { id: 3, person_name: 'Aditi', amount: '500', transaction_date: '2026-10-03' },
  { id: 4, person_name: 'Janki', amount: '200', transaction_date: '2026-10-01' },
];

describe('groupByPerson', () => {
  it('nets each person into one balance, case-insensitively', () => {
    const people = groupByPerson(rows);
    const aditi = people.find((p) => p.key === 'aditi');
    expect(aditi.balance.toString()).toBe('200');
    expect(aditi.items.map((i) => i.balanceAfter.toString())).toEqual(['-1000', '-300', '200']);
    expect(people.find((p) => p.key === 'janki').balance.toString()).toBe('200');
  });
});

describe('balanceOf', () => {
  it('sums one person, and is zero for a new name', () => {
    expect(balanceOf(rows, ' ADITI').toString()).toBe('200');
    expect(balanceOf(rows, 'Nobody').toString()).toBe('0');
  });
});

describe('groupByPerson order', () => {
  it('orders same-day movements by transaction, so an edit keeps its place', () => {
    const [p] = groupByPerson([
      { id: 9, transaction_id: 2, person_name: 'A', amount: '250', transaction_date: '2026-10-11' },
      { id: 3, transaction_id: 5, person_name: 'A', amount: '100', transaction_date: '2026-10-11' },
    ]);
    expect(p.items.map((i) => i.transaction_id)).toEqual([2, 5]);
  });
});

describe('balanceSentence', () => {
  it('reads naturally either way', () => {
    expect(balanceSentence('Aditi', D(200))).toBe('Aditi owes you ₹200.00.');
    expect(balanceSentence('Aditi', D(-300))).toBe('You owe Aditi ₹300.00.');
    expect(balanceSentence('Aditi', D(0))).toBe('No balance with Aditi.');
  });
});

describe('receivableOf', () => {
  const accounts = [
    { id: 5, type: 'receivable', owner: '' }, { id: 6, type: 'asset', owner: 'Ravi' }, { id: 7, type: 'receivable', owner: 'Ravi' },
  ];

  it('names the owner’s receivable account when no money moved', () => {
    expect(receivableOf('paid_for_me', 'Ravi', accounts)).toEqual({ receivable_account_id: 7 });
    expect(receivableOf('write_off', 'Ravi', accounts)).toEqual({ receivable_account_id: 7 });
  });

  it('leaves it to the server when the money’s account says it, or nobody is named', () => {
    expect(receivableOf('money', 'Ravi', accounts)).toEqual({});
    expect(receivableOf('paid_for_me', '', accounts)).toEqual({});
    expect(receivableOf('write_off', 'Asha', accounts)).toEqual({});
  });
});
