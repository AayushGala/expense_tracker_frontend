const BASE_URL = '';

function getToken() {
  return localStorage.getItem('authToken');
}

function setToken(token) {
  localStorage.setItem('authToken', token);
}

function clearToken() {
  localStorage.removeItem('authToken');
}

function authHeaders() {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// An API failure. `fields` maps request fields to what is wrong with them
// (e.g. {"shares[0].amount": "must be more than zero"}); `status` is the HTTP
// status (409 means the change conflicts with other data).
export class ApiError extends Error {
  constructor(message, status, fields = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fields = fields;
  }
}

function handleUnauthorized(path) {
  // A wrong password is a 401 too: the login form shows it.
  if (path === '/api/auth/login') return;
  clearToken();
  window.location.href = '/login';
  throw new Error('Unauthorized');
}

async function request(method, path, body) {
  const headers = { ...authHeaders() };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401) handleUnauthorized(path);
  if (res.status === 204) return null;

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(errorMessage(data) || `Request failed (${res.status})`, res.status, data.fields ?? {});
  }

  return res.json();
}

// Every API error is {"error": "...", "fields": {...}}. `error` is already a
// readable sentence (it summarises the field errors), so show it as is.
function errorMessage(data) {
  if (!data || typeof data !== 'object') return null;
  return typeof data.error === 'string' ? data.error : null;
}

// Like request() but returns the raw response body as a Blob (for CSV export).
async function requestBlob(path) {
  const res = await fetch(`${BASE_URL}${path}`, { headers: authHeaders() });
  if (res.status === 401) handleUnauthorized(path);
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.blob();
}

// Build a query string from a params object or URLSearchParams.
function qs(params) {
  if (!params) return '';
  const s = params instanceof URLSearchParams
    ? params.toString()
    : new URLSearchParams(params).toString();
  return s ? `?${s}` : '';
}

// The API sends money as exact decimal strings ("1849.50"). Report figures
// only feed charts and labels, which need plain numbers, so the report calls
// convert these fields; everything that does arithmetic (balances, ledgers,
// transactions) keeps the strings and goes through utils/money D().
const REPORT_MONEY_FIELDS = new Set([
  // summary
  'total_inflow', 'total_outflow', 'net', 'spent_self', 'spent_others', 'people_owe_you', 'you_owe_people',
  'transfer_amount', 'investment_amount', 'bill_payment_amount', 'reimbursement_amount', 'payout_amount',
  'split_others_amount',
  // cashflow, trends, month review, category insights
  'income', 'expenses', 'investments', 'saved', 'spent', 'invested', 'average', 'totals', 'change',
  'projected_spent', 'amount', 'total', 'average_per_transaction', 'monthly_average', 'this_month',
  // net worth history
  'assets', 'liabilities', 'receivables', 'net_worth',
]);

function toNumbers(value, key) {
  if (Array.isArray(value)) return value.map((v) => toNumbers(v, key));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toNumbers(v, k)]));
  }
  if (typeof value === 'string' && REPORT_MONEY_FIELDS.has(key) && value !== '') return Number(value);
  return value;
}

const report = (path) => (params) => request('GET', `${path}${qs(params)}`).then((d) => toNumbers(d));

const api = {
  // Auth: the household shares one password.
  async login(password) {
    const data = await request('POST', '/api/auth/login', { password });
    setToken(data.token);
    return data;
  },

  async logout() {
    try {
      await request('POST', '/api/auth/logout');
    } finally {
      clearToken();
    }
  },

  // Resolves while the saved token is still a live session.
  checkSession: () => request('GET', '/api/auth/session'),

  // Reference data: account types, accounts, categories, settings and how far
  // the books are closed.
  getBootstrapData: () => request('GET', '/api/bootstrap'),
  // Everything, for the JSON download.
  getExport: () => request('GET', '/api/export'),

  // Accounts (reference data arrives via bootstrap; only mutations here)
  createAccount: (data) => request('POST', '/api/accounts', data),
  updateAccount: (id, data) => request('PATCH', `/api/accounts/${id}`, data),
  deleteAccount: (id) => request('DELETE', `/api/accounts/${id}`),

  // Categories
  createCategory: (data) => request('POST', '/api/categories', data),
  updateCategory: (id, data) => request('PATCH', `/api/categories/${id}`, data),
  deleteCategory: (id) => request('DELETE', `/api/categories/${id}`),

  // Transactions
  getTransactions: (params) => request('GET', `/api/transactions${qs(params)}`),
  getTransaction: (id) => request('GET', `/api/transactions/${id}`),
  createTransaction: (data) => request('POST', '/api/transactions', data),
  updateTransaction: (id, data) => request('PUT', `/api/transactions/${id}`, data),
  deleteTransaction: (id) => request('DELETE', `/api/transactions/${id}`),
  // The orders a person may give to a transaction: free ones, and those of
  // other transactions (`linked_to`).
  getOrdersFor: (id) => request('GET', `/api/transactions/${id}/orders`),
  // How many grams of gold a payment into the gold account bought; '' for none.
  setGoldGrams: (id, grams) => request('PUT', `/api/transactions/${id}/gold_grams`, { gold_grams: grams }),
  getTransactionTags: () => request('GET', '/api/transactions/tags'),
  getTransactionPlatforms: () => request('GET', '/api/transactions/platforms'),
  getTransactionSummary: report('/api/transactions/summary'),

  // Aggregates / reports (all accept the transaction list's filter params).
  getCashflow: report('/api/transactions/cashflow'),
  getGroupTrends: report('/api/transactions/group_trends'),
  getNetWorthHistory: report('/api/accounts/net_worth_history'),
  getMonthReview: report('/api/transactions/month_review'),
  getCategoryInsights: report('/api/transactions/category_insights'),
  getBeneficiaries: () => request('GET', '/api/transactions/beneficiaries'),
  getPeople: () => request('GET', '/api/transactions/people'),
  getTagCounts: () => request('GET', '/api/transactions/tag_counts'),
  getTransactionsCSV: (params) => requestBlob(`/api/transactions/export${qs(params)}`),

  // Budgets: a limit per expense category, by the category's id. A change
  // holds from `from_month` on (this month unless given); earlier months keep
  // theirs. Amounts stay decimal strings: go through utils/budgets.
  getBudgets: (month) => request('GET', `/api/budgets${qs({ month })}`),
  getBudgetSuggestions: () => request('GET', '/api/budgets/suggestions'),
  saveBudget: (categoryId, data) => request('PUT', `/api/budgets/${categoryId}`, data),
  deleteBudget: (categoryId) => request('DELETE', `/api/budgets/${categoryId}`),

  // Investments: what everyone holds and what it is worth. Amounts stay
  // decimal strings: go through utils/investments.
  getHoldings: () => request('GET', '/api/investments/holdings'),
  // What is no longer held, and what it brought.
  getSoldHoldings: () => request('GET', '/api/investments/sold'),
  // Every purchase and sale of one security, everyone's, newest first; in pages.
  getSecurityTrades: (isin, page = 1) =>
    request('GET', `/api/investments/trades${qs({ security: isin, page, page_size: 200 })}`),
  getValuations: () => request('GET', '/api/investments/valuations'),
  // What it is all made of, looking inside the funds; `top` is how many
  // companies and sectors are listed.
  getAllocation: (top) => request('GET', `/api/investments/allocation${qs({ top })}`),
  // Asks now what each fund holds; takes about two seconds for each.
  refreshAllocation: () => request('POST', '/api/investments/allocation/refresh'),
  getInvestmentChecks: () => request('GET', '/api/investments/checks'),
  // Asks the price sources now; takes about a second for each stock.
  refreshPrices: () => request('POST', '/api/investments/prices/refresh'),
  // changes: { yahoo_symbol }, { nse_symbol } (bonds), { no_price_expected },
  // { advisorkhoj_name } (funds) and/or { composition: { large: '60', ... } }
  updateSecurity: (isin, changes) =>
    request('PUT', `/api/investments/securities/${encodeURIComponent(isin)}`, changes),

  // Physical gold, which the household owns together. A purchase follows its
  // payment (`transaction_id`), or is entered by hand: { date, grams, amount },
  // which can only be taken back. `without_grams` has the payments that do not
  // say what they bought.
  getGoldPurchases: () => request('GET', '/api/investments/gold/purchases'),
  addGoldPurchase: (purchase) => request('POST', '/api/investments/gold/purchases', purchase),
  deleteGoldPurchase: (id) => request('DELETE', `/api/investments/gold/purchases/${id}`),

  // Account aggregates.
  getAccountBalances: () => request('GET', '/api/accounts/balances'),
  getAccountLedger: (id) => request('GET', `/api/accounts/${id}/ledger`),

  // People: every movement of what people owe us, oldest first.
  getReceivables: () => request('GET', '/api/receivables'),
  // Settle part or all of what one person owes: mode is money | paid_for_me |
  // money_out | paid_for_them | write_off.
  settleReceivables: (data) => request('POST', '/api/receivables/settle', data),

  // Account Types
  createAccountType: (data) => request('POST', '/api/account-types', data),
  updateAccountType: (id, data) => request('PATCH', `/api/account-types/${id}`, data),
  deleteAccountType: (id) => request('DELETE', `/api/account-types/${id}`),

  // Account Sub-Types
  createAccountSubType: (data) => request('POST', '/api/account-sub-types', data),
  updateAccountSubType: (id, data) => request('PATCH', `/api/account-sub-types/${id}`, data),
  deleteAccountSubType: (id) => request('DELETE', `/api/account-sub-types/${id}`),

  // Settings (read via bootstrap; write-only here)
  updateSetting: (key, value) => request('PUT', `/api/settings/${key}`, { value }),

  // Backups
  listBackups: () => request('GET', '/api/backups'),
  createBackup: () => request('POST', '/api/backups'),

  // Health of the unattended jobs (email reading, backup) and message counts;
  // `problems` lists ready-to-print sentences, empty when all is well.
  getStatus: () => request('GET', '/api/status'),

  // Book closes
  getBookCloses: () => request('GET', '/api/book-closes'),
  createBookClose: (data) => request('POST', '/api/book-closes', data),
  reopenBookClose: (id) => request('DELETE', `/api/book-closes/${id}`),

  // Messages: bank and wallet notifications from SMS and email.
  getMessages: (params) => request('GET', `/api/messages${qs(params)}`),
  getMessageOwners: () => request('GET', '/api/messages/owners'),
  getMessage: (id) => request('GET', `/api/messages/${id}`),
  confirmMessage: (id, body) => request('POST', `/api/messages/${id}/confirm`, body),
  linkMessage: (id, transactionId) =>
    request('POST', `/api/messages/${id}/link`, { transaction_id: transactionId }),
  // An order: join it with a payment ({ transaction_id } or { message_id };
  // `move: true` beside a transaction takes it from the one that has it), undo
  // that, or say that it belongs to none of a list of payments.
  joinOrder: (id, body) => request('POST', `/api/messages/${id}/link`, body),
  unlinkOrder: (id) => request('POST', `/api/messages/${id}/unlink`),
  refusePayments: (id, payments) => request('POST', `/api/messages/${id}/separate`, payments),
  reparseMessage: (id) => request('POST', `/api/messages/${id}/reparse`),
  ignoreMessage: (id) => request('POST', `/api/messages/${id}/ignore`),
  // sinceDays: number of days back to include (1 = today), or 'all'/undefined
  // to parse every pending message regardless of age.
  parsePendingMessages: (sinceDays) => request(
    'POST', '/api/messages/parse-pending',
    sinceDays && sinceDays !== 'all' ? { since_days: Number(sinceDays) } : {},
  ),

  // Token helpers (setToken stays internal to login)
  getToken,
  clearToken,
};

export default api;
