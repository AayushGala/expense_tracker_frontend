import { test, expect } from '@playwright/test';
import { resetState, postSMS, fakeParse } from '../helpers/api.js';

test.beforeEach(resetState);
test.afterAll(resetState);

test('the tracker status counts payments and orders apart', async ({ page }) => {
  const seed = async (fields) => {
    const { id } = await postSMS({ sender: 'noreply@swiggy.example', body: `Mail ${JSON.stringify(fields)}`, receivedAt: new Date().toISOString() });
    await fakeParse(id, { source: 'email', owner: 'Asha', parsed_amount: '431.00', ...fields });
  };
  await seed({ status: 'parsed' });
  await seed({ status: 'held', order_state: 'waiting' });
  await seed({ status: 'parsed', order_state: 'unpaid' });

  await page.goto('/settings');
  await page.getByRole('main').getByRole('button', { name: 'SMS', exact: true }).click();
  const row = (label) => page.getByText(label, { exact: true }).last().locator('..');
  await expect(row('Payments in review')).toHaveText('Payments in review1');
  await expect(row('Orders without a payment')).toContainText('2');
  await expect(row('Orders without a payment')).toContainText('1 waiting for the payment · 1 to review');
  await expect(row('Mail last read')).toContainText('Off');
});
