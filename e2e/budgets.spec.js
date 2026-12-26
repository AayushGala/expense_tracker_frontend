import { test, expect } from '@playwright/test';
import {
  resetState, getAccounts, getCategories, createExpense, saveBudget, getBudgets,
} from './helpers/api.js';
import { pickFromDropdown } from './helpers/ui.js';

const day = (monthsAgo = 0) => {
  const d = new Date();
  const first = new Date(d.getFullYear(), d.getMonth() - monthsAgo, 1);
  return `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}-01`;
};

let accountId, groceries, dining, food, gifts;

const spend = (amount, category, { monthsAgo = 0, beneficiary = 'self' } = {}) => createExpense({
  amount, notes: '', accountId, categoryId: category.id, date: day(monthsAgo), beneficiary,
});

test.beforeAll(async () => {
  accountId = (await getAccounts()).find((a) => a.name === 'HDFC Savings').id;
  const categories = await getCategories();
  const named = (name) => categories.find((c) => c.name === name);
  [groceries, dining, food, gifts] = ['Groceries', 'Dining Out', 'Food & Drink', 'Gifts'].map(named);
});

test.beforeEach(resetState);
test.afterAll(resetState);

test('a month shows what is left of each budget, and what is over', async ({ page }) => {
  await spend(1200, groceries);
  await spend(650, groceries, { beneficiary: 'family' });
  await spend(1500, gifts);
  await saveBudget(food.id, { limit: 5000 });
  await saveBudget(groceries.id, { limit: 3000 });
  await saveBudget(gifts.id, { limit: 1000 });

  await page.goto('/');
  await page.getByRole('link', { name: 'Budgets' }).click();
  const monthly = page.getByRole('region', { name: 'Monthly' });
  await expect(monthly.getByRole('button', { name: /^Gifts ₹500 over/ })).toContainText('₹1,500 of ₹1,000');
  const row = monthly.getByRole('button', { name: /^Groceries/ });
  await expect(row).toContainText('₹1,800 left');
  await expect(row).toContainText('+ ₹650 for others, not counted');
  await expect(monthly.getByRole('button', { name: /^Food & Drink/ })).toContainText('₹3,800 left');
  // Groceries counts once in the total, inside Food & Drink.
  await expect(page.getByText('₹2,700 of ₹6,000 in your budgets')).toBeVisible();

  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(page.getByText(/^No budgets in /)).toBeVisible();
  await expect(page.getByRole('button', { name: '+ Add a budget' })).toHaveCount(0);
});

test('a budget is added, changed and removed', async ({ page }) => {
  await spend(900, dining, { monthsAgo: 1 });
  await saveBudget(gifts.id, { limit: 1000 });

  await page.goto('/budgets');
  await page.getByRole('button', { name: '+ Add a budget' }).click();
  const dialog = page.getByRole('dialog');
  await pickFromDropdown(page, dialog.getByRole('button', { name: 'Select category' }), 'Dining Out');
  await expect(dialog.getByText('You spend about ₹900 a month')).toBeVisible();
  await dialog.getByRole('button', { name: 'Use ₹900 a month' }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  const row = page.getByRole('button', { name: /^Dining Out/ });
  await expect(row).toContainText('₹900 left');

  await row.click();
  await dialog.getByLabel('Limit').fill('24000');
  await dialog.getByRole('button', { name: 'Yearly' }).click();
  await expect(dialog.getByText(/about ₹2,000 a month/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('region', { name: 'Yearly' }).getByRole('button', { name: /^Dining Out/ })).toBeVisible();
  expect((await getBudgets()).find((b) => b.category_id === dining.id)).toMatchObject({ limit: '24000.00', period: 'year' });

  await row.click();
  await dialog.getByRole('button', { name: 'Remove budget' }).click();
  await page.getByRole('dialog').last().getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.getByText('Budget removed')).toBeVisible();
  await expect(row).toHaveCount(0);
  expect(await getBudgets()).toHaveLength(1);
});

test('what the server refuses is said in the form', async ({ page }) => {
  await saveBudget(food.id, { limit: 5000 });
  await page.goto('/budgets');
  await page.getByRole('button', { name: '+ Add a budget' }).click();
  const dialog = page.getByRole('dialog');
  await pickFromDropdown(page, dialog.getByRole('button', { name: 'Select category' }), 'Groceries');
  await dialog.getByLabel('Limit').fill('20000');
  await dialog.getByRole('button', { name: 'Yearly' }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByText(/Groceries cannot be yearly/)).toBeVisible();
});

test('without budgets the suggestions can be saved together', async ({ page }) => {
  for (const monthsAgo of [1, 2, 3]) {
    await spend(4200, groceries, { monthsAgo });
    await spend(700, gifts, { monthsAgo });
  }
  await page.goto('/budgets');
  await expect(page.getByText('No budgets yet')).toBeVisible();
  // The group is ticked, not its member.
  await expect(page.getByRole('checkbox', { name: /^Food & Drink/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /^Groceries/ })).not.toBeChecked();
  await page.getByRole('checkbox', { name: /^Gifts/ }).uncheck();
  await page.getByRole('button', { name: 'Save 1 budget' }).click();
  await expect(page.getByRole('button', { name: /^Food & Drink ₹4,500 left/ })).toBeVisible();
  expect(await getBudgets()).toHaveLength(1);
});
