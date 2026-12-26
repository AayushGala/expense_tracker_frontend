import { test, expect } from '@playwright/test';
import {
  resetState, getAccounts, getCategories, createAccount, createSplitExpense, deleteAccount,
  getTransaction, listTransactions, setOwners,
} from '../helpers/api.js';
import { pickFromDropdown } from '../helpers/ui.js';

test.beforeEach(async () => {
  await resetState();
});

test('a person owing on two splits is written off in one go from the People page', async ({ page }) => {
  const accounts = await getAccounts();
  const categories = await getCategories();
  const hdfc = accounts.find((a) => a.name === 'HDFC Savings');
  const groceries = categories.find((c) => c.name === 'Groceries');
  const receivableAcct = accounts.find((a) => a.type === 'receivable');

  for (const [amount, notes] of [['600', 'Dinner'], ['400', 'Movie']]) {
    await createSplitExpense({
      totalAmount: amount, myShare: '0',
      accountId: hdfc.id, categoryId: groceries.id, receivableAccountId: receivableAcct.id,
      shares: [{ person_name: 'Rahul', amount: amount }], notes,
    });
  }

  await page.goto('/people');
  const card = page.locator('div', { hasText: 'Rahul' }).filter({ hasText: 'owes you' }).first();
  await expect(card.getByText('₹1,000.00').first()).toBeVisible();
  // History starts collapsed.
  await card.getByText('Rahul', { exact: true }).click();
  await expect(card.getByText('Dinner')).toBeVisible();
  await expect(card.getByText('Movie')).toBeVisible();

  await card.getByRole('button', { name: 'Write off' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/Write off · Rahul/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/settled with rahul/i)).toBeVisible({ timeout: 15_000 });

  await page.getByRole('button', { name: /Settled \(1\)/ }).click();
  // Settled people start collapsed; open the history.
  await page.getByText('Rahul', { exact: true }).click();
  await expect(page.getByText('Written off')).toBeVisible();
});

test('money from a person, then spending for them, nets into one balance', async ({ page }) => {
  const accounts = await getAccounts();
  const categories = await getCategories();
  const hdfc = accounts.find((a) => a.name === 'HDFC Savings');
  const groceries = categories.find((c) => c.name === 'Groceries');
  const receivableAcct = accounts.find((a) => a.type === 'receivable');

  await page.goto('/people');
  await page.getByRole('link', { name: /money with a person/i }).click();
  await page.locator('#txn-person').fill('Janki');
  await page.locator('#txn-amount').fill('1000');
  await pickFromDropdown(page, page.locator('button:has-text("Select account")').first(), /HDFC Savings/i);
  await page.getByRole('button', { name: /^Save$/ }).click();
  await expect(page.getByText(/^Saved$/)).toBeVisible({ timeout: 15_000 });

  await createSplitExpense({
    totalAmount: '700', myShare: '0',
    accountId: hdfc.id, categoryId: groceries.id, receivableAccountId: receivableAcct.id,
    shares: [{ person_name: 'Janki', amount: '700' }], notes: 'Her groceries',
  });

  await page.goto('/people');
  const card = page.locator('div', { hasText: 'Janki' }).filter({ hasText: 'you owe' }).first();
  await expect(card.getByText('₹300.00').first()).toBeVisible();

  await card.getByRole('button', { name: 'Money sent' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('input[type="number"]')).toHaveValue('300');
  await pickFromDropdown(page, dialog.locator('button:has-text("Select account")').first(), /HDFC Savings/i);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/settled with janki/i)).toBeVisible({ timeout: 15_000 });
});

test('paying for someone from the People page raises their balance without counting as spending', async ({ page }) => {
  await page.goto('/people');
  await page.getByRole('link', { name: /money with a person/i }).click();
  await page.locator('#txn-person').fill('Riya');
  await page.getByRole('button', { name: 'They owe me' }).click();
  await page.locator('#txn-amount').fill('450');
  await pickFromDropdown(page, page.locator('button:has-text("Select account")').first(), /ICICI Credit Card/i);
  await pickFromDropdown(page, page.locator('button:has-text("Not recorded")').first(), /Groceries/i);
  await page.getByRole('button', { name: /^Save$/ }).click();
  await expect(page.getByText(/^Saved$/)).toBeVisible({ timeout: 15_000 });

  await page.goto('/people');
  const card = page.locator('div', { hasText: 'Riya' }).filter({ hasText: 'owes you' }).first();
  await expect(card.getByText('₹450.00').first()).toBeVisible();
  await card.getByText('Riya', { exact: true }).click();
  await expect(card.getByText('Paid for their Groceries')).toBeVisible();

  await page.goto('/transactions');
  await expect(page.getByText('Spent (self)').locator('..').getByText('₹0.00')).toBeVisible();
  await expect(page.getByText('To person').first()).toBeVisible();
});

test.describe('with two owners', () => {
  let dues;

  test.beforeEach(async () => {
    await setOwners('Asha,Ravi');
    dues = [];
    for (const owner of ['Asha', 'Ravi']) dues.push(await createAccount({ name: `${owner} dues`, type: 'receivable', owner }));
  });

  test.afterEach(async () => {
    await resetState();
    await setOwners('');
    for (const account of dues) await deleteAccount(account.id);
  });

  test('what someone paid for us, and a write-off, are booked with the owner that was picked', async ({ page }) => {
    const accounts = await getAccounts();
    const groceries = (await getCategories()).find((c) => c.name === 'Groceries');
    await createSplitExpense({
      totalAmount: '600', myShare: '0', accountId: accounts.find((a) => a.name === 'HDFC Savings').id, categoryId: groceries.id,
      receivableAccountId: dues[1].id, shares: [{ person_name: 'Meera', amount: '600' }],
    });
    const bookedTo = async (note) => {
      const txn = (await listTransactions()).find((t) => t.notes.startsWith(note));
      return (await getTransaction(txn.id)).entries.map((e) => e.account_id).filter(Boolean);
    };
    const dialog = page.getByRole('dialog');

    await page.goto('/people');
    await page.getByRole('button', { name: 'I owe them' }).click();
    await dialog.locator('input[type="number"]').fill('200');
    await pickFromDropdown(page, dialog.getByRole('button', { name: 'Select category' }), 'Groceries');
    await pickFromDropdown(page, dialog.getByRole('button', { name: 'Unassigned' }), 'Ravi');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Meera owes you ₹400.00.')).toBeVisible();
    expect(await bookedTo('Paid for me by')).toEqual([dues[1].id]);

    await page.getByRole('button', { name: 'Write off' }).click();
    await pickFromDropdown(page, dialog.getByRole('button', { name: 'Unassigned' }), 'Ravi');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Settled with Meera')).toBeVisible();
    expect(await bookedTo('Written off')).toEqual([dues[1].id]);

    // Money says whose it is by its account.
    await page.getByRole('button', { name: /^Settled/ }).click();
    await page.getByRole('button', { name: 'Money sent' }).click();
    await expect(dialog.getByText('Owner', { exact: true })).toHaveCount(0);
  });
});
