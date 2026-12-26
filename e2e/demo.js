/**
 * Fills the throw-away e2e tracker (never the real one: it wipes the
 * transactions first) with an invented household, to look at the pages by hand.
 *
 *   ../expense_tracker_v2/go/scripts/e2e.sh                    # tracker on :8010
 *   node e2e/demo.js                                           # or: --no-budgets
 *   VITE_API_PROXY=http://localhost:8010 npm run dev -- --port 5180
 *
 * Sign in on http://localhost:5180 with e2e_password_123. With --no-budgets the
 * Budgets page shows its suggestions. Start e2e.sh again before the test suite:
 * it expects the accounts and settings of a new tracker.
 */
import {
  resetState, getToken, getAccounts, getCategories, createAccount, createExpense, createSplitExpense,
  saveBudget, postSMS, fakeParse,
} from './helpers/api.js';

const API_BASE = process.env.E2E_API_BASE || 'http://localhost:8010';
const now = new Date();
const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

async function post(path, body, method = 'POST') {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${await getToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${await res.text()}`);
}

await resetState();
await post('/api/settings/owners', { value: 'Asha,Ravi' }, 'PUT');

const existing = await getAccounts();
const account = async (name, type, owner) => existing.find((a) => a.name === name) ?? createAccount({ name, type, owner });
const card = await account('HSBC Card', 'liability', 'Asha');
const bank = await account('Axis Savings', 'asset', 'Ravi');
await account('Asha’s dues', 'receivable', 'Asha');
const ravisDues = await account('Ravi’s dues', 'receivable', 'Ravi');
await account('Paytm Wallet', 'asset', 'Ravi'); // stays without entries

const categories = await getCategories();
const id = (name) => categories.find((c) => c.name === name && c.type === 'expense').id;

// [category, rupees, day of the month, account, for whom]
const EVERY_MONTH = [
  ['Rent', 32000, 1, bank], ['Utilities', 2150, 4, bank], ['Groceries', 3480, 3, card], ['Groceries', 2210, 9, card],
  ['Groceries', 1895.5, 14, card], ['Groceries', 1240, 19, card], ['Ordering In', 640, 2, card],
  ['Ordering In', 815, 8, card], ['Ordering In', 520, 13, bank], ['Ordering In', 990, 18, card],
  ['Dining Out', 2400, 6, card], ['Fuel', 2500, 5, bank], ['Cab / Ride', 340, 7, card], ['Cab / Ride', 285, 12, card],
  ['Subscriptions', 649, 10, card], ['Pharmacy', 780, 11, bank], ['Clothing', 1999, 15, card],
  ['Gifts', 1500, 9, card, 'family'],
];
const salary = categories.find((c) => c.name === 'Salary');
for (let back = 0; back <= 7; back += 1) {
  await post('/api/transactions', {
    type: 'income', date: iso(new Date(now.getFullYear(), now.getMonth() - back, 1)), amount: '95000',
    to_account_id: bank.id, category_id: salary.id, notes: 'Salary',
  });
  for (const [name, amount, day, paidFrom, beneficiary = 'self'] of EVERY_MONTH) {
    const date = new Date(now.getFullYear(), now.getMonth() - back, day);
    // Not the same every month.
    const varied = name === 'Rent' ? amount : Math.round(amount * (1 + ((back * 7 + day) % 5) / 20));
    if (date <= now) {
      await createExpense({ amount: varied, notes: '', accountId: paidFrom.id, categoryId: id(name), date: iso(date), beneficiary });
    }
  }
}
await createExpense({
  amount: 28500, notes: 'Health cover', accountId: bank.id, categoryId: id('Insurance'), beneficiary: 'self',
  date: iso(new Date(now.getFullYear(), now.getMonth() - 4, 20)),
});
await createSplitExpense({
  totalAmount: '3000', myShare: '1000', accountId: bank.id, categoryId: id('Movies'), receivableAccountId: ravisDues.id,
  shares: [{ person_name: 'Meera', amount: '2000' }], notes: 'Film night', date: iso(new Date(now.getFullYear(), now.getMonth(), 1)),
});

if (!process.argv.includes('--no-budgets')) {
  const from = iso(new Date(now.getFullYear(), now.getMonth() - 2, 1)).slice(0, 7);
  for (const [name, limit, period] of [
    ['Food & Drink', 16000], ['Groceries', 11000], ['Ordering In', 2500], ['Transport', 5000], ['Shopping', 4000],
    ['Insurance', 40000, 'year'],
  ]) await saveBudget(id(name), { limit, period, fromMonth: from });
}

const STATUSES = ['parsed', 'failed', 'ignored', 'parsed', 'pending'];
for (let i = 0; i < 70; i += 1) {
  const amount = 150 + i * 13;
  const { id: message } = await postSMS({
    sender: i % 2 ? 'alerts@axisbank.example' : 'alerts@hsbc.example',
    body: `Dear Customer, INR ${amount}.00 was spent at Shop ${i + 1} on your card.`,
    receivedAt: new Date(now.getTime() - i * 5 * 3_600_000).toISOString(),
  });
  await fakeParse(message, {
    source: 'email', owner: i % 2 ? 'Ravi' : 'Asha', status: STATUSES[i % 5], parsed_type: 'expense', parsed_direction: 'debit',
    parsed_amount: String(amount), parsed_date: iso(new Date(now.getTime() - i * 5 * 3_600_000)),
    parsed_account_id: (i % 2 ? bank : card).id, parse_note: i % 5 === 2 ? 'Not a transaction: an offer' : '',
  });
}
await postSMS({ sender: 'AD-HDFCBK', body: 'Rs 500 debited from XX1234', receivedAt: now.toISOString() });
console.log('Ready: sign in with e2e_password_123.');
