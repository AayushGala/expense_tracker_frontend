/**
 * Direct REST calls for test setup/teardown.
 *
 * Logging in via the UI is reserved for auth.setup.js (which exercises the
 * login form itself). Other tests use these helpers to skip the UI and
 * manipulate state quickly — much faster than driving the browser.
 *
 * Run the backend with go/scripts/e2e.sh: a disposable database, seeded.
 */
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';

const API_BASE = process.env.E2E_API_BASE || 'http://localhost:8010';
const PASSWORD = process.env.E2E_PASSWORD || 'e2e_password_123';
// The e2e server's database (go/scripts/e2e.sh prints it), for what no API
// offers: faking an LLM parse and clearing messages.
const DB_PATH = process.env.E2E_DB
  || resolve(import.meta.dirname, '../../../expense_tracker_v2/go/data/e2e/tracker.db');

let cachedToken = null;

export async function getToken() {
  if (cachedToken) return cachedToken;
  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: PASSWORD }),
  });
  if (!res.ok) throw new Error(`login failed: ${res.status} ${await res.text()}`);
  const data = await res.json();
  cachedToken = data.token;
  return cachedToken;
}

async function apiFetch(path, init = {}) {
  const token = await getToken();
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    ...(init.headers ?? {}),
  };
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!res.ok && res.status !== 400 && res.status !== 404) {
    throw new Error(`${init.method ?? 'GET'} ${path} → ${res.status} ${await res.text()}`);
  }
  return res;
}

async function getJSON(path) {
  const res = await apiFetch(path);
  return res.json();
}

function withDB(fn) {
  const db = new DatabaseSync(DB_PATH);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    return fn(db);
  } finally {
    db.close();
  }
}

/**
 * Wipe per-test state. SAFE to call only against the disposable e2e
 * database. Categories and accounts are left alone — those are seeded once
 * and shared across all tests.
 *
 * Order matters: refunds (income with a source transaction) before the
 * expenses they point at, which cannot be deleted while refunds exist.
 */
export async function resetState() {
  // Reopen any book-closes first: closed periods make transactions
  // read-only, which would silently block the deletes below.
  let closes = await getJSON('/api/book-closes');
  while (closes.length) {
    // Only the most recent close can be reopened; peel newest-first.
    await apiFetch(`/api/book-closes/${closes[0].id}`, { method: 'DELETE' });
    closes = await getJSON('/api/book-closes');
  }

  const txns = await listTransactions();
  const refunds = txns.filter((t) => t.source_transaction_id);
  const rest = txns.filter((t) => !t.source_transaction_id);
  for (const t of [...refunds, ...rest]) {
    await apiFetch(`/api/transactions/${t.id}`, { method: 'DELETE' });
  }

  withDB((db) => db.exec('DELETE FROM messages; DELETE FROM budgets'));
}

// What the phone's SMS forwarder sends.
export async function postSMS({ sender, body, receivedAt, deviceIdentifier = 'phone1' }) {
  const res = await apiFetch('/api/sms/', {
    method: 'POST',
    body: JSON.stringify({
      sender,
      body,
      received_at: receivedAt,
      device_identifier: deviceIdentifier,
    }),
  });
  return res.json();
}

/**
 * Make a message look parsed, as the LLM would leave it. Takes the API's
 * field names: status, parsed_type, parsed_direction, parsed_amount (rupees),
 * parsed_date, parsed_account_id, parsed_to_account_id, parsed_category_id,
 * parse_confidence, parse_note, source, owner, order_state, parsed_raw.
 */
export async function fakeParse(id, fields) {
  const columns = {
    status: 'status',
    parsed_type: 'parsed_type',
    parsed_direction: 'parsed_direction',
    parsed_amount: 'parsed_amount_paise',
    parsed_date: 'parsed_date',
    parsed_account_id: 'parsed_account_id',
    parsed_to_account_id: 'parsed_to_account_id',
    parsed_category_id: 'parsed_category_id',
    parse_confidence: 'parse_confidence',
    parse_note: 'parse_note',
    // An app's order mail: source 'email', the owner, the state, and the
    // model's answer as JSON (merchant and platform are read from it).
    source: 'source',
    owner: 'owner',
    order_state: 'order_state',
    parsed_raw: 'parsed_raw',
  };
  const sets = [];
  const values = [];
  for (const [key, value] of Object.entries(fields)) {
    if (!(key in columns)) throw new Error(`fakeParse: unknown field ${key}`);
    sets.push(`${columns[key]} = ?`);
    values.push(key === 'parsed_amount' && value != null ? Math.round(Number(value) * 100) : value ?? null);
  }
  withDB((db) => db.prepare(`UPDATE messages SET ${sets.join(', ')} WHERE id = ?`).run(...values, id));
  return getJSON(`/api/messages/${id}`);
}

export async function getMessage(id) {
  return getJSON(`/api/messages/${id}`);
}

export async function getAccounts() {
  return (await getJSON('/api/bootstrap')).accounts;
}

// type: asset, liability or receivable.
export async function createAccount({ name, type, owner = '' }) {
  const { account_types: types } = await getJSON('/api/bootstrap');
  const res = await apiFetch('/api/accounts', {
    method: 'POST',
    body: JSON.stringify({ name, owner, type_id: types.find((t) => t.name === type).id }),
  });
  return res.json();
}

// owners: names, comma-separated; '' for a household without any.
export async function setOwners(owners) {
  await apiFetch('/api/settings/owners', { method: 'PUT', body: JSON.stringify({ value: owners }) });
}

// limit: rupees; period: month or year; fromMonth: YYYY-MM, this month if left out.
export async function saveBudget(categoryId, { limit, period = 'month', fromMonth }) {
  const res = await apiFetch(`/api/budgets/${categoryId}`, {
    method: 'PUT',
    body: JSON.stringify({ limit: String(limit), period, ...(fromMonth ? { from_month: fromMonth } : {}) }),
  });
  return res.json();
}

export async function getBudgets(month = '') {
  return (await getJSON(`/api/budgets?month=${month}`)).budgets;
}

export async function deleteAccount(id) {
  await apiFetch(`/api/accounts/${id}`, { method: 'DELETE' });
}

export async function getCategories() {
  return (await getJSON('/api/bootstrap')).categories;
}

export async function deleteAllBackups() {
  // No DELETE endpoint for backups; tests must tolerate pre-existing rows.
  return getJSON('/api/backups');
}

// The local date, as the app and the backend count days; the UTC date is still
// yesterday until 05:30 in India.
const todayISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

export async function createExpense({
  amount, notes, accountId, categoryId, date = todayISO(), beneficiary = '',
}) {
  const res = await apiFetch('/api/transactions', {
    method: 'POST',
    body: JSON.stringify({
      type: 'expense', date, amount, beneficiary,
      from_account_id: accountId, category_id: categoryId, notes,
    }),
  });
  return res.json();
}

// shares: [{ person_name, amount }]
export async function createSplitExpense({
  totalAmount, myShare, accountId, categoryId, receivableAccountId,
  shares, date = todayISO(), notes = '',
}) {
  const res = await apiFetch('/api/transactions', {
    method: 'POST',
    body: JSON.stringify({
      type: 'split_expense', date,
      total_amount: totalAmount, my_share: myShare,
      from_account_id: accountId, category_id: categoryId,
      receivable_account_id: receivableAccountId,
      shares, notes,
    }),
  });
  return res.json();
}

export async function createRefund({ sourceId, amount, toAccountId, categoryId, date = todayISO(), notes = '' }) {
  const res = await apiFetch('/api/transactions', {
    method: 'POST',
    body: JSON.stringify({
      type: 'income', date, amount,
      to_account_id: toAccountId, category_id: categoryId,
      source_transaction_id: sourceId, notes,
    }),
  });
  return res.json();
}

export async function getTransaction(id) {
  return getJSON(`/api/transactions/${id}`);
}

export async function getSharesForTransaction(transactionId) {
  const txn = await getTransaction(transactionId);
  return txn.shares ?? [];
}

export async function listTransactions() {
  return (await getJSON('/api/transactions?page_size=200')).results;
}
