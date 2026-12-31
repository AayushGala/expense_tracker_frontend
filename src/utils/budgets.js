import { D, Decimal } from './money';
import { formatWholeINR } from './formatters';
import { inIndia } from './today';

// Budgets in words and in the order they are shown, as in the phone app. The
// server counts what was spent (for self only) and what is left; nothing here
// adds it up again. Every function that writes an amount takes `money`, so that a
// page can hide amounts. Pure functions, tested in budgets.test.js.

/**
 * 'over', 'near' (from 80 percent) or 'ok'. A month that ended within its
 * limit went well, however close it was.
 */
export function shownLevel(budget) {
  return budget.status === 'near' && !budget.pace && budget.period === 'month' ? 'ok' : budget.status;
}

/** "₹800 left", "₹1,200 over", "Nothing left" */
export function leftWords(remaining, money = formatWholeINR) {
  const left = D(remaining);
  if (left.gt(0)) return `${money(left)} left`;
  if (left.lt(0)) return `${money(left.abs())} over`;
  return 'Nothing left';
}

/** "84%"; a sliver is not nothing, and just over the limit is not 100. */
export function percentWords(percent) {
  if (percent > 0 && percent < 1) return '1%';
  if (percent > 100 && percent < 101) return '101%';
  if (percent > 99 && percent < 100) return '99%';
  return `${Math.round(percent)}%`;
}

/** "9 days to go", for the days after today. */
export function daysToGo(today = inIndia()) {
  const left = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate() - today.getDate();
  if (left === 0) return 'Last day';
  return left === 1 ? '1 day to go' : `${left} days to go`;
}

export const periodWords = (period) => (period === 'year' ? 'a year' : 'a month');

/** An estimate, without digits that claim more than it knows: ₹18,437 is ₹18,400. */
export function rounded(amount) {
  const value = D(amount);
  const size = value.abs();
  let step = 1000;
  if (size.lt(1000)) step = 10;
  else if (size.lt(100000)) step = 100;
  return value.div(step).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).times(step);
}

/** "about ₹4,400 a month", for what a category usually costs. */
export const averageWords = (average, money = formatWholeINR) => `about ${money(rounded(average))} a month`;

/**
 * The budgets of one period in the server's order, the most urgent first. A
 * parent and its children stay together, at the place of the most urgent.
 */
export function budgetLines(budgets, period) {
  const ofPeriod = budgets.filter((b) => b.period === period);
  const ids = new Set(ofPeriod.map((b) => b.category_id));
  const families = new Map();
  for (const budget of ofPeriod) {
    const isUnderParent = ids.has(budget.parent_id);
    const key = isUnderParent ? budget.parent_id : budget.category_id;
    if (!families.has(key)) families.set(key, []);
    families.get(key).push({ budget, isUnderParent });
  }
  return [...families.values()].flatMap((lines) => [
    ...lines.filter((l) => !l.isUnderParent), ...lines.filter((l) => l.isUnderParent),
  ]);
}

/** Before this day of the month its pace says nothing about the month. */
const FIRST_DAY_TO_PROJECT = 5;

/** Fewer payments than this are not a rate: rent is paid once and does not go on. */
const PAYMENTS_FOR_A_RATE = 4;

/** What a budget says besides how much is left; '' when that is enough. */
export function budgetNote(budget, money = formatWholeINR) {
  const { pace, year } = budget;
  const near = shownLevel(budget) === 'near' ? 'Close to the limit' : '';
  if (year) {
    // Advice for the months to come is not for a month that is over.
    if (!pace || !D(year.safe_per_month).gt(0)) return near;
    // Down to a round amount: what is safe to spend is never rounded up.
    const step = D(year.safe_per_month).lt(100) ? 1 : 10;
    const safe = D(year.safe_per_month).div(step).floor().times(step);
    return `About ${money(safe)} per month is safe`;
  }
  const isAhead = pace?.over_limit && pace.day >= FIRST_DAY_TO_PROJECT && budget.transaction_count >= PAYMENTS_FOR_A_RATE;
  if (budget.status !== 'over' && isAhead) return `On course for ${money(rounded(pace.projected_spent))}`;
  return near;
}

/** "+ ₹650 for others, not counted"; '' when there was none. */
export const othersWords = (forOthers, money = formatWholeINR) =>
  (D(forOthers).gt(0) ? `+ ${money(forOthers)} for others, not counted` : '');

/**
 * What a budget's bar shows, in percent of its width. Over the limit the whole
 * bar is what was spent, and `limitAt` is where the limit was.
 */
export function meter(percentUsed, pace) {
  const isOver = percentUsed > 100;
  return {
    filled: Math.min(100, Math.max(0, percentUsed)),
    limitAt: isOver ? 10000 / percentUsed : null,
    // Where an even spending would be today.
    paceAt: pace && !isOver ? (pace.day / pace.days) * 100 : null,
  };
}

/**
 * Options for the category of a new budget: expense categories without a
 * limit, children under their parent. A parent can have a limit as well.
 */
export function budgetCategoryOptions(categories, limitedIds) {
  const able = categories.filter((c) => c.type === 'expense' && !c.role);
  const byName = (a, b) => a.name.localeCompare(b.name);
  return able.filter((c) => !c.parent_id).sort(byName).flatMap((parent) => {
    const children = able.filter((c) => c.parent_id === parent.id && !limitedIds.has(c.id)).sort(byName)
      .map((c) => ({ value: String(c.id), label: `  ${c.name}` }));
    if (!limitedIds.has(parent.id)) return [{ value: String(parent.id), label: parent.name }, ...children];
    return children.length > 0 ? [{ value: `__group_${parent.id}`, label: parent.name, disabled: true }, ...children] : [];
  });
}

// ---- choosing limits from the server's suggestions ----

/** How many groups start ticked: enough to be useful, few enough to look through. */
const STARTS_WITH = 6;

/** A member this small in its group starts unticked, in percent of the group. */
const SMALL_MEMBER = 5;

/**
 * The suggestions as they are shown: groups by size, each with its members.
 * The largest groups start ticked: the group itself, or its members where one
 * of them is yearly, because the server takes no yearly limit inside a
 * monthly one.
 */
export function suggestionLines(suggestions) {
  const ids = new Set(suggestions.map((s) => s.category_id));
  const families = new Map();
  for (const s of suggestions) {
    const key = ids.has(s.parent_id) ? s.parent_id : s.category_id;
    if (!families.has(key)) families.set(key, []);
    families.get(key).push(s);
  }
  // The server sends the largest first, so a group stands at its largest one.
  return [...families.values()].flatMap((family, at) => {
    const parent = family.find((s) => !ids.has(s.parent_id));
    const members = family.filter((s) => s !== parent);
    const isTicked = at < STARTS_WITH;
    const byMember = parent.period === 'month' && members.some((s) => s.period === 'year');
    const line = (suggestion, isUnderParent, isOn) => ({
      suggestion, isUnderParent, isOn, amount: D(suggestion.suggested_limit).toString(), problem: '',
    });
    return [
      line(parent, false, isTicked && !byMember),
      ...members.map((s) => {
        const isSmall = D(s.average_spent).times(100).lt(D(parent.average_spent).times(SMALL_MEMBER));
        return line(s, true, isTicked && byMember && !isSmall);
      }),
    ];
  });
}

/** What stops the ticked lines from being saved together: { category id: sentence }. */
export function suggestionProblems(lines) {
  const on = new Map(lines.filter((l) => l.isOn).map((l) => [l.suggestion.category_id, l]));
  const problems = {};
  for (const [id, { suggestion, amount }] of on) {
    const parent = on.get(suggestion.parent_id)?.suggestion;
    if (!D(amount).gt(0)) problems[id] = 'Type a limit, or untick it.';
    else if (suggestion.period === 'year' && parent?.period === 'month') {
      problems[id] = `It counts inside ${parent.name}, which is monthly. Untick one of the two.`;
    }
  }
  return problems;
}
