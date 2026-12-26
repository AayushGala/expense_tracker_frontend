import { test, expect } from '@playwright/test';
import { resetState, postSMS, fakeParse, getMessage } from '../helpers/api.js';

test.beforeEach(async () => {
  await resetState();
});

test('Reparse button reruns the pipeline and shows a toast', async ({ page }) => {
  const stamp = Date.now();
  const body = `e2e reparse ${stamp}`;

  // Receive → make it look like a previously-parsed message.
  const sms = await postSMS({ sender: 'AD-HDFCBK', body, receivedAt: new Date().toISOString() });
  await fakeParse(sms.id, {
    status: 'parsed',
    parsed_type: 'expense',
    parsed_amount: '500.00',
    parsed_direction: 'debit',
    parse_confidence: 'high',
    parse_note: 'seeded parse',
  });

  await page.goto('/sms?source=all');
  const row = page.getByRole('table').getByRole('row').filter({ hasText: body });
  await expect(row.getByText('In Review')).toBeVisible();
  await row.click();

  // Drawer opens. Click Reparse.
  await page.getByRole('button', { name: /reparse/i }).click();
  await expect(page.getByText(/queued for parsing/i)).toBeVisible({ timeout: 15_000 });
  await expect(row.getByText('Waiting for the parser')).toBeVisible();

  // The model is off in e2e. The pipeline then keeps the message pending, to
  // try again later, and writes the reason in the note: that note shows it ran.
  await expect.poll(async () => (await getMessage(sms.id)).parse_note, { timeout: 15_000 })
    .toMatch(/^Waiting for the model: /);

  // Nothing of the old parse is left.
  expect(await getMessage(sms.id)).toMatchObject({
    status: 'pending',
    parsed_type: '',
    parsed_amount: null,
    parsed_direction: '',
    parse_confidence: '',
  });
});
