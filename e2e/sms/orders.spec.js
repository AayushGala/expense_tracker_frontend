import { test, expect } from '@playwright/test';
import {
  resetState, postSMS, fakeParse, getMessage, getTransaction, getCategories,
  createExpense, createAccount, deleteAccount, listTransactions,
} from '../helpers/api.js';
import { pickFromDropdown } from '../helpers/ui.js';

// Orders of apps and the payments they belong to. The server matches them by
// itself after every change, by owner, amount and day, so the seeds set
// amounts that lead to the state each test is about.

const day = (daysAgo = 0) => {
  const d = new Date(Date.now() - daysAgo * 86_400_000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

let asha, ravi, ordering, groceries;

// An app's order mail, as the e-mail model leaves it.
async function seedOrder({ name, amount, category = ordering, owner = 'Asha', daysAgo = 0 }) {
  const { id } = await postSMS({
    sender: `noreply@${name.toLowerCase()}.in`,
    body: `Your ${name} order\n2 x Paneer Tikka\nGrand total ₹${amount}`,
    receivedAt: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
  });
  return fakeParse(id, {
    source: 'email', owner, status: 'held', order_state: 'waiting',
    parsed_type: 'expense', parsed_direction: 'debit', parsed_amount: amount, parsed_date: day(daysAgo),
    parsed_category_id: category.id, parse_confidence: 'high',
    parsed_raw: JSON.stringify({ order: true, merchant: name, platform: name }),
  });
}

async function seedPaymentInReview({ merchant, amount, account }) {
  const { id } = await postSMS({
    sender: 'alerts@hsbc.co.in', body: `INR ${amount} spent on your card at ${merchant}`, receivedAt: new Date().toISOString(),
  });
  return fakeParse(id, {
    source: 'email', owner: account.owner, status: 'parsed',
    parsed_type: 'expense', parsed_direction: 'debit', parsed_amount: amount, parsed_date: day(),
    parsed_account_id: account.id, parse_confidence: 'low', parse_note: 'Check: no category',
    parsed_raw: JSON.stringify({ merchant, platform: '' }),
  });
}

const pay = (amount, account, { daysAgo = 0, notes = '', category = groceries } = {}) => createExpense({
  amount, notes, accountId: account.id, categoryId: category.id, date: day(daysAgo), beneficiary: 'self',
});

test.beforeAll(async () => {
  asha = await createAccount({ name: 'HSBC Card', type: 'liability', owner: 'Asha' });
  ravi = await createAccount({ name: 'Axis Card', type: 'liability', owner: 'Ravi' });
  const categories = await getCategories();
  ordering = categories.find((c) => c.name === 'Ordering In');
  groceries = categories.find((c) => c.name === 'Groceries');
});

test.beforeEach(resetState);

test.afterAll(async () => {
  await resetState();
  await deleteAccount(asha.id);
  await deleteAccount(ravi.id);
});

test('orders have a tab of their own and never the payment form', async ({ page }) => {
  await seedOrder({ name: 'Swiggy', amount: '631.00' });
  await seedPaymentInReview({ merchant: 'Croma', amount: '4990.00', account: asha });

  await page.goto('/sms/review?since=all');
  await expect(page.getByRole('tab', { name: 'Payments (1)' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'Confirm transaction' })).toBeVisible();

  await page.getByRole('tab', { name: 'Orders (1)' }).click();
  await expect(page.getByText('Waiting for its payment')).toBeVisible();
  await expect(page.getByText('No payment yet')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirm transaction' })).toHaveCount(0);
});

test('a suggested payment is accepted, and the join undone', async ({ page }) => {
  const txn = await pay('629.00', asha, { notes: 'Dinner' });
  const order = await seedOrder({ name: 'Swiggy', amount: '631.00' });
  await pay('10.00', ravi); // makes the server match again
  expect((await getMessage(order.id)).order_state).toBe('probable');

  // Only an order waits, so the page opens with the orders.
  await page.goto('/sms/review');
  await expect(page.getByRole('heading', { name: 'Same payment?' })).toBeVisible();
  await expect(page.getByText('₹2.00 apart')).toBeVisible();
  await expect(page.getByText('Asha’s HSBC Card')).toBeVisible();
  await page.getByRole('button', { name: 'Same payment' }).click();
  await expect(page.getByText('Every order has its payment.')).toBeVisible();
  expect((await getTransaction(txn.id)).order.message.id).toBe(order.id);

  await page.getByRole('button', { name: 'All (incl. confirmed)' }).click();
  await expect(page.getByRole('heading', { name: 'Added to a payment' })).toBeVisible();
  await page.getByRole('button', { name: 'Not this payment' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByRole('heading', { name: 'No payment found' })).toBeVisible();
  expect((await getTransaction(txn.id)).order).toBeNull();
});

test('a refused order is added as a payment of its own', async ({ page }) => {
  await pay('629.00', asha);
  await seedOrder({ name: 'Instamart', amount: '631.00', category: groceries });
  await pay('10.00', ravi);

  await page.goto('/sms/review?tab=orders');
  await page.getByRole('button', { name: 'Different' }).click();
  await expect(page.getByRole('heading', { name: 'No payment found' })).toBeVisible();
  await page.getByRole('button', { name: 'Add as a payment' }).click();
  const dialog = page.getByRole('dialog');
  await pickFromDropdown(page, dialog.getByRole('button', { name: 'Select account' }), /HSBC Card/);
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Every order has its payment.')).toBeVisible();

  const booked = (await listTransactions()).find((t) => t.amount === '631.00');
  expect(booked).toMatchObject({ description: 'Instamart', category_name: 'Groceries', owner: 'Asha', has_order: true });
});

test('an order beside a payment in review can be taken away', async ({ page }) => {
  const order = await seedOrder({ name: 'Uber', amount: '284.00' });
  const payment = await seedPaymentInReview({ merchant: 'UBER INDIA', amount: '284.00', account: asha });
  await pay('10.00', ravi);
  expect((await getMessage(payment.id)).order_message_id).toBe(order.id);

  await page.goto('/sms/review');
  const section = page.getByRole('region', { name: 'Order' });
  await expect(section.getByText('Uber', { exact: true })).toBeVisible();
  await section.getByRole('button', { name: 'Not this order' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(section).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Orders (1)' })).toBeVisible();
});

test('an order is moved from another payment, and the list says who has it', async ({ page }) => {
  const other = await pay('431.00', ravi, { daysAgo: 3 });
  await seedOrder({ name: 'Swiggy', amount: '431.00', owner: 'Ravi', daysAgo: 3 });
  await seedOrder({ name: 'Instamart', amount: '95.00', category: groceries });
  const mine = await pay('429.00', asha);
  expect((await getTransaction(other.id)).order.message.merchant).toBe('Swiggy');

  await page.goto('/transactions?dateFrom=&dateTo=');
  // Named after its order, with the quiet mark.
  const row = page.getByRole('row').filter({ hasText: 'Swiggy' });
  await expect(row.getByRole('img', { name: 'With its order' })).toBeVisible();

  await page.getByRole('row').filter({ hasText: '429.00' }).click();
  await page.getByRole('button', { name: 'Add an order' }).click();
  const picker = page.getByRole('dialog').last();
  await expect(picker.getByRole('heading', { name: 'Not added to a payment' })).toBeVisible();
  await expect(picker.getByRole('heading', { name: 'Added to another payment' })).toBeVisible();
  await expect(picker.getByText('₹2.00 apart · 3 days')).toBeVisible();
  await expect(picker.getByText(/Added to the payment of ₹431\.00 · .* · Ravi’s Axis Card/)).toBeVisible();
  await picker.getByRole('button', { name: /Swiggy/ }).click();
  await expect(page.getByRole('heading', { name: 'Move this order?' })).toBeVisible();
  await page.getByRole('button', { name: 'Move', exact: true }).click();

  await expect(page.getByText(/It was moved from the payment of ₹431\.00/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Change order' })).toBeVisible();
  expect((await getTransaction(other.id)).order).toBeNull();
  expect((await getTransaction(mine.id)).order.message.merchant).toBe('Swiggy');
});

test('the edit form keeps what the order gave', async ({ page }) => {
  const txn = await pay('700.00', asha);
  await seedOrder({ name: 'Swiggy', amount: '695.00' });

  await page.goto(`/transactions/${txn.id}/edit`);
  await page.getByRole('button', { name: 'Add an order' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Swiggy/ }).click();
  await expect(page.getByText('Order added to the payment.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Not this order' })).toBeVisible();
  await page.getByRole('button', { name: /save|update/i }).first().click();
  await expect(page.getByText('Transaction updated')).toBeVisible();
  expect(await getTransaction(txn.id)).toMatchObject({ platform: 'Swiggy', description: 'Swiggy', category_name: 'Groceries' });
});

test('the messages list says how an order stands and shows orders only', async ({ page }) => {
  await pay('431.00', asha);
  await seedOrder({ name: 'Swiggy', amount: '431.00' });
  await seedOrder({ name: 'Uber', amount: '212.00' });
  await seedPaymentInReview({ merchant: 'Croma', amount: '4990.00', account: asha });
  await pay('10.00', ravi);

  await page.goto('/sms');
  const table = page.getByRole('table');
  await expect(table.getByText('Added to a payment')).toBeVisible();
  await expect(table.getByText('Waiting for its payment')).toBeVisible();
  await expect(table.getByText(/Croma/)).toBeVisible();

  await pickFromDropdown(page, page.getByRole('button', { name: 'Payments and orders' }), 'Orders only');
  await expect(table.getByText(/Croma/)).toHaveCount(0);
  await expect(table.getByText('Added to a payment')).toBeVisible();

  // An order opens as an order, without the confirm form.
  await table.getByText('Waiting for its payment').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Pick the payment' })).toBeVisible();
  await expect(dialog.getByText('Confirm as transaction')).toHaveCount(0);
});
