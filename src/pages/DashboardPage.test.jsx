import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { MOCK_ACCOUNTS, MOCK_BOOTSTRAP, createMockApi } from '../test/helpers';

let mockApi;
vi.mock('../api/client', () => ({
  default: new Proxy({}, { get(_, prop) { return mockApi[prop]; } }),
}));

import { DataProvider } from '../context/DataContext';
import DashboardPage from './DashboardPage';

describe('DashboardPage', () => {
  it('counts an account valued by investments at its market value, for everyone and for its owner', async () => {
    const [asset, card] = MOCK_ACCOUNTS;
    mockApi = createMockApi({
      getBootstrapData: vi.fn().mockResolvedValue({
        ...MOCK_BOOTSTRAP,
        settings: { owners: 'Asha,Ravi' },
        accounts: [
          { ...asset, owner: 'Ravi' }, { ...card, owner: 'Asha' },
          { ...asset, id: 3, name: 'Broker', owner: 'Asha', valued_by_investments: true },
        ],
      }),
      getAccountBalances: vi.fn().mockResolvedValue({
        balances: [
          { account_id: 1, balance: '500.00', has_entries: true, market_value: null },
          { account_id: 2, balance: '1000.00', has_entries: true, market_value: null },
          { account_id: 3, balance: '100000.00', has_entries: true, valued_by_investments: true, market_value: '120000.00' },
        ],
        net_worth: '119500.00',
      }),
      getMonthReview: vi.fn().mockResolvedValue({ totals: { spent: 0 }, categories: [] }),
      getMessages: vi.fn().mockResolvedValue({ count: 0, results: [] }),
    });
    render(<MemoryRouter><DataProvider><DashboardPage /></DataProvider></MemoryRouter>);

    expect(await screen.findByText('₹1,19,500.00')).toBeInTheDocument();
    expect(screen.getByText('Assets').parentElement).toHaveTextContent('₹1,20,500.00');

    await userEvent.click(screen.getByRole('button', { name: 'Asha' }));
    expect(await screen.findByText('₹1,19,000.00')).toBeInTheDocument();
    expect(screen.getByText('Assets').parentElement).toHaveTextContent('₹1,20,000.00');
  });
});
