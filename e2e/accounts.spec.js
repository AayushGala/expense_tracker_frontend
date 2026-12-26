import { test, expect } from '@playwright/test';
import {
  resetState, getAccounts, getCategories, createExpense, createSplitExpense, deleteAccount,
} from './helpers/api.js';

test.beforeEach(resetState);
test.afterAll(resetState);

test('net worth adds assets and what people owe, less what is owed', async ({ page }) => {
  const accounts = await getAccounts();
  const named = (name) => accounts.find((a) => a.name === name).id;
  const categoryId = (await getCategories()).find((c) => c.name === 'Groceries').id;
  await createExpense({ amount: 300, notes: '', accountId: named('ICICI Credit Card'), categoryId });
  await createSplitExpense({
    totalAmount: '1000', myShare: '400', accountId: named('HDFC Savings'), categoryId,
    receivableAccountId: named('Accounts Receivable'), shares: [{ person_name: 'Meera', amount: '600' }],
  });

  await page.goto('/accounts');
  // -1000 in the bank, 600 from Meera, 300 on the card.
  await expect(page.getByText('Net Worth').locator('../..').getByText('-₹700.00')).toBeVisible();
});

test('accounts without entries are folded, but one that was just added is not until the page is left', async ({ page }) => {
  const hdfc = (await getAccounts()).find((a) => a.name === 'HDFC Savings');
  const groceries = (await getCategories()).find((c) => c.name === 'Groceries');
  await createExpense({ amount: 300, notes: '', accountId: hdfc.id, categoryId: groceries.id });

  // Accounts are added in Settings; from there on without a reload.
  const name = `Kotak Savings ${Date.now()}`;
  await page.goto('/settings');
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Accounts', exact: true }).click();
  await page.getByPlaceholder('Account name').fill(name);
  await main.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(main.getByText(name)).toBeVisible();

  const links = page.getByRole('complementary').getByRole('navigation');
  await links.getByRole('link', { name: 'Accounts' }).click();
  await expect(main.getByText('HDFC Savings')).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Just added' })).toBeVisible();
  await expect(main.getByText(name)).toBeVisible();
  await expect(main.getByText('Zerodha')).toHaveCount(0);

  await links.getByRole('link', { name: 'People' }).click();
  await links.getByRole('link', { name: 'Accounts' }).click();
  await expect(main.getByText('HDFC Savings')).toBeVisible();
  await expect(main.getByText(name)).toHaveCount(0);
  await main.getByRole('button', { name: /^Unused \(\d+\) Nothing recorded/ }).click();
  await expect(main.getByText(name)).toBeVisible();
  await expect(main.getByText('Zerodha')).toBeVisible();

  await deleteAccount((await getAccounts()).find((a) => a.name === name).id);
});
