import { test, expect } from '@playwright/test';
import {
  addGold, clearInvestments, createAccount, createTransfer, deleteAccount, getAccounts, resetState, seedInvestments, setOwners, todayISO,
} from './helpers/api.js';

// Invented prices and amounts. The price of gold is one that is stored, as after a refresh.
const FUND = 'INF879O01027';
const ACCOUNT = 'Gold at home';
const yesterday = todayISO(1);
const GOLD = { key: 'GOLD-24K', name: 'Gold (24 karat)', quotes: { [yesterday]: 12000 } };
const dayWords = (day) => new Date(`${day}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

async function clean() {
  await resetState();
  clearInvestments();
  for (const a of await getAccounts()) if (a.name === ACCOUNT) await deleteAccount(a.id);
}

test.beforeEach(async ({ page }) => {
  await clean();
  await setOwners('Asha,Ravi');
  // Never the real sources.
  await page.route(/\/api\/investments\/(prices|allocation)\/refresh$/, (route) => route.abort());
});
test.afterAll(async () => {
  await clean();
  await setOwners('');
});

const seedWithFund = () => seedInvestments({
  securities: [{ key: FUND, name: 'PARAG PARIKH FLEXI CAP FUND', amfi: 'fund', quotes: { [yesterday]: 80 } }, GOLD],
  statements: [{ owner: 'Asha', date: todayISO(400), opening: true, rows: {} }],
  history: [{ owner: 'Asha', type: 'buy', key: FUND, date: todayISO(365), units: 1000, price: 64 }],
});

async function fillGold(page, grams, amount) {
  const form = page.getByRole('dialog').filter({ has: page.getByLabel('Grams') });
  await form.getByLabel('Grams').fill(grams);
  await form.getByLabel('Amount paid').fill(amount);
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  return form;
}

test('gold is added, is Shared and in grams, and a purchase is deleted', async ({ page }) => {
  seedWithFund();
  await page.goto('/investments');
  const total = page.getByRole('region', { name: 'Total' });
  await expect(total).toContainText('₹80,000');
  await expect(page.getByRole('button', { name: 'Combined', exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Add gold' }).click();
  const form = await fillGold(page, '2', '25000');
  await expect(form).toHaveCount(0);
  const gold = page.getByRole('region', { name: 'Gold', exact: true });
  await expect(gold.getByRole('row').nth(1)).toContainText('₹12,000.00 a gram2 g₹25,000₹24,000−₹1,000');
  await expect(page.getByRole('button', { name: 'Add gold' })).toHaveCount(0);

  await gold.getByRole('row').nth(1).click();
  const detail = page.getByRole('dialog').filter({ has: page.getByRole('region', { name: 'Purchases' }) });
  await detail.getByRole('button', { name: 'Add purchase' }).click();
  // The same one again is refused, and the form stays.
  await fillGold(page, '2', '25000');
  await expect(form.getByRole('alert')).toContainText('is there already');
  await fillGold(page, '3', '39000');
  await expect(form).toHaveCount(0);
  await expect(detail.getByRole('listitem')).toHaveCount(2);
  await expect(detail).toContainText('Weight5 g');
  await expect(detail).toContainText('Average price, a gram₹12,800.00');
  await expect(detail).toContainText('Current price, a gram₹12,000.00');
  await expect(detail).toContainText('IBJA rate for 999 gold, without GST and making charges.');
  await expect(detail.getByRole('listitem').first()).toContainText(`3 g₹36,000${dayWords(todayISO())} · Paid ₹39,000−₹3,000`);

  await detail.getByRole('button', { name: /^Delete the purchase/ }).first().click();
  const question = page.getByRole('dialog').filter({ hasText: 'Delete this purchase?' });
  await expect(question).toContainText('3 g bought on');
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(detail.getByRole('listitem')).toHaveCount(2);
  await detail.getByRole('button', { name: /^Delete the purchase/ }).first().click();
  await question.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(detail.getByRole('listitem')).toHaveCount(1);
  await expect(detail).toContainText('Weight2 g');
  await page.keyboard.press('Escape');

  await expect(total).toContainText('₹1,04,000');
  await page.getByRole('button', { name: 'Combined', exact: true }).click();
  await page.getByRole('option', { name: 'Shared' }).click();
  await expect(page).toHaveURL(/\?owner=$/);
  await expect(total).toContainText('₹24,000');
  await expect(page.getByRole('region', { name: 'Mutual funds' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Allocation' }).click();
  await expect(page.getByRole('region', { name: 'Allocation' })).toContainText('100.0%₹24,000');
});

test('gold can be the first thing that is held, and fits on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/investments');
  await expect(page.getByText('No holdings yet')).toBeVisible();
  await page.getByRole('button', { name: 'Add gold' }).click();
  await fillGold(page, '2.5', '31000');
  await expect(page.getByText('Gold added. Press “Refresh prices” to get its price now.')).toBeVisible();
  const row = page.getByRole('region', { name: 'Gold', exact: true }).getByRole('listitem');
  await expect(row).toContainText('No price yet');
  await expect(row).toContainText('2.5 g');
  await expect(page.getByText(/first monthly statement/)).toHaveCount(0);
  const fits = (locator) => locator.evaluate((el) => el.scrollWidth <= el.clientWidth);
  expect(await fits(page.getByRole('main'))).toBe(true);
  await row.click();
  const purchases = page.getByRole('region', { name: 'Purchases' });
  await expect(purchases.getByRole('listitem')).toContainText('Paid ₹31,000');
  // The body of the dialog, which would scroll sideways.
  expect(await fits(purchases.locator('xpath=ancestor::div[contains(@class, "overflow-y-auto")]'))).toBe(true);
});

test('an account without an owner counts at the value of the gold', async ({ page }) => {
  seedInvestments({ securities: [GOLD] });
  await addGold({ date: todayISO(365), grams: '5', amount: '50000' });
  await createAccount({ name: ACCOUNT, type: 'asset' });
  const accounts = await getAccounts();
  const idOf = (name) => accounts.find((a) => a.name === name).id;
  await createTransfer({ amount: '50000', fromAccountId: idOf('HDFC Savings'), toAccountId: idOf(ACCOUNT), date: todayISO(365) });

  await page.goto('/settings');
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Accounts', exact: true }).click();
  const row = main.locator('div.group').filter({ hasText: ACCOUNT });
  await row.hover();
  await row.getByRole('button', { name: 'Edit', exact: true }).click();
  const form = main.locator('div.group').filter({ has: page.getByRole('button', { name: 'Save', exact: true }) });
  await expect(form).toContainText('Without an owner, net worth counts this account at the value of the shared gold, not at the money put in.');
  await form.getByRole('switch', { name: 'Value from Investments' }).click();
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);

  // 60,000 of gold, less the 50,000 that left the bank.
  await page.goto('/accounts');
  await expect(main.getByText('Put in ₹50,000 · gain +₹10,000 (+20.0%)')).toBeVisible();
  await expect(main.getByText('Current value of the gold')).toBeVisible();
  await expect(main.getByText('Net Worth').locator('../..')).toContainText('₹10,000.00');

  // What is added or deleted on the Investments page counts there too.
  await main.getByRole('link', { name: 'Investments' }).click();
  await expect(page).toHaveURL(/\/investments\?owner=$/);
  await page.getByRole('region', { name: 'Gold', exact: true }).getByRole('row').nth(1).click();
  await page.getByRole('button', { name: 'Add purchase' }).click();
  await fillGold(page, '1', '12500');
  await expect(page.getByRole('region', { name: 'Purchases' }).getByRole('listitem')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Accounts', exact: true }).first().click();
  await expect(main.getByText('Net Worth').locator('../..')).toContainText('₹22,000.00');
});
