import { describe, it, expect } from 'vitest';
import {
  averageWords, budgetCategoryOptions, budgetLines, budgetNote, daysToGo, leftWords, meter, othersWords,
  percentWords, shownLevel, suggestionLines, suggestionProblems,
} from './budgets';

const budget = (values) => ({
  category_id: 1, name: 'Food', parent_id: null, period: 'month', limit: '5000.00', spent: '1000.00',
  remaining: '4000.00', percent_used: 20, status: 'ok', transaction_count: 10,
  pace: { day: 10, days: 31, projected_spent: '3100.00', over_limit: false }, year: null, ...values,
});
const suggestion = (id, values) => ({
  category_id: id, name: `C${id}`, parent_id: null, parent_name: '', period: 'month',
  average_spent: '1000.00', suggested_limit: '1000.00', active_months: 12, ...values,
});

describe('how a budget stands, in words', () => {
  it('says what is left or how much it is over', () => {
    expect(leftWords('800.00')).toBe('₹800 left');
    expect(leftWords('-1200.40')).toBe('₹1,200 over');
    expect(leftWords('0.00')).toBe('Nothing left');
    expect(leftWords('800.00', () => 'hidden')).toBe('hidden left');
  });

  it('does not round a percentage over or under the limit to 100', () => {
    expect([0, 0.2, 84.4, 99.6, 100, 100.3].map(percentWords)).toEqual(['0%', '1%', '84%', '99%', '100%', '101%']);
  });

  it('counts the days after today', () => {
    expect(daysToGo(new Date(2026, 11, 22))).toBe('9 days to go');
    expect(daysToGo(new Date(2026, 11, 30))).toBe('1 day to go');
    expect(daysToGo(new Date(2026, 11, 31))).toBe('Last day');
  });

  it('names what was for others only when there was some', () => {
    expect(othersWords('650.00')).toBe('+ ₹650 for others, not counted');
    expect(othersWords('0.00')).toBe('');
  });

  it('gives an average without digits it does not know', () => {
    expect(averageWords('18437.12')).toBe('about ₹18,400 a month');
    expect(averageWords('447.00')).toBe('about ₹450 a month');
  });
});

describe('shownLevel', () => {
  it('warns near the limit only while the month goes on', () => {
    expect(shownLevel(budget({ status: 'near' }))).toBe('near');
    expect(shownLevel(budget({ status: 'near', pace: null }))).toBe('ok');
    expect(shownLevel(budget({ status: 'over', pace: null }))).toBe('over');
  });
});

describe('budgetNote', () => {
  const ahead = { day: 10, days: 31, projected_spent: '6237.00', over_limit: true };

  it('says where the month is heading once there is a rate', () => {
    expect(budgetNote(budget({ pace: ahead }))).toBe('On course for ₹6,200');
    expect(budgetNote(budget({ pace: ahead, transaction_count: 1 }))).toBe('');
    expect(budgetNote(budget({ pace: { ...ahead, day: 2 } }))).toBe('');
  });

  it('is quiet when over, for the amount says it', () => {
    expect(budgetNote(budget({ pace: ahead, status: 'over' }))).toBe('');
  });

  it('says what is safe per month for a yearly one, rounded down', () => {
    expect(budgetNote(budget({ period: 'year', year: { safe_per_month: '1338.90' } }))).toBe('About ₹1,330 per month is safe');
    expect(budgetNote(budget({ period: 'year', year: { safe_per_month: null }, status: 'near' }))).toBe('Close to the limit');
  });
});

describe('meter', () => {
  it('fills up to the limit, with a tick for today', () => {
    expect(meter(20, { day: 10, days: 40 })).toEqual({ filled: 20, limitAt: null, paceAt: 25 });
  });

  it('shows where the limit was when it is over', () => {
    expect(meter(200, { day: 10, days: 40 })).toEqual({ filled: 100, limitAt: 50, paceAt: null });
  });

  it('is empty when refunds are more than what was spent', () => {
    expect(meter(-5, null).filled).toBe(0);
  });
});

describe('budgetLines', () => {
  it('keeps children under their parent, at the place of the most urgent', () => {
    const lines = budgetLines([
      budget({ category_id: 11, parent_id: 1 }), budget({ category_id: 2 }), budget({ category_id: 1 }),
      budget({ category_id: 3, period: 'year' }), budget({ category_id: 41, parent_id: 4 }),
    ], 'month');
    expect(lines.map((l) => [l.budget.category_id, l.isUnderParent])).toEqual([[1, false], [11, true], [2, false], [41, false]]);
  });
});

describe('budgetCategoryOptions', () => {
  const categories = [
    { id: 1, name: 'Food', type: 'expense', role: '', parent_id: null },
    { id: 2, name: 'Groceries', type: 'expense', role: '', parent_id: 1 },
    { id: 3, name: 'Gifts', type: 'expense', role: '', parent_id: null },
    { id: 4, name: 'Lost & Found', type: 'expense', role: 'adjustment', parent_id: null },
    { id: 5, name: 'Salary', type: 'income', role: '', parent_id: null },
  ];

  it('offers parents too, and only what can have a limit', () => {
    expect(budgetCategoryOptions(categories, new Set()).map((o) => o.label)).toEqual(['Food', '  Groceries', 'Gifts']);
  });

  it('leaves out what has a limit, and keeps a limited parent as a heading', () => {
    expect(budgetCategoryOptions(categories, new Set([1, 3]))).toEqual([
      { value: '__group_1', label: 'Food', disabled: true }, { value: '2', label: '  Groceries' },
    ]);
  });
});

describe('suggestions', () => {
  it('ticks the largest groups themselves, not their members', () => {
    const lines = suggestionLines([suggestion(1, { average_spent: '9000.00' }), suggestion(11, { parent_id: 1 }), suggestion(2)]);
    expect(lines.map((l) => [l.suggestion.category_id, l.isUnderParent, l.isOn])).toEqual([[1, false, true], [11, true, false], [2, false, true]]);
    expect(lines[0].amount).toBe('1000');
  });

  it('ticks the members of a group with a yearly one, without the small ones', () => {
    const lines = suggestionLines([
      suggestion(1, { average_spent: '10000.00' }),
      suggestion(11, { parent_id: 1, period: 'year', average_spent: '6000.00' }),
      suggestion(12, { parent_id: 1, average_spent: '400.00' }),
    ]);
    expect(lines.map((l) => l.isOn)).toEqual([false, true, false]);
    expect(suggestionProblems(lines)).toEqual({});
  });

  it('starts only the first six groups ticked', () => {
    const lines = suggestionLines([1, 2, 3, 4, 5, 6, 7, 8].map((id) => suggestion(id)));
    expect(lines.filter((l) => l.isOn)).toHaveLength(6);
  });

  it('says what cannot be saved together, and what has no limit', () => {
    const lines = suggestionLines([suggestion(1), suggestion(11, { parent_id: 1, period: 'year' }), suggestion(2)])
      .map((l) => ({ ...l, isOn: true, amount: l.suggestion.category_id === 2 ? '' : l.amount }));
    expect(suggestionProblems(lines)).toEqual({
      11: 'It counts inside C1, which is monthly. Untick one of the two.', 2: 'Type a limit, or untick it.',
    });
  });
});
