import { test, expect } from '@playwright/test';
import { resetState, postSMS, fakeParse } from '../helpers/api.js';
import { pickFromDropdown } from '../helpers/ui.js';

test.beforeEach(resetState);
test.afterAll(resetState);

async function seedMail(body, { minutesAgo = 0, owner = 'Asha', status = 'parsed' } = {}) {
  const { id } = await postSMS({
    sender: 'alerts@hsbc.co.in', body, receivedAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
  });
  return fakeParse(id, { source: 'email', owner, status, parsed_amount: '120.00' });
}

test('the list loads more until every mail is there', async ({ page }) => {
  for (let i = 1; i <= 53; i += 1) await seedMail(`Mail number ${i} of the month`, { minutesAgo: i });

  await page.goto('/sms');
  await expect(page.getByRole('link', { name: 'Mails' })).toBeVisible();
  const table = page.getByRole('table');
  await expect(page.getByText('Showing 50 of 53')).toBeVisible();
  await expect(table.getByText('Mail number 53 of the month')).toHaveCount(0);

  await page.getByRole('button', { name: 'Load more' }).click();
  await expect(table.getByText('Mail number 53 of the month')).toBeVisible();
  await expect(page.getByText('All 53 shown')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0);
});

test('it opens with the mails, and the source and status filters narrow it', async ({ page }) => {
  await seedMail('Rs 120 spent at Croma');
  await seedMail('Your statement is ready', { status: 'failed', owner: 'Ravi' });
  await postSMS({ sender: 'AD-HDFCBK', body: 'Rs 500 debited by SMS', receivedAt: new Date().toISOString() });

  await page.goto('/sms');
  const table = page.getByRole('table');
  await expect(table.getByText('Rs 120 spent at Croma')).toBeVisible();
  await expect(table.getByText('In Review')).toBeVisible();
  await expect(table.getByText('Rs 500 debited by SMS')).toHaveCount(0);

  await pickFromDropdown(page, page.getByRole('main').getByRole('button', { name: 'Mails', exact: true }), 'Mails and SMS');
  await expect(table.getByText('Rs 500 debited by SMS')).toBeVisible();
  await expect(page.getByText('All 3 shown')).toBeVisible();

  await pickFromDropdown(page, page.getByRole('button', { name: 'Mails and SMS' }), /^SMS$/);
  await expect(table.getByText('Rs 120 spent at Croma')).toHaveCount(0);
  await expect(table.getByText('Rs 500 debited by SMS')).toBeVisible();

  await page.goto('/sms?statuses=failed');
  await expect(table.getByText('Your statement is ready')).toBeVisible();
  await expect(table.getByText('Rs 120 spent at Croma')).toHaveCount(0);
});
