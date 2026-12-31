import { test, expect } from '@playwright/test';
import {
  addGold, clearInvestments, createAccount, createInvestment, createTransfer, deleteAccount, fakeParse, getAccounts, getMessage,
  getTransaction, listTransactions, postSMS, resetState, seedInvestments, setOwners, todayISO,
} from './helpers/api.js';
import { pickFromDropdown } from './helpers/ui.js';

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
  const form = page.getByRole('dialog').filter({ has: page.getByLabel('Grams', { exact: true }) });
  await form.getByLabel('Grams', { exact: true }).fill(grams);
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
  await expect(detail.getByRole('listitem').first()).toHaveText(`Bought 3 g₹39,000${dayWords(todayISO())} · ₹13,000.00 a gramDelete`);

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
  await expect(purchases.getByRole('listitem')).toContainText('Bought 2.5 g₹31,000');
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

test.describe('a payment into the gold account', () => {
  let goldId;
  let bankId;
  test.beforeEach(async () => {
    seedInvestments({ securities: [GOLD] });
    goldId = (await createAccount({ name: ACCOUNT, type: 'asset', isValued: true })).id;
    bankId = (await getAccounts()).find((a) => a.name === 'HDFC Savings').id;
  });

  const gramsOf = async () => (await listTransactions()).map((t) => t.gold_grams);
  const gold = (page) => page.getByRole('region', { name: 'Gold', exact: true });

  test('buys gold in one step, and the purchase follows it', async ({ page }) => {
    await page.goto('/transactions/new?type=investment');
    await page.getByLabel('Amount', { exact: true }).fill('46000');
    await pickFromDropdown(page, page.getByRole('button', { name: 'Select source account' }), /HDFC Savings/);
    const grams = page.getByLabel('Grams', { exact: true });
    await pickFromDropdown(page, page.getByRole('button', { name: 'Select investment account' }), /Zerodha/);
    await expect(grams).toHaveCount(0);
    await pickFromDropdown(page, page.getByRole('main').getByRole('button', { name: 'Zerodha' }), ACCOUNT);
    await expect(page.getByText('The gold purchase is made from this payment.')).toBeVisible();
    await grams.fill('four');
    await page.getByRole('button', { name: 'Save Investment' }).click();
    await expect(page.getByRole('alert')).toContainText('must be a number');
    await grams.fill('4');
    await page.getByRole('button', { name: 'Save Investment' }).click();
    await expect(page.getByText('Transaction saved')).toBeVisible();
    expect(await gramsOf()).toEqual(['4']);

    await page.goto('/investments');
    await expect(gold(page).getByRole('row').nth(1)).toContainText('4 g₹46,000₹48,000');
    await gold(page).getByRole('row').nth(1).click();
    const purchase = page.getByRole('region', { name: 'Purchases' }).getByRole('listitem');
    await expect(purchase).toHaveText(`Bought 4 g₹46,000${dayWords(todayISO())} · ₹11,500.00 a gramOpen payment`);
    await expect(purchase.getByRole('button', { name: /Delete/ })).toHaveCount(0);

    // Its amount changes at the payment, and the grams are there still.
    await purchase.getByRole('link', { name: /^Open the payment/ }).click();
    await expect(grams).toHaveValue('4');
    await page.getByLabel('Amount', { exact: true }).fill('47000');
    await page.getByRole('button', { name: 'Update Investment' }).click();
    await expect(page).toHaveURL(/\/investments/);
    await expect(gold(page).getByRole('row').nth(1)).toContainText('4 g₹47,000₹48,000+₹1,000');

    // Without grams it is a payment only.
    await gold(page).getByRole('row').nth(1).click();
    await purchase.getByRole('link', { name: /^Open the payment/ }).click();
    await grams.fill('');
    await page.getByRole('button', { name: 'Update Investment' }).click();
    await expect(page.getByRole('button', { name: '1 payment for gold without grams' })).toBeVisible();
    await expect(gold(page)).toHaveCount(0);
    expect(await gramsOf()).toEqual([null]);
  });

  test('without grams is told, and gets them', async ({ page }) => {
    await addGold({ date: todayISO(200), grams: '1', amount: '11000' });
    const { id } = await createInvestment({ amount: '37000', fromAccountId: bankId, toAccountId: goldId, date: todayISO(20) });
    await page.goto('/investments');
    await gold(page).getByRole('button', { name: '1 payment for gold without grams' }).click();
    const waiting = page.getByRole('region', { name: 'Payments without grams' });
    await expect(waiting).toContainText(`${dayWords(todayISO(20))} · Paid ₹37,000`);
    await waiting.getByRole('button', { name: /^Add grams/ }).click();
    await waiting.getByLabel(/^Grams bought/).fill('3');
    await waiting.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(waiting).toHaveCount(0);
    const purchases = page.getByRole('region', { name: 'Purchases' }).getByRole('listitem');
    await expect(purchases).toHaveCount(2);
    await expect(purchases.first()).toContainText('Bought 3 g₹37,000');
    // The one of the payment is changed there, the other one is entered by hand.
    await expect(purchases.first().getByRole('link', { name: /^Open the payment/ })).toBeVisible();
    await expect(purchases.first().getByRole('button', { name: /^Delete/ })).toHaveCount(0);
    await expect(purchases.last().getByRole('button', { name: /^Delete/ })).toBeVisible();
    expect((await getTransaction(id)).gold_grams).toBe('3');
  });

  const seedMail = async () => {
    const { id } = await postSMS({ sender: 'alerts@bank.example', body: 'Rs 25000 spent at a jeweller', receivedAt: new Date().toISOString() });
    return fakeParse(id, {
      source: 'email', status: 'parsed', parsed_type: 'investment', parsed_direction: 'debit', parsed_amount: '25000.00',
      parsed_account_id: bankId, parsed_to_account_id: goldId, parsed_date: todayISO(),
    });
  };

  test('takes the grams when its mail is confirmed in the list', async ({ page }) => {
    const mail = await seedMail();
    await page.goto('/sms');
    await page.getByRole('table').getByText('Rs 25000 spent at a jeweller').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Grams', { exact: true }).fill('two');
    await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText('must be a number');
    await dialog.getByLabel('Grams', { exact: true }).fill('2');
    await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(page.getByText('Message confirmed as a transaction')).toBeVisible();
    expect(await gramsOf()).toEqual(['2']);
    expect((await getMessage(mail.id)).status).toBe('confirmed');
  });

  test('takes the grams on the review card, and changes them there', async ({ page }) => {
    await seedMail();
    await page.goto('/sms/review');
    const grams = page.getByLabel('Grams', { exact: true });
    await grams.fill('2');
    await page.getByRole('button', { name: 'Confirm transaction' }).click();
    await expect(page.getByText('Transaction created')).toBeVisible();
    await expect(page.getByText('Changes save automatically')).toBeVisible();
    await expect(grams).toHaveValue('2');
    expect(await gramsOf()).toEqual(['2']);
    await grams.fill('x');
    await grams.blur();
    await expect(page.getByRole('alert')).toContainText('must be a number');
    await grams.fill('2.5');
    await grams.blur();
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    expect(await gramsOf()).toEqual(['2.5']);
  });
});
