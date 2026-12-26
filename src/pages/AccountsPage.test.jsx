import { StrictMode } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { MOCK_ACCOUNTS, MOCK_BOOTSTRAP, createMockApi } from '../test/helpers';

let mockApi;
vi.mock('../api/client', () => ({
  default: new Proxy({}, { get(_, prop) { return mockApi[prop]; } }),
}));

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
});
