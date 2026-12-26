import { test, expect } from '@playwright/test';
import {
  resetState, getAccounts, getCategories, postSMS, fakeParse, getMessage, listTransactions,
} from '../helpers/api.js';

test.beforeEach(async () => {
  await resetState();
});

test('confirm a parsed SMS via the drawer creates a linked transaction', async ({ page }) => {
  const accounts = await getAccounts();
  const categories = await getCategories();
  const hdfc = accounts.find((a) => a.name === 'HDFC Savings');
  const groceries = categories.find((c) => c.name === 'Groceries');

  const stamp = Date.now();
  const body = `e2e drawer ${stamp}: Rs 500 debited at Swiggy`;
  // Seed a message that's already "parsed" — the drawer's Confirm button is
  // gated on parsed_amount != null and no linked transaction.
  const seeded = await postSMS({ sender: 'AD-HDFCBK', body, receivedAt: new Date().toISOString() });
  await fakeParse(seeded.id, {
    status: 'parsed',
    parsed_amount: '500.00',
    parsed_direction: 'debit',
    parsed_account_id: hdfc.id,
    parsed_category_id: groceries.id,
    parsed_date: '2026-05-17',
  });

  const noteMarker = `e2e-drawer-${stamp}`;

  await page.goto('/sms?source=all');
  await page.getByRole('table').getByText(body.slice(0, 40)).click();

  // Drawer opens; Expense type is selected by default (parsed_direction='debit').
  // Fill Notes with the marker so we can find the transaction afterward.
  await page.getByPlaceholder('Optional').fill(noteMarker);
  await page.getByRole('button', { name: /^confirm$/i }).click();

  await expect(page.getByText(/message confirmed as a transaction/i)).toBeVisible({ timeout: 15_000 });

  const rows = (await listTransactions()).filter((t) => t.notes === noteMarker);
  expect(rows.length).toBe(1);

  const message = await getMessage(seeded.id);
  expect(message.status).toBe('confirmed');
  expect(message.transaction_id).toBe(rows[0].id);
});
