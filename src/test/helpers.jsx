import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DataProvider } from '../context/DataContext';

// ---------------------------------------------------------------------------
// Mock API data
// ---------------------------------------------------------------------------

export const MOCK_ACCOUNT_TYPES = [
  {
    id: 1,
    name: 'asset',
    label: 'Asset',
    sub_types: [
      { id: 1, name: 'bank', label: 'Bank Account', account_type_id: 1 },
      { id: 2, name: 'cash', label: 'Cash', account_type_id: 1 },
    ],
  },
  {
    id: 2,
    name: 'liability',
    label: 'Liability',
    sub_types: [
      { id: 3, name: 'credit_card', label: 'Credit Card', account_type_id: 2 },
    ],
  },
];

export const MOCK_ACCOUNTS = [
  {
    id: 1, name: 'HDFC Savings', type_id: 1, type: 'asset', type_label: 'Asset',
    sub_type_id: 1, sub_type: 'bank', sub_type_label: 'Bank Account', is_active: true, owner: '',
  },
  {
    id: 2, name: 'ICICI Credit', type_id: 2, type: 'liability', type_label: 'Liability',
    sub_type_id: 3, sub_type: 'credit_card', sub_type_label: 'Credit Card', is_active: true, owner: '',
  },
];

export const MOCK_CATEGORIES = [
  { id: 1, name: 'Food', type: 'expense', role: '', parent_id: null, parent_name: '' },
  { id: 2, name: 'Salary', type: 'income', role: '', parent_id: null, parent_name: '' },
];

// GET /api/bootstrap.
export const MOCK_BOOTSTRAP = {
  account_types: MOCK_ACCOUNT_TYPES,
  accounts: MOCK_ACCOUNTS,
  categories: MOCK_CATEGORIES,
  settings: {},
  closed_through: '',
};

// ---------------------------------------------------------------------------
// Create a mock api module
// ---------------------------------------------------------------------------

export function createMockApi(overrides = {}) {
  return {
    getBootstrapData: vi.fn().mockResolvedValue(MOCK_BOOTSTRAP),
    getReceivables: vi.fn().mockResolvedValue([]),
    getExport: vi.fn().mockResolvedValue({}),
    createAccountType: vi.fn().mockResolvedValue({ id: 99, name: 'test', label: 'Test', sub_types: [] }),
    updateAccountType: vi.fn().mockResolvedValue({}),
    deleteAccountType: vi.fn().mockResolvedValue(null),
    createAccountSubType: vi.fn().mockResolvedValue({ id: 99, name: 'test_sub', label: 'Test Sub', account_type_id: 1 }),
    updateAccountSubType: vi.fn().mockResolvedValue({}),
    deleteAccountSubType: vi.fn().mockResolvedValue(null),
    createAccount: vi.fn().mockResolvedValue({
      id: 99, name: 'New Account', type_id: 1, type: 'asset', sub_type_id: 1, sub_type: 'bank', is_active: true,
    }),
    updateAccount: vi.fn().mockImplementation((id, data) => Promise.resolve({ id, ...data })),
    deleteAccount: vi.fn().mockResolvedValue(null),
    createCategory: vi.fn().mockResolvedValue({ id: 99, name: 'New Cat', type: 'expense', role: '', parent_id: null }),
    updateCategory: vi.fn().mockImplementation((id, data) => Promise.resolve({ id, ...data })),
    deleteCategory: vi.fn().mockResolvedValue(null),
    getTransactions: vi.fn().mockResolvedValue({ count: 0, page: 1, pages: 0, results: [] }),
    getTransaction: vi.fn().mockResolvedValue({ id: 1, tags: [], entries: [], shares: [], refunds: [], source: null }),
    getTransactionSummary: vi.fn().mockResolvedValue({
      total_outflow: 0, total_inflow: 0, net: 0, count: 0,
      transfer_count: 0, transfer_amount: 0,
    }),
    getTransactionsCSV: vi.fn().mockResolvedValue(new Blob([''], { type: 'text/csv' })),
    getTransactionTags: vi.fn().mockResolvedValue([]),
    getTransactionPlatforms: vi.fn().mockResolvedValue([]),
    getTagCounts: vi.fn().mockResolvedValue([]),
    getBeneficiaries: vi.fn().mockResolvedValue([]),
    getCashflow: vi.fn().mockResolvedValue({ data: [] }),
    getGroupTrends: vi.fn().mockResolvedValue({ months: [], groups: [], total: null }),
    getNetWorthHistory: vi.fn().mockResolvedValue({ data: [] }),
    getBudgets: vi.fn().mockResolvedValue({ budgets: [], totals: {} }),
    getBudgetSuggestions: vi.fn().mockResolvedValue({ suggestions: [] }),
    saveBudget: vi.fn().mockResolvedValue({}),
    deleteBudget: vi.fn().mockResolvedValue(null),
    getHoldings: vi.fn().mockResolvedValue({ owners: [], usd_inr: null }),
    getSoldHoldings: vi.fn().mockResolvedValue({ owners: [] }),
    getSecurityTrades: vi.fn().mockResolvedValue({ count: 0, page: 1, pages: 0, results: [] }),
    getValuations: vi.fn().mockResolvedValue({ owners: [] }),
    getAllocation: vi.fn().mockResolvedValue({ all: null, owners: [], securities: [] }),
    refreshAllocation: vi.fn().mockResolvedValue({ at: '2026-12-24T23:00:00+05:30', outcome: 'ok', read: 0, failed: [] }),
    getInvestmentChecks: vi.fn().mockResolvedValue({
      differences: [], mails: [], no_price_source: [], no_composition: [], last_refresh: null,
    }),
    refreshPrices: vi.fn().mockResolvedValue({ at: '2026-12-24T23:00:00+05:30', outcome: 'ok', priced: 0, failed: [] }),
    updateSecurity: vi.fn().mockResolvedValue(null),
    getGoldPurchases: vi.fn().mockResolvedValue({ purchases: [] }),
    setGoldGrams: vi.fn().mockResolvedValue({ id: 1, gold_grams: '4' }),
    addGoldPurchase: vi.fn().mockResolvedValue({ id: 1, date: '2026-12-24', grams: '2', amount: '25000.00', price: '12500.00', value: null, gain: null, absolute_return: null, xirr: null }),
    deleteGoldPurchase: vi.fn().mockResolvedValue(null),
    getAccountBalances: vi.fn().mockResolvedValue({ balances: [], net_worth: '0.00', by_type: { asset: '0.00', liability: '0.00', receivable: '0.00' } }),
    getAccountLedger: vi.fn().mockResolvedValue({ account_id: null, type: null, entries: [] }),
    createTransaction: vi.fn().mockResolvedValue({ id: 1, tags: [], entries: [], shares: [] }),
    updateTransaction: vi.fn().mockResolvedValue({ id: 1, tags: [], entries: [], shares: [] }),
    deleteTransaction: vi.fn().mockResolvedValue(null),
    updateSetting: vi.fn().mockResolvedValue({}),
    getStatus: vi.fn().mockResolvedValue({ gmail: {}, backup: {}, messages: {}, problems: [] }),
    getToken: vi.fn().mockReturnValue('mock-token'),
    clearToken: vi.fn(),
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Render helper with providers
// ---------------------------------------------------------------------------

export function renderWithProviders(ui, options = {}) {
  return render(ui, {
    wrapper: ({ children }) => (
      <MemoryRouter>
        {children}
      </MemoryRouter>
    ),
    ...options,
  });
}
