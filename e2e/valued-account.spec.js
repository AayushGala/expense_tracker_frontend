import { test, expect } from '@playwright/test';
import {
  clearInvestments, createAccount, createTransfer, deleteAccount, getAccounts, resetState, seedInvestments, setOwners, todayISO,
} from './helpers/api.js';

// Public names and ISINs; the units and prices are invented.
const FUND = 'INF879O01027';
const BANK = 'INE090A01021';
const NAMES = ['Asha’s broker', 'Asha’s other broker'];

const accountNamed = async (name) => (await getAccounts()).find((a) => a.name === name);

async function clean() {
  await resetState();
  clearInvestments();
  for (const a of await getAccounts()) if (NAMES.includes(a.name)) await deleteAccount(a.id);
}

test.beforeEach(async () => {
  await clean();
  await setOwners('Asha,Ravi');
  const hdfc = await accountNamed('HDFC Savings');
  for (const name of NAMES) await createAccount({ name, type: 'asset', owner: 'Asha' });
  // 50,000 put in, before the investments were known; worth 80,000 now.
  await createTransfer({
    amount: '50000', fromAccountId: hdfc.id, toAccountId: (await accountNamed(NAMES[0])).id, date: todayISO(75),
  });
  seedInvestments({
    securities: [
      { key: FUND, name: 'PARAG PARIKH FLEXI CAP FUND', amfi: 'fund', quotes: { [todayISO(1)]: 80 } },
      { key: BANK, name: 'ICICI BANK LTD' },
    ],
    statements: [{ owner: 'Asha', date: todayISO(40), opening: true, rows: { [FUND]: 1000, [BANK]: 10 } }],
    valuations: [{ owner: 'Asha', date: todayISO(35), value: 76000 }],
  });
});
test.afterAll(async () => {
  await clean();
  await setOwners('');
});

const editForm = (page, name) => page.getByRole('main').locator('div.group').filter({ hasText: name });

async function valueFromInvestments(page, name) {
  await page.goto('/settings');
  await page.getByRole('main').getByRole('button', { name: 'Accounts', exact: true }).click();
  const row = editForm(page, name);
  await row.hover();
  await row.getByRole('button', { name: 'Edit', exact: true }).click();
  // The name is now in a field, so the row is found by its form.
  const form = page.locator('div.group').filter({ has: page.getByRole('button', { name: 'Save', exact: true }) });
  await expect(form).toContainText('Net worth counts this account at what Asha’s investments are worth today, not at the money put in.');
  await form.getByRole('switch', { name: 'Value from Investments' }).click();
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  return form;
}

test('an account valued by investments counts at what they are worth, on every page', async ({ page }) => {
  await valueFromInvestments(page, NAMES[0]);
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);

  // 80,000 of investments, less the 50,000 that left the bank.
  await page.goto('/accounts');
  const main = page.getByRole('main');
  await expect(main.getByText('Put in ₹50,000 · gain +₹30,000 (+60.0%)')).toBeVisible();
  await expect(main.getByText('Some holdings have no price')).toBeVisible();
  await expect(main.getByText('₹80,000.00', { exact: true })).toBeVisible();
  await expect(main.getByText('Total Assets').locator('..')).toContainText('₹30,000.00');
  await expect(main.getByText('Net Worth').locator('../..')).toContainText('₹30,000.00');

  await main.getByText(NAMES[0], { exact: true }).click();
  const ledger = page.getByRole('dialog');
  await expect(ledger.getByText('Current value').locator('..')).toContainText('₹80,000.00');
  await expect(ledger.getByText('The entries below are money put in.')).toBeVisible();
  await expect(ledger).toContainText('+₹50,000.00');
  await ledger.getByRole('link', { name: 'Investments' }).click();
  await expect(page).toHaveURL(/\/investments\?owner=Asha$/);

  await page.goto('/');
  await expect(main.getByText('₹30,000.00').first()).toBeVisible();
  await main.getByRole('button', { name: 'Asha', exact: true }).click();
  await expect(main.getByText('Assets').locator('..')).toContainText('₹80,000.00');

  await page.goto('/reports?tab=networth');
  await expect(main.getByText('Net worth now').locator('..')).toContainText('₹30,000.00');
  await expect(main.getByText(/^Investments at market value from \d{2} \w+ \d{4}; before that, at money put in\.$/)).toBeVisible();

  await page.addInitScript(() => localStorage.setItem('hideAmounts', '1'));
  await page.goto('/accounts');
  await expect(main.getByText('Put in ₹ •••••• · gain ₹ ••••••')).toBeVisible();
  await expect(main.getByText(/₹\d/)).toHaveCount(0);
});

test('a second account of the same owner cannot be valued by them too', async ({ page }) => {
  await valueFromInvestments(page, NAMES[0]);
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);

  const form = await valueFromInvestments(page, NAMES[1]);
  await expect(form.getByText('another active account of this owner, or another shared one, is already valued by investments')).toBeVisible();
  expect((await accountNamed(NAMES[1])).valued_by_investments).toBe(false);
});
