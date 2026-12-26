import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMockApi } from '../test/helpers';

let mockApi;
vi.mock('../api/client', () => ({
  default: new Proxy({}, { get(_, prop) { return mockApi[prop]; } }),
}));

import { ToastProvider } from '../context/ToastContext';
import InvestmentsPage from './InvestmentsPage';

const FUND = {
  isin: 'INF000X01AA3', name: 'Sample Fund', symbol: '', currency: 'INR', units: '100', cost: null, average_price: null,
  pending_units: '100', price_pending: true, yahoo_symbol: '', price: '12.00', price_date: '2026-12-24', price_stale: true,
  value: '1200.00', gain: null,
};
const STOCK = { ...FUND, isin: 'INE000X01011', name: 'Sample Stock', price: null, price_date: null, price_stale: false, value: null };
const portfolio = (owner, holdings, start_date = '2026-10-31') => ({ owner, start_date, holdings });
const checks = (values) => ({
  differences: [], mails: [], no_price_source: [], prices: { last_run: '2026-12-24T23:00:00+05:30', last_status: 'ok' }, ...values,
});

const show = (overrides) => {
  mockApi = createMockApi(overrides);
  render(<ToastProvider><InvestmentsPage /></ToastProvider>);
};
const holds = (...owners) => vi.fn().mockResolvedValue({ usd_inr: null, owners });

describe('InvestmentsPage', () => {
  beforeEach(() => { mockApi = createMockApi(); });

  it('says so when no cost is known, and that the prices are old', async () => {
    show({ getHoldings: holds(portfolio('Asha', [FUND])) });
    const total = await screen.findByRole('region', { name: 'Total' });
    expect(total).toHaveTextContent('₹1,200');
    expect(total).toHaveTextContent('more than 4 days old');
    expect(total).toHaveTextContent('What was paid for these holdings is not known');
    // One owner: nothing to choose, no name in the row.
    expect(screen.queryByRole('button', { name: 'All' })).not.toBeInTheDocument();
    expect(screen.getByRole('listitem')).not.toHaveTextContent('Asha');
  });

  it('draws no chart for a single day', async () => {
    show({
      getHoldings: holds(portfolio('Asha', [FUND])),
      getValuations: vi.fn().mockResolvedValue({ owners: [{ owner: 'Asha', days: [{ date: '2026-12-24', value: '1200.00' }] }] }),
    });
    await screen.findByRole('region', { name: 'Total' });
    expect(screen.queryByRole('region', { name: 'Value over time' })).not.toBeInTheDocument();
  });

  it('names who still waits for a first statement', async () => {
    show({ getHoldings: holds(portfolio('Asha', [FUND]), portfolio('Ravi', [FUND], null)) });
    expect(await screen.findByText(/^Ravi’s first monthly statement has not come yet/)).toBeInTheDocument();
    expect(screen.queryByText(/^Asha’s first/)).not.toBeInTheDocument();
  });

  it('shows a mail that could not be read also without holdings', async () => {
    show({
      getInvestmentChecks: vi.fn().mockResolvedValue(checks({
        mails: [{ message_id: 1, owner: 'Asha', kind: 'statement', subject: 'Monthly statement', received_at: '2026-12-01T09:00:00+05:30', state: 'unreadable', reason: 'no holdings in it' }],
      })),
    });
    expect(await screen.findByText('No holdings yet')).toBeInTheDocument();
    expect(await screen.findByText('no holdings in it')).toBeInTheDocument();
  });

  it('saves a symbol in capitals and reads everything again', async () => {
    show({
      getHoldings: holds(portfolio('Asha', [FUND, STOCK])),
      getInvestmentChecks: vi.fn()
        .mockResolvedValueOnce(checks({ no_price_source: [{ isin: STOCK.isin, name: STOCK.name }] }))
        .mockResolvedValue(checks()),
    });
    const block = await screen.findByRole('region', { name: 'Needs attention' });
    await userEvent.type(within(block).getByLabelText('Yahoo symbol of Sample Stock'), ' sample.ns ');
    await userEvent.click(within(block).getByRole('button', { name: 'Save' }));
    expect(mockApi.setYahooSymbol).toHaveBeenCalledWith(STOCK.isin, 'SAMPLE.NS');
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Needs attention' })).not.toBeInTheDocument());
    expect(mockApi.getHoldings).toHaveBeenCalledTimes(2);
  });

  it('refreshes the prices, and says when not all came', async () => {
    show({
      getHoldings: holds(portfolio('Asha', [FUND])),
      refreshPrices: vi.fn().mockResolvedValue({ date: '2026-12-26', priced: 1, failed: ['TCS.NS: timeout'] }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Refresh prices' }));
    expect(await screen.findByText('Prices refreshed, but not all of them came')).toBeInTheDocument();
    expect(mockApi.getHoldings).toHaveBeenCalledTimes(2);
  });
});
