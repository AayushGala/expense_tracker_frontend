import { StrictMode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { MOCK_ACCOUNTS, MOCK_BOOTSTRAP, createMockApi } from '../test/helpers';

let mockApi;
vi.mock('../api/client', () => ({
  default: new Proxy({}, { get(_, prop) { return mockApi[prop]; } }),
}));

import { __resetHideAmountsForTests } from '../hooks/useHideAmounts';
import { DataProvider, useData } from '../context/DataContext';
import { ToastProvider } from '../context/ToastContext';
import AccountsPage from './AccountsPage';

let data;
function App({ shows }) {
  data = useData();
  return shows && !data.isLoading ? <AccountsPage /> : null;
}
const tree = (shows) => (
  <StrictMode>
    <MemoryRouter><ToastProvider><DataProvider><App shows={shows} /></DataProvider></ToastProvider></MemoryRouter>
  </StrictMode>
);

const balance = (account_id, value, has_entries) => ({ account_id, balance: value, has_entries });

describe('AccountsPage', () => {
  beforeEach(() => {
    mockApi = createMockApi({
      getBootstrapData: vi.fn().mockResolvedValue({
        ...MOCK_BOOTSTRAP,
        accounts: [...MOCK_ACCOUNTS, { ...MOCK_ACCOUNTS[0], id: 3, name: 'Old Bank', is_active: false }],
      }),
      getAccountBalances: vi.fn().mockResolvedValue({
        // The server leaves out inactive accounts.
        balances: [balance(1, '500.00', true), balance(2, '0.00', false), balance(99, '0.00', false)],
      }),
    });
  });

  it('folds what has no entries, and nothing that the server does not say so of', async () => {
    render(tree(true));
    expect(await screen.findByText('HDFC Savings')).toBeInTheDocument();
    expect(screen.getByText('Old Bank')).toBeInTheDocument();
    expect(screen.queryByText('ICICI Credit')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Liabilities' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /^Unused \(1\)/ }));
    expect(screen.getByText('ICICI Credit')).toBeInTheDocument();
  });

  it('keeps a new account in sight until the page is left', async () => {
    const { rerender } = render(tree(false));
    await waitFor(() => expect(data.isLoading).toBe(false));
    await act(() => data.addAccount({ name: 'New Account' }));
    rerender(tree(true));
    expect(await screen.findByRole('heading', { name: 'Just added' })).toBeInTheDocument();
    expect(screen.getByText('New Account')).toBeInTheDocument();

    rerender(tree(false));
    rerender(tree(true));
    expect(await screen.findByText('HDFC Savings')).toBeInTheDocument();
    expect(screen.queryByText('New Account')).not.toBeInTheDocument();
  });

  describe('with an account valued by investments', () => {
    const showBroker = (fields) => {
      mockApi.getBootstrapData.mockResolvedValue({
        ...MOCK_BOOTSTRAP,
        accounts: [MOCK_ACCOUNTS[0], { ...MOCK_ACCOUNTS[0], id: 4, name: 'Broker', owner: 'Asha', valued_by_investments: true }],
      });
      mockApi.getAccountBalances.mockResolvedValue({
        balances: [
          balance(1, '500.00', true),
          { ...balance(4, '100000.00', true), valued_by_investments: true, market_value: '120000.00', market_value_incomplete: false, ...fields },
        ],
      });
      render(tree(true));
    };
    const total = (name) => screen.getByText(name).parentElement.parentElement;

    afterEach(() => {
      localStorage.removeItem('hideAmounts');
      __resetHideAmountsForTests();
    });

    it('counts the market value, and says what was put in', async () => {
      showBroker();
      expect(await screen.findByText('₹1,20,000.00')).toBeInTheDocument();
      expect(screen.getByText(/^Put in/)).toHaveTextContent('Put in ₹1,00,000 · gain +₹20,000 (+20.0%)');
      expect(screen.getByRole('link', { name: 'Investments' })).toHaveAttribute('href', '/investments?owner=Asha');
      expect(screen.queryByText('Some holdings have no price')).not.toBeInTheDocument();
      expect(total('Total Assets')).toHaveTextContent('₹1,20,500.00');
      expect(total('Net Worth')).toHaveTextContent('₹1,20,500.00');

      await userEvent.click(screen.getByText('Broker'));
      expect(await screen.findByText('The entries below are money put in.')).toBeInTheDocument();
      expect(screen.getByText('Current value').parentElement).toHaveTextContent('₹1,20,000.00');
    });

    it('says when holdings have no price', async () => {
      showBroker({ market_value_incomplete: true });
      expect(await screen.findByText('Some holdings have no price')).toBeInTheDocument();
    });

    it('counts the balance while the value is not known', async () => {
      showBroker({ market_value: null, market_value_incomplete: true });
      expect(await screen.findByText('Investments value not known yet')).toBeInTheDocument();
      expect(screen.getByText('₹1,00,000.00')).toBeInTheDocument();
      expect(screen.queryByText(/^Put in/)).not.toBeInTheDocument();
      expect(total('Total Assets')).toHaveTextContent('₹1,00,500.00');
    });

    it('is not unused when only its investments are known', async () => {
      showBroker({ balance: '0.00', has_entries: false });
      expect(await screen.findByText('Broker')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Unused/ })).not.toBeInTheDocument();
    });

    it('hides every amount', async () => {
      localStorage.setItem('hideAmounts', '1');
      __resetHideAmountsForTests();
      showBroker();
      expect(await screen.findByText(/^Put in/)).toHaveTextContent('Put in ₹ •••••• · gain ₹ ••••••');
      expect(document.body.textContent).not.toMatch(/₹\d|\d%/);
    });
  });
});
