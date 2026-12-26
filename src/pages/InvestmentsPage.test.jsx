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
  isin: 'INF000X01AA3', name: 'Sample Fund', symbol: '', kind: 'fund', currency: 'INR', units: '100', cost: null, average_price: null,
  cost_pending_units: '100', cost_pending: true, yahoo_symbol: '', price: '12.00', price_date: '2026-12-24', price_stale: true,
  no_price_expected: false,   value: '1200.00', gain: null,
};
const STOCK = { ...FUND, isin: 'INE000X01011', name: 'Sample Stock', kind: 'stock', price: null, price_date: null, price_stale: false, value: null };
const portfolio = (owner, holdings, start_date = '2026-10-31') => ({ owner, start_date, holdings });
const checks = (values) => ({
  differences: [], mails: [], no_price_source: [], last_refresh: null, ...values,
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
    expect(total).toHaveTextContent('What was paid for these holdings is not known yet');
    expect(screen.getByRole('listitem')).toHaveTextContent('Cost not known yet');
    // One owner: nothing to choose, no name in the row.
    expect(screen.queryByRole('button', { name: 'All' })).not.toBeInTheDocument();
    expect(screen.getByRole('listitem')).not.toHaveTextContent('Asha');
  });

  it('has the symbol beside the name, once', async () => {
    show({ getHoldings: holds(portfolio('Asha', [
      { ...STOCK, name: 'Sample Stock Limited', symbol: 'SAMPLE' }, { ...STOCK, isin: 'INE000Y01010', name: 'TEA', symbol: 'TEA' }, FUND,
    ])) });
    const rows = await screen.findAllByRole('listitem');
    expect(rows[1]).toHaveTextContent('Sample Stock LimitedSAMPLE · 100 units');
    expect(rows[2]).toHaveTextContent('TEA100 units');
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
    expect(mockApi.updateSecurity).toHaveBeenCalledWith(STOCK.isin, { yahoo_symbol: 'SAMPLE.NS' });
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Needs attention' })).not.toBeInTheDocument());
    expect(mockApi.getHoldings).toHaveBeenCalledTimes(2);
  });

  it('does not ask again for a price that nobody has', async () => {
    show({
      getHoldings: vi.fn()
        .mockResolvedValueOnce({ usd_inr: null, owners: [portfolio('Asha', [STOCK])] })
        .mockResolvedValue({ usd_inr: null, owners: [portfolio('Asha', [{ ...STOCK, no_price_expected: true }])] }),
      getInvestmentChecks: vi.fn()
        .mockResolvedValueOnce(checks({ no_price_source: [{ isin: STOCK.isin, name: STOCK.name }] }))
        .mockResolvedValue(checks()),
    });
    await userEvent.click(await screen.findByRole('button', { name: /^Do not ask again/ }));
    expect(mockApi.updateSecurity).toHaveBeenCalledWith(STOCK.isin, { no_price_expected: true });
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Needs attention' })).not.toBeInTheDocument());
    expect(screen.getByRole('listitem')).toHaveTextContent('No price');
  });

  describe('a mail that is tried again', () => {
    const mail = { message_id: 7, owner: 'Asha', kind: 'statement', subject: 'Monthly statement', received_at: '2026-12-01T09:00:00+05:30', state: 'unreadable', reason: 'The PDF is damaged' };
    const tryAgain = async (after, overrides) => {
      show({
        getInvestmentChecks: vi.fn().mockResolvedValueOnce(checks({ mails: [mail] })).mockResolvedValue(checks({ mails: after })),
        reparseMessage: vi.fn().mockResolvedValue({ id: 7, parse_note: 'done' }), ...overrides,
      });
      await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
      expect(mockApi.reparseMessage).toHaveBeenCalledWith(7);
    };

    it('is gone when it was read, also when the server takes a moment', async () => {
      await tryAgain([], {
        reparseMessage: vi.fn().mockResolvedValue({ id: 7, parse_note: '' }),
        getMessage: vi.fn().mockResolvedValue({ id: 7, parse_note: 'done' }),
      });
      expect(screen.getByRole('button', { name: 'Trying…' })).toBeDisabled();
      expect(await screen.findByText('The mail was read', {}, { timeout: 3000 })).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByText('Monthly statement')).not.toBeInTheDocument());
      expect(mockApi.getHoldings).toHaveBeenCalledTimes(2);
    });

    it('stays, with the reason of now, when it was not', async () => {
      await tryAgain([{ ...mail, reason: 'The PDF has no text in it' }]);
      expect(await screen.findByText('The mail could not be read again. The PDF has no text in it.')).toBeInTheDocument();
      expect(await screen.findByText('The PDF has no text in it')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
    });

    it('waits when the server cannot read it now', async () => {
      await tryAgain([{ ...mail, state: 'waiting', reason: 'Gmail did not give the PDF' }]);
      expect(await screen.findByText('The mail has to wait. Gmail did not give the PDF.')).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument());
    });
  });

  it('refreshes the prices, and says when not all came', async () => {
    show({
      getHoldings: holds(portfolio('Asha', [FUND])),
      refreshPrices: vi.fn().mockResolvedValue({ outcome: 'partial', priced: 1, failed: [] }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Refresh prices' }));
    expect(await screen.findByText('Prices refreshed, but not all of them came')).toBeInTheDocument();
    expect(mockApi.getHoldings).toHaveBeenCalledTimes(2);
  });
});
