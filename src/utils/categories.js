import { leftWords } from './budgets';
import { formatWholeINR } from './formatters';

// The categories page: every category with what was spent in it in a month, as
// in the phone app. All amounts are the server's; a group's has its children in
// it. Pure functions, tested in categories.test.js.

const byName = (a, b) => a.name.localeCompare(b.name);

/**
 * `categories` from bootstrap and `review` from GET month_review, in rows
 * { category, amount, isUnderParent }:
 * - spending: groups by size, each with its children right below;
 * - unspent: the other expense categories, by name;
 * - incomes: without an amount.
 */
export function categoryRows(categories, review) {
  const expenses = categories.filter((c) => c.type === 'expense');
  const known = new Map(expenses.map((c) => [c.id, c]));
  // The server sends both lists largest first. It also names a category that
  // only had spending in other months, and a refund can make one negative.
  const spent = review.categories.filter((c) => c.spent !== 0 && known.has(c.category_id));
  const used = new Set(spent.map((c) => c.category_id));

  const spending = review.groups.flatMap((group) => {
    const members = spent.filter((c) => c.group_id === group.category_id);
    if (members.length === 0 || !known.has(group.category_id)) return [];
    used.add(group.category_id);
    return [
      { category: known.get(group.category_id), amount: group.spent, isUnderParent: false },
      ...members.filter((c) => c.category_id !== group.category_id)
        .map((c) => ({ category: known.get(c.category_id), amount: c.spent, isUnderParent: true })),
    ];
  });
  const plain = (amount) => (category) => ({ category, amount, isUnderParent: false });
  return {
    spending,
    unspent: expenses.filter((c) => !used.has(c.id)).sort(byName).map(plain(0)),
    incomes: categories.filter((c) => c.type === 'income').sort(byName).map(plain(null)),
  };
}

/** The rows whose name, or whose group's name, has `typed` in it. */
export function searchRows(rows, typed) {
  const text = typed.trim().toLowerCase();
  return [...rows.spending, ...rows.unspent, ...rows.incomes]
    .filter(({ category }) => [category.name, category.parent_name].some((name) => (name ?? '').toLowerCase().includes(text)))
    // What a row is under may not be among those found, so each says it itself.
    .map((row) => ({ ...row, isUnderParent: false }));
}

/**
 * A budget beside a month's spending. A year's budget is not about that
 * amount, so it says from when it counts.
 */
export function budgetHint(budget, money = formatWholeINR) {
  if (budget.period !== 'year') return `${leftWords(budget.remaining, money)} · limit ${money(budget.limit)}`;
  const since = new Date(`${budget.window.from}T00:00:00`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
  return `Since ${since}: ${money(budget.spent)} of ${money(budget.limit)}`;
}
