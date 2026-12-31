import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { createMockApi } from '../test/helpers';

let mockApi;
vi.mock('../api/client', () => ({
  default: new Proxy({}, { get(_, prop) { return mockApi[prop]; } }),
}));

import { ToastProvider } from '../context/ToastContext';
import InvestmentsPage from './InvestmentsPage';
import SoldHoldingsPage from './SoldHoldingsPage';
import { __resetHideAmountsForTests } from '../hooks/useHideAmounts';
import { todayInIndia } from '../utils/investments';

const FUND = {
  isin: 'INF000X01AA3', name: 'Sample Fund', symbol: '', kind: 'fund', currency: 'INR', units: '100', cost: null, average_price: null,
  cost_pending_units: '100', cost_pending: true, yahoo_symbol: '', price: '12.00', price_date: '2026-12-24', price_stale: true,
  no_price_expected: false, value: '1200.00', gain: null,
  invested: null, first_bought: null, xirr: null, absolute_return: null, realised_gain: null, nse_symbol: '',
  value_in_currency: '1200.00', gain_in_currency: null,
};
const STOCK = { ...FUND, isin: 'INE000X01011', name: 'Sample Stock', kind: 'stock', price: null, price_date: null, price_stale: false, value: null };
const KNOWN = {
  ...FUND, cost: '1000.00', average_price: '10.00', cost_pending_units: '0', cost_pending: false, invested: '1000.00', gain: '200.00',
  first_bought: '2025-06-02', xirr: '14.20', absolute_return: '20.00', price_stale: false,
};
const NOTHING = { invested: '0.00', value: '0.00', gain: '0.00', xirr: null, absolute_return: null, incomplete: false };
const portfolio = (owner, holdings, start_date = '2026-10-31') => {
  const add = (key) => holdings.reduce((n, h) => n + Number(h[key] ?? 0), 0).toFixed(2);
  const all = {
    invested: add('invested'), value: add('value'), gain: add('gain'), xirr: holdings[0]?.xirr ?? null,
    absolute_return: holdings[0]?.absolute_return ?? null, incomplete: holdings.some((h) => h.xirr == null),
  };
  return { owner, start_date, holdings, realised_gain: '0.00', unpriced: 0, ...all, groups: { funds: all, stocks: NOTHING, us: NOTHING, gold: all } };
};
const checks = (values) => ({
  differences: [], mails: [], no_price_source: [], no_composition: [], last_refresh: null, ...values,
});

const show = (overrides, Page = InvestmentsPage, path = '/investments') => {
  mockApi = createMockApi(overrides);
  render(<MemoryRouter initialEntries={[path]}><ToastProvider><Page /></ToastProvider></MemoryRouter>);
};
const together = (owners) => portfolio('', owners.flatMap((o) => o.holdings));
const holds = (...owners) => vi.fn().mockResolvedValue({ usd_inr: null, all: together(owners), owners });

describe('InvestmentsPage', () => {
  beforeEach(() => { mockApi = createMockApi(); localStorage.clear(); __resetHideAmountsForTests(); });

  it('says so when no cost is known, and that the prices are old', async () => {
    show({ getHoldings: holds(portfolio('Asha', [FUND])) });
    const total = await screen.findByRole('region', { name: 'Total' });
    expect(total).toHaveTextContent('₹1,200');
    expect(total).toHaveTextContent('more than 4 days old');
    expect(total).toHaveTextContent('It is not known yet what all units of 1 holding cost');
    expect(within(total).getByRole('button', { name: 'Not known: What was paid is not known yet' })).toBeInTheDocument();
    expect(screen.getByRole('listitem')).toHaveTextContent('Cost not known yet');
    // One owner: nothing to choose, no name in the row.
    expect(screen.queryByRole('button', { name: 'Combined' })).not.toBeInTheDocument();
    expect(screen.getByRole('listitem')).not.toHaveTextContent('Asha');
  });

  it('has the symbol under the name, once', async () => {
    show({ getHoldings: holds(portfolio('Asha', [
      { ...STOCK, name: 'Sample Stock Limited', symbol: 'SAMPLE' }, { ...STOCK, isin: 'INE000Y01010', name: 'TEA', symbol: 'TEA' },
    ])) });
    const rows = within(await screen.findByRole('table')).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Sample Stock LimitedSAMPLE100');
    expect(rows[2]).toHaveTextContent('TEA100');
  });

  it('says every percentage as XIRR, and as absolute when that is chosen, also the next time', async () => {
    show({ getHoldings: holds(portfolio('Asha', [KNOWN])) });
    const total = await screen.findByRole('region', { name: 'Total' });
    expect(screen.getAllByText('+14.2%')).toHaveLength(4); // summary, card, table and list
    await userEvent.click(within(total).getByRole('button', { name: 'Absolute' }));
    expect(screen.queryByText('+14.2%')).not.toBeInTheDocument();
    expect(screen.getAllByText('+20.0%')).toHaveLength(4);
    expect(localStorage.getItem('investmentReturn')).toBe('absolute');
  });

  it('has the return of the household when everyone is shown', async () => {
    const owners = [portfolio('Asha', [KNOWN]), portfolio('Ravi', [{ ...KNOWN, xirr: '-3.00' }])];
    const all = together(owners);
    show({ getHoldings: vi.fn().mockResolvedValue({
      usd_inr: null, owners, all: { ...all, xirr: '6.70', groups: { ...all.groups, funds: { ...all.groups.funds, xirr: '6.70' } } },
    }) });
    const total = await screen.findByRole('region', { name: 'Total' });
    expect(screen.getByRole('button', { name: 'Combined' })).toBeInTheDocument();
    expect(total).toHaveTextContent('₹2,400');
    expect(total).toHaveTextContent('XIRR, a year+6.7%');
    expect(screen.getByRole('region', { name: 'Categories' })).toHaveTextContent('XIRR+6.7%');
    await userEvent.click(within(total).getByRole('button', { name: 'Absolute' }));
    expect(total).toHaveTextContent('Absolute return+20.0%');
  });

  it('opens a holding with the trades of its owner, some at first', async () => {
    const trade = (n, owner = 'Asha') => ({
      owner, date: '2025-06-02', type: 'buy', isin: FUND.isin, name: FUND.name, units: '1', currency: 'INR', price: '10.00', amount: `${n}.00`,
      amount_inr: `${n}.00`, realised_gain: null, to_isin: null, source: 'tradebook', note: '',
    });
    const pages = [[trade(999, 'Ravi'), ...Array.from({ length: 9 }, (_, i) => trade(100 + i))], [trade(201), trade(202)]];
    show({
      getHoldings: holds(portfolio('Asha', [KNOWN])),
      getSecurityTrades: vi.fn((isin, page) => Promise.resolve({ count: 12, page, pages: 2, results: pages[page - 1] })),
    });
    await userEvent.click((await screen.findAllByRole('button', { name: 'Sample Fund' }))[0]);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('XIRR, a year+14.2%');
    expect(dialog).toHaveTextContent('Absolute return+20.0%');
    expect(await within(dialog).findAllByRole('listitem')).toHaveLength(10);
    expect(dialog).not.toHaveTextContent('₹999');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Show more (1)' }));
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(11);
  });

  it('has what was sold on its own page only', async () => {
    const getSoldHoldings = vi.fn().mockResolvedValue({ owners: [{
      owner: 'Asha', invested: '1000.00', proceeds: '1100.00', realised_gain: '100.00', incomplete: true, sold: [
        { isin: 'A', name: 'Sold Tea', symbol: '', kind: 'stock', first_bought: '2023-01-02', last_sold: '2024-01-02', units_bought: '10', invested: '1000.00', proceeds: '1100.00', realised_gain: '100.00', xirr: '10.00' },
        { isin: 'B', name: 'Sold Steel', symbol: '', kind: 'stock', first_bought: null, last_sold: '2023-01-02', units_bought: '10', invested: null, proceeds: null, realised_gain: null, xirr: null },
      ],
    }] });
    show({ getHoldings: holds(portfolio('Asha', [KNOWN])), getSoldHoldings });
    expect(await screen.findByRole('link', { name: /^Sold holdings · realised gain \+₹100/ })).toHaveAttribute('href', '/investments/sold');
    expect(screen.queryByText('Sold Tea')).not.toBeInTheDocument();
    cleanup();

    show({ getSoldHoldings }, SoldHoldingsPage);
    expect(await screen.findByRole('region', { name: 'Total' })).toHaveTextContent('Without 1 holding of which');
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Sold Tea2 Jan 2023 – 2 Jan 2024₹1,000₹1,100+₹100+10.0%');
    expect(rows[2]).toHaveTextContent('Sold SteelNot known – 2 Jan 2023––––');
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

  it('asks for the NSE symbol of a bond', async () => {
    show({
      getHoldings: holds(portfolio('Asha', [{ ...STOCK, kind: 'bond', name: 'Gold Bond' }])),
      getInvestmentChecks: vi.fn().mockResolvedValue(checks({ no_price_source: [{ isin: STOCK.isin, name: 'Gold Bond' }] })),
    });
    await userEvent.type(await screen.findByLabelText('NSE symbol of Gold Bond'), 'sgbde31iii');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(mockApi.updateSecurity).toHaveBeenCalledWith(STOCK.isin, { nse_symbol: 'SGBDE31III' });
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

  describe('the allocation', () => {
    const NAMES = ['large', 'mid', 'small', 'international', 'debt', 'cash', 'gold', 'silver', 'other', 'unclassified'];
    const nothing = { count: 0, value: '0.00', percent: '0.00', top: [] };
    const allocation = (values) => {
      const all = {
        value: '1200.00', unpriced: [], companies: nothing, sectors: { ...nothing, stocks_without_sector: '0.00' },
        buckets: NAMES.map((bucket) => ({
          bucket, value: values[bucket] ?? '0.00', holdings: values[bucket] ? [{ isin: FUND.isin, name: FUND.name, value: values[bucket] }] : [],
        })),
      };
      return vi.fn().mockResolvedValue({ all, owners: [{ owner: 'Asha', ...all }], securities: [{ isin: FUND.isin, name: FUND.name, source: 'advisorkhoj', date: '2026-11-30' }] });
    };
    const path = '/investments?view=allocation';

    it('is asked for only in its own view', async () => {
      show({ getHoldings: holds(portfolio('Asha', [KNOWN])), getAllocation: allocation({ large: '900.00', debt: '300.00' }) });
      await screen.findByRole('region', { name: 'Total' });
      expect(mockApi.getAllocation).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole('tab', { name: 'Allocation' }));
      const summary = await screen.findByRole('region', { name: 'Allocation' });
      expect(summary).toHaveTextContent('Indian equityLarge75.0%₹900');
      expect(summary).toHaveTextContent('Fund portfolios of 30 Nov 2026');
      expect(screen.queryByRole('region', { name: 'Total' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Refresh prices' })).not.toBeInTheDocument();
    });

    it('asks to be refreshed when nothing is known, and says what did not come', async () => {
      let answer;
      show({
        getHoldings: holds(portfolio('Asha', [KNOWN])), getAllocation: allocation({ unclassified: '1200.00' }),
        refreshAllocation: vi.fn(() => new Promise((resolve) => { answer = resolve; })),
      }, InvestmentsPage, path);
      expect(await screen.findByText('It is not known yet what your holdings are made of')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Refresh allocation' }));
      await userEvent.click(screen.getByRole('button', { name: 'Refreshing…' }));
      expect(mockApi.refreshAllocation).toHaveBeenCalledTimes(1);
      answer({ outcome: 'failed', read: 0, failed: [{ security: FUND.isin, symbol: '', source: 'advisorkhoj', error: 'Advisorkhoj did not answer' }] });
      expect(await screen.findByText('Nothing came, so what was known stays. Advisorkhoj did not answer.')).toBeInTheDocument();
      await waitFor(() => expect(mockApi.getAllocation).toHaveBeenCalledTimes(2));
    });

    it('takes back what was entered by hand', async () => {
      const getAllocation = allocation({ large: '1200.00' });
      const given = await getAllocation();
      getAllocation.mockResolvedValue({ ...given, securities: [{ ...given.securities[0], source: 'manual', date: null }] });
      show({ getHoldings: holds(portfolio('Asha', [KNOWN])), getAllocation }, InvestmentsPage, path);
      await userEvent.click(await screen.findByRole('button', { name: 'Take back what was entered for Sample Fund' }));
      expect(mockApi.updateSecurity).toHaveBeenCalledWith(FUND.isin, { composition: {} });
    });

    it('lets a fund that is not found get another name, and only a fund', async () => {
      show({
        getHoldings: holds(portfolio('Asha', [KNOWN])),
        getInvestmentChecks: vi.fn().mockResolvedValue(checks({ no_composition: [
          { isin: FUND.isin, name: 'Sample Fund', symbol: '', reason: 'Advisorkhoj has no page for this fund' },
          { isin: STOCK.isin, name: 'Sample Stock', symbol: '', reason: 'It is not in the list' },
        ] })),
      });
      expect(await screen.findByText('Advisorkhoj has no page for this fund')).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: /^Enter what it is made of/ })).toHaveLength(2);
      await userEvent.click(screen.getByRole('button', { name: /^Enter its Advisorkhoj name/ }));
      await userEvent.type(screen.getByLabelText('Advisorkhoj name of Sample Fund'), ' Sample-Fund ');
      await userEvent.click(screen.getByRole('button', { name: 'Save' }));
      expect(mockApi.updateSecurity).toHaveBeenCalledWith(FUND.isin, { advisorkhoj_name: 'Sample-Fund' });
    });
  });

  describe('gold', () => {
    const GOLD = {
      ...KNOWN, isin: 'GOLD-24K', name: 'Gold (24 karat)', kind: 'gold', units: '5', price: '11000.00', average_price: '12000.00',
      invested: '60000.00', value: '55000.00', gain: '-5000.00', xirr: null, absolute_return: '-8.33', first_bought: '2026-10-05',
    };
    const PURCHASES = [
      { id: 7, date: '2026-11-20', grams: '2', amount: '21000.00', price: '10500.00', value: '22000.00', gain: '1000.00', absolute_return: '4.76', xirr: '58.30' },
      { id: 3, date: '2026-10-05', grams: '3', amount: '39000.00', price: '13000.00', value: null, gain: null, absolute_return: null, xirr: null },
    ];
    const household = () => holds(portfolio('Asha', [KNOWN]), portfolio('', [GOLD], null));
    const openGold = async () => {
      await userEvent.click((await screen.findAllByRole('button', { name: /^Gold \(24 karat\)/ }))[0]);
      return screen.getByRole('dialog');
    };

    it('is of Shared, in grams, and waits for no statement', async () => {
      show({ getHoldings: household() });
      const group = await screen.findByRole('region', { name: 'Gold' });
      expect(within(group).getAllByRole('row')[1]).toHaveTextContent('Gold (24 karat)Shared₹11,000.00 a gram5 g₹60,000₹55,000−₹5,000');
      expect(group).toHaveTextContent('IBJA rate for 999 gold, without GST and making charges.');
      expect(screen.queryByText(/first monthly statement/)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Add gold' })).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Combined' }));
      await userEvent.click(screen.getByRole('option', { name: 'Shared' }));
      expect(screen.getByRole('region', { name: 'Total' })).toHaveTextContent('₹55,000');
      expect(screen.queryByRole('region', { name: 'Mutual funds' })).not.toBeInTheDocument();
    });

    it('is picked by an address with a blank owner, not by one without', async () => {
      show({ getHoldings: household() }, InvestmentsPage, '/investments?owner=');
      expect(await screen.findByRole('button', { name: 'Shared' })).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Mutual funds' })).not.toBeInTheDocument();
    });

    it('lists its purchases, and deletes one after a question', async () => {
      show({ getHoldings: household(), getGoldPurchases: vi.fn().mockResolvedValue({ purchases: PURCHASES }) });
      const dialog = await openGold();
      const items = await within(dialog).findAllByRole('listitem');
      expect(items[0]).toHaveTextContent(/^Bought 2 g₹21,00020 Nov 2026 · ₹10,500\.00 a gramDelete$/);
      expect(items[1]).toHaveTextContent(/^Bought 3 g₹39,0005 Oct 2026 · ₹13,000\.00 a gramDelete$/);
      expect(mockApi.getSecurityTrades).not.toHaveBeenCalled();
      await userEvent.click(within(dialog).getByRole('button', { name: 'Delete the purchase of 20 Nov 2026' }));
      expect(mockApi.deleteGoldPurchase).not.toHaveBeenCalled();
      const question = screen.getAllByRole('dialog')[1];
      expect(question).toHaveTextContent('2 g bought on 20 Nov 2026 for ₹21,000.');
      await userEvent.click(within(question).getByRole('button', { name: 'Delete' }));
      expect(mockApi.deleteGoldPurchase).toHaveBeenCalledWith(7);
      await waitFor(() => expect(mockApi.getHoldings).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(mockApi.getGoldPurchases).toHaveBeenCalledTimes(2));
    });

    it('of a payment is not deleted here but opened, and the payments without grams can say them', async () => {
      const without_grams = [{ transaction_id: 88, date: '2026-10-12', amount: '26000.00' }];
      show({
        getHoldings: household(),
        getGoldPurchases: vi.fn().mockResolvedValueOnce({ purchases: [{ ...PURCHASES[0], transaction_id: 77 }, PURCHASES[1]], without_grams })
          .mockResolvedValue({ purchases: PURCHASES }),
        setGoldGrams: vi.fn()
          .mockRejectedValueOnce(Object.assign(new Error('gold_grams: no'), { fields: { gold_grams: 'the grams must be a number' } }))
          .mockResolvedValue({}),
      });
      await userEvent.click(await screen.findByRole('button', { name: '1 payment for gold without grams' }));
      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByRole('link', { name: 'Open the payment of 20 Nov 2026' })).toHaveAttribute('href', '/transactions/77/edit');
      expect(within(dialog).getAllByRole('button', { name: /^Delete the purchase/ })).toHaveLength(1);

      const block = within(dialog).getByRole('region', { name: 'Payments without grams' });
      expect(block).toHaveTextContent('12 Oct 2026 · Paid ₹26,000');
      await userEvent.click(within(block).getByRole('button', { name: /^Add grams/ }));
      await userEvent.type(within(block).getByLabelText('Grams bought on 12 Oct 2026'), '2');
      await userEvent.click(within(block).getByRole('button', { name: 'Save' }));
      expect(await within(block).findByText('the grams must be a number')).toBeInTheDocument();
      await userEvent.click(within(block).getByRole('button', { name: 'Save' }));
      expect(mockApi.setGoldGrams).toHaveBeenLastCalledWith(88, '2');
      await waitFor(() => expect(screen.queryByText(/without grams/i)).not.toBeInTheDocument());
      expect(mockApi.getHoldings).toHaveBeenCalledTimes(2);
    });

    it('is hidden with the other amounts, its percentages are not', async () => {
      show({ getHoldings: household(), getGoldPurchases: vi.fn().mockResolvedValue({ purchases: PURCHASES }) });
      await userEvent.click(await screen.findByRole('button', { name: 'Hide amounts' }));
      const dialog = await openGold();
      expect(await within(dialog).findAllByText('Bought')).toHaveLength(2);
      expect(dialog).toHaveTextContent('−8.3%');
      expect(document.body).not.toHaveTextContent(/₹\d|\d g\b/);
      await userEvent.click(within(dialog).getByRole('button', { name: 'Delete the purchase of 20 Nov 2026' }));
      expect(document.body).not.toHaveTextContent(/₹\d|\d g\b/);
    });

    it('is added without any holdings, and says what the server says', async () => {
      const known = 'a purchase of the same date, grams and amount is there already';
      show({ addGoldPurchase: vi.fn().mockRejectedValueOnce(new Error(known)).mockResolvedValue(PURCHASES[1]) });
      await userEvent.click(await screen.findByRole('button', { name: 'Add gold' }));
      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();
      await userEvent.type(within(dialog).getByLabelText('Grams'), '2.5');
      await userEvent.type(within(dialog).getByLabelText('Amount paid'), '30000');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(known);
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
      expect(mockApi.addGoldPurchase).toHaveBeenLastCalledWith({ date: todayInIndia(), grams: '2.5', amount: '30000' });
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(mockApi.getHoldings).toHaveBeenCalledTimes(2);
      expect(await screen.findByText(/to get its price now/)).toBeInTheDocument();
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

  it('does not call the prices incomplete when only the contents of a fund did not come', async () => {
    show({
      getHoldings: holds(portfolio('Asha', [FUND])),
      refreshPrices: vi.fn().mockResolvedValue({ outcome: 'partial', priced: 1, failed: [{ security: FUND.isin, symbol: '', source: 'advisorkhoj', error: 'x' }] }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Refresh prices' }));
    expect(await screen.findByText('Prices refreshed, but not everything came of what the funds hold')).toBeInTheDocument();
  });
});
