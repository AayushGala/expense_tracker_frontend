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
import { dayInIndia, inIndia, isoDay } from '../../src/utils/today.js';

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

/** Takes away all investments; resetState leaves them alone. */
export function clearInvestments() {
  withDB((db) => db.exec(`
    DELETE FROM invest_mails; DELETE FROM invest_prices; DELETE FROM invest_events; DELETE FROM invest_us_trades;
    DELETE FROM invest_history; DELETE FROM invest_trade_rates;
    DELETE FROM invest_statements; DELETE FROM invest_quotes; DELETE FROM invest_rates; DELETE FROM invest_valuations;
    DELETE FROM invest_compositions; DELETE FROM invest_fund_holdings; DELETE FROM invest_fund_sectors; DELETE FROM invest_caps;
    DELETE FROM invest_securities;
    DELETE FROM settings WHERE key IN ('prices_last_run', 'prices_last_refresh', 'invest_caps')`));
}

const BUCKETS = ['large', 'mid', 'small', 'international', 'debt', 'cash', 'gold', 'silver', 'other'];

// The server keeps one demat account for each owner.
const accountOf = (owner) => (owner === 'Ravi' ? '00000043' : '00000042');

const scaled = (value, places) => Math.round(Number(value) * 10 ** places);

/**
 * Investments as the mails and the price sources would leave them: no API
 * takes them in. The server works out units, cost and value from these rows.
 *
 * securities: [{ key, name, symbol, currency, yahoo, nse, amfi, quotes: { day: price }, contents, compositionError }];
 *   amfi is what the file of all funds says: 'fund', 'etf', 'absent', or '' while it was not read
 *   contents is what Advisorkhoj says of a fund, in percent: { date, mix: { large, ... }, holdings: [[isin, name, percent]],
 *   sectors: { name: percent } }, the mix adding up to 100; compositionError why it says nothing
 *   GOLD-24K is physical gold; its purchases go through the API (addGold)
 * sizes: { date, companies: { isin: [name, 'large' | 'mid' | 'small'] } }, AMFI's list
 * statements: [{ owner, date, opening, rows: { key: units }, differences: { key: [tracker, statement] } }];
 *   the rows of the opening one are what the owner starts with
 * history: [{ owner, type, key, date, units, price, to, toUnits, costPart, note }], oldest first: what was traded
 *   before the start point, counted instead of the rows of the opening statement; to, toUnits (convert, demerger)
 *   and costPart (demerger, 0 to 1) say what came of it
 * purchases:  [{ owner, key, date, units, amount }], amount null while it is not known
 * usTrades:   [{ owner, key, date, units, price, amount }], in dollars
 * rates: { day: rupees for a dollar }, tradeRates: the same for the days with US trades; valuations: [{ owner, date, value }]
 * mails: [{ owner, kind, sender, subject, text, state, reason, receivedAt }]
 * lastRefresh: { at, outcome, priced, failed: [{ security, symbol, source, error }] }
 */
export function seedInvestments({
  securities = [], statements = [], purchases = [], usTrades = [], rates = {}, tradeRates = {}, history = [], valuations = [], mails = [],
  lastRefresh = null, sizes = null,
}) {
  const now = new Date().toISOString();
  withDB((db) => {
    // A row's id is what the ones that point at it need.
    const insert = (table, row) => {
      const columns = Object.keys(row);
      return db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`)
        .run(...Object.values(row)).lastInsertRowid;
    };
    const addEvent = ({ owner, key, date, units, amount = null, source, amountSource }) => insert('invest_events', {
      owner, account: accountOf(owner), security: key, side: 'credit', units: scaled(units, 6), event_date: date,
      event_time: `${date}T10:00:00+05:30`, source, amount_paise: amount == null ? null : scaled(amount, 2),
      amount_source: amount == null ? '' : amountSource, created_at: now,
    });
    const addContents = (security, { date, mix, holdings = [], sectors = {} }) => {
      insert('invest_compositions', {
        security, source: 'advisorkhoj', scheme: 'Seeded', date, fetched_at: now,
        ...Object.fromEntries(BUCKETS.map((bucket) => [bucket, scaled(mix[bucket] ?? 0, 2)])),
      });
      holdings.forEach(([isin, name, percent], i) => insert('invest_fund_holdings', {
        security, line: i + 1, isin, name, percent: scaled(percent, 2), company: 1,
      }));
      for (const [name, percent] of Object.entries(sectors)) insert('invest_fund_sectors', { security, name, percent: scaled(percent, 2) });
    };
    for (const { key, name, symbol = '', currency = 'INR', yahoo = '', nse = '', amfi = '', quotes = {}, contents, compositionError = '' } of securities) {
      insert('invest_securities', { key, name, symbol, currency, yahoo, nse, amfi, composition_error: compositionError });
      if (contents) addContents(key, contents);
      for (const [date, price] of Object.entries(quotes)) {
        insert('invest_quotes', { security: key, date, price: scaled(price, 4), source: key === 'GOLD-24K' ? 'ibja' : nse ? 'nse' : yahoo ? 'yahoo' : 'amfi' });
      }
    }
    for (const { owner, date, opening = false, rows = {}, differences = {} } of statements) {
      const id = insert('invest_statements', { owner, account: accountOf(owner), date, opening: opening ? 1 : 0, created_at: now });
      if (opening) {
        for (const [key, units] of Object.entries(rows)) addEvent({ owner, key, date, units, source: 'opening' });
      }
      for (const [key, [tracker, statement]] of Object.entries(differences)) {
        insert('invest_differences', {
          statement_id: id, security: key, tracker_units: scaled(tracker, 6), statement_units: scaled(statement, 6),
        });
      }
    }
    history.forEach(({ owner, type, key, date, units, price, to, toUnits, costPart, note = '' }, i) => {
      const isTrade = type === 'buy' || type === 'sell';
      insert('invest_history', {
        owner, source: isTrade ? 'tradebook' : 'adjustment', kind: type, security: key, date,
        units: units == null ? null : scaled(units, 6), price: isTrade ? scaled(price, 4) : null,
        amount_paise: isTrade ? scaled(units * price, 2) : null, to_security: to ?? null,
        to_units: toUnits == null ? null : scaled(toUnits, 6), cost_ppm: costPart == null ? null : scaled(costPart, 6),
        exchange: isTrade ? 'NSE' : '', trade_id: isTrade ? String(i + 1) : '', note, created_at: now,
      });
    });
    for (const p of purchases) addEvent({ ...p, source: 'cdsl', amountSource: p.key.startsWith('INF') ? 'coin' : 'contract_note' });
    usTrades.forEach(({ owner, key, date, units, price, amount }, i) => insert('invest_us_trades', {
      owner, trade_date: date, line: i + 1, security: key, side: 'credit', settles: date, units: scaled(units, 6),
      price: scaled(price, 4), amount_cents: scaled(amount, 2), charges_cents: 0, created_at: now,
    }));
    for (const [date, rate] of Object.entries(rates)) insert('invest_rates', { date, usd_inr: scaled(rate, 4) });
    for (const [date, rate] of Object.entries(tradeRates)) insert('invest_trade_rates', { date, usd_inr: scaled(rate, 4) });
    for (const { owner, date, value } of valuations) {
      insert('invest_valuations', { owner, date, value_paise: scaled(value, 2), cost_paise: 0, gain_paise: 0, unpriced: 0 });
    }
    if (sizes) {
      insert('settings', { key: 'invest_caps', value: JSON.stringify({ date: sizes.date, fetched_at: now }) });
      for (const [isin, [name, size]] of Object.entries(sizes.companies)) insert('invest_caps', { isin, name, size });
    }
    if (lastRefresh) insert('settings', { key: 'prices_last_refresh', value: JSON.stringify(lastRefresh) });
    for (const { owner, kind, sender = 'mails@broker.example', subject, text = '', state, reason = '', receivedAt } of mails) {
      const id = insert('messages', {
        source: 'email', owner, sender, body: `${subject}\n\n${text}`, received_at: receivedAt,
        status: 'ignored', parse_note: 'Not a transaction: investment mail', created_at: now,
      });
      insert('invest_mails', { message_id: id, kind, state, reason });
    }
  });
}

export async function addGold({ date, grams, amount }) {
  const res = await apiFetch('/api/investments/gold/purchases', { method: 'POST', body: JSON.stringify({ date, grams, amount }) });
  return res.json();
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
export async function createAccount({ name, type, owner = '', isValued = false }) {
  const { account_types: types } = await getJSON('/api/bootstrap');
  const res = await apiFetch('/api/accounts', {
    method: 'POST',
    body: JSON.stringify({
      name, owner, type_id: types.find((t) => t.name === type).id, ...(isValued && { valued_by_investments: true }),
    }),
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

// The date in India, as the app and the backend count days, in whatever zone the suite runs.
export const todayISO = (daysAgo = 0) => dayInIndia(Date.now() - daysAgo * 86_400_000);

// A day of this month in India, or of the one `monthsAgo`.
export const monthDayISO = (monthsAgo = 0, day = 1) => {
  const today = inIndia();
  return isoDay(new Date(today.getFullYear(), today.getMonth() - monthsAgo, day));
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

export async function createTransfer({ amount, fromAccountId, toAccountId, date = todayISO() }) {
  const res = await apiFetch('/api/transactions', {
    method: 'POST',
    body: JSON.stringify({ type: 'transfer', date, amount, from_account_id: fromAccountId, to_account_id: toAccountId }),
  });
  return res.json();
}

export async function createInvestment({ amount, fromAccountId, toAccountId, date = todayISO() }) {
  const res = await apiFetch('/api/transactions', {
    method: 'POST',
    body: JSON.stringify({ type: 'investment', date, amount, from_account_id: fromAccountId, to_account_id: toAccountId }),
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
