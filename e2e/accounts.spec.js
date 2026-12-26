import { test, expect } from '@playwright/test';
import {
  resetState, getAccounts, getCategories, createExpense, createSplitExpense,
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
