import { test, expect } from '@playwright/test';
import { resetState, getAccounts, getCategories, createExpense, saveBudget } from './helpers/api.js';

const firstOfMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};

test.beforeEach(resetState);
test.afterAll(resetState);

test('categories are listed by spending, searched, and lead to their insights', async ({ page }) => {
  const accountId = (await getAccounts()).find((a) => a.name === 'HDFC Savings').id;
  const categories = await getCategories();
  const id = (name) => categories.find((c) => c.name === name).id;
  const spend = (amount, name, beneficiary = 'self') => createExpense({
    amount, notes: '', accountId, categoryId: id(name), date: firstOfMonth(), beneficiary,
  });
  await spend(700, 'Gifts');
  await spend(1200, 'Groceries');
  await spend(400, 'Dining Out');
  await spend(999, 'Groceries', 'family');
  await saveBudget(id('Groceries'), { limit: 1000 });

  await page.goto('/');
  await page.getByRole('link', { name: 'Categories' }).click();
  const spent = page.getByRole('region', { name: 'Spent' });
  await expect(spent.getByText('₹2,300')).toBeVisible();
  await expect(spent.getByRole('listitem')).toHaveText([
    /^Food & Drink₹1,600/, /^Groceries₹1,200₹200 over · limit ₹1,000/, /^Dining Out₹400/, /^Gifts₹700/,
  ]);

  // What had no spending is folded, and the search finds it all the same.
  await expect(page.getByRole('link', { name: /^Fuel/ })).toHaveCount(0);
  await page.getByRole('button', { name: /^Nothing spent \(/ }).click();
  await expect(page.getByRole('link', { name: /^Fuel/ })).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Search categories' });
  await search.fill('elec');
  await expect(page.getByRole('main').getByRole('listitem')).toHaveText([/^Electronicsin Shopping₹0/]);
  await search.fill('groc');
  await page.getByRole('link', { name: /^Groceries/ }).click();

  // The same number there: what was for the family is left out.
  await expect(page).toHaveURL(/\/reports\/categories\/\d+\?month=.*beneficiaries=self/);
  await expect(page.getByText('· Only for Self')).toBeVisible();
  await expect(page.getByText('₹1,200.00').first()).toBeVisible();
});
