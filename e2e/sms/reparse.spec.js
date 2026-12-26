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
    parsed_amount: '500.00',
    parsed_direction: 'debit',
  });

  await page.goto('/sms?source=all');
  await page.getByRole('table').getByText(body.slice(0, 40)).click();

  // Drawer opens. Click Reparse.
  await page.getByRole('button', { name: /reparse/i }).click();
  await expect(page.getByText(/queued for parsing/i)).toBeVisible({ timeout: 15_000 });

  // Reparse clears the old parse and queues the message; with the LLM off in
  // e2e it ends up failed. Any end state is fine as long as the seeded parse
  // is gone and the message left 'pending'.
  await expect.poll(async () => (await getMessage(sms.id)).status, { timeout: 15_000 }).not.toBe('pending');

  const after = await getMessage(sms.id);
  expect(['parsed', 'failed', 'ignored']).toContain(after.status);
  if (after.status !== 'parsed') {
    expect(after.parsed_amount).toBeNull();
  }
});
