import { describe, it, expect } from 'vitest';
import { budgetHint, categoryRows, searchRows } from './categories';

const category = (id, name, { type = 'expense', parent_id = null, parent_name = '' } = {}) => ({ id, name, type, parent_id, parent_name });
const CATEGORIES = [
  category(1, 'Food'), category(11, 'Groceries', { parent_id: 1, parent_name: 'Food' }),
  category(12, 'Dining Out', { parent_id: 1, parent_name: 'Food' }), category(2, 'Rent'), category(3, 'Gifts'),
  category(4, 'Salary', { type: 'income' }),
];
const REVIEW = {
  groups: [{ category_id: 1, spent: 5000 }, { category_id: 2, spent: 4000 }, { category_id: 3, spent: 0 }],
  categories: [
    { category_id: 2, group_id: 2, spent: 4000 }, { category_id: 11, group_id: 1, spent: 3500 },
    { category_id: 1, group_id: 1, spent: 1500 }, { category_id: 3, group_id: 3, spent: 0 },
  ],
};
const shape = (rows) => rows.map((r) => [r.category.name, r.amount, r.isUnderParent]);

describe('categoryRows', () => {
  const rows = categoryRows(CATEGORIES, REVIEW);

  it('has the groups by size, with their children below', () => {
    expect(shape(rows.spending)).toEqual([['Food', 5000, false], ['Groceries', 3500, true], ['Rent', 4000, false]]);
  });

  it('has every other category too', () => {
    expect(shape(rows.unspent)).toEqual([['Dining Out', 0, false], ['Gifts', 0, false]]);
    expect(shape(rows.incomes)).toEqual([['Salary', null, false]]);
  });

  it('keeps a group whose refund took away what its child cost', () => {
    const review = {
      groups: [{ category_id: 1, spent: 0 }],
      categories: [{ category_id: 11, group_id: 1, spent: 300 }, { category_id: 12, group_id: 1, spent: -300 }],
    };
    expect(shape(categoryRows(CATEGORIES, review).spending)).toEqual([['Food', 0, false], ['Groceries', 300, true], ['Dining Out', -300, true]]);
  });
});

describe('searchRows', () => {
  it('finds a category by its own name or its group’s, spent in or not', () => {
    const rows = categoryRows(CATEGORIES, REVIEW);
    expect(searchRows(rows, ' food').map((r) => r.category.name)).toEqual(['Food', 'Groceries', 'Dining Out']);
    expect(searchRows(rows, 'SAL').map((r) => r.category.name)).toEqual(['Salary']);
    expect(searchRows(rows, 'xyz')).toEqual([]);
  });
});

describe('budgetHint', () => {
  it('says what is left, or for a year from when it counts', () => {
    expect(budgetHint({ period: 'month', limit: '5000.00', remaining: '800.00' })).toBe('₹800 left · limit ₹5,000');
    expect(budgetHint({ period: 'year', limit: '40000.00', spent: '28500.00', window: { from: '2026-04-01' } }))
      .toBe('Since Apr 2026: ₹28,500 of ₹40,000');
  });
});
