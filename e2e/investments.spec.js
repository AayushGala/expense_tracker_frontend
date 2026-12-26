import { test, expect } from '@playwright/test';
import { clearInvestments, resetState, seedInvestments, todayISO } from './helpers/api.js';

// Public names and ISINs; the units and prices are invented.
const FUND = 'INF879O01027';
const ETF = 'INF204KB14I2';
const BANK = 'INE090A01021';
const GOLD_BOND = 'IN0020990011';
const [yesterday, monthAgo] = [todayISO(1), todayISO(30)];
const dayWords = (day) => new Date(`${day}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

const HOUSEHOLD = {
  securities: [
    { key: FUND, name: 'PARAG PARIKH FLEXI CAP FUND', amfi: 'fund', quotes: { [yesterday]: 80 } },
    { key: ETF, name: 'NIPPON INDIA ETF NIFTY 50 BEES', symbol: 'NIFTYBEES', yahoo: 'NIFTYBEES.NS', amfi: 'etf', quotes: { [yesterday]: 250 } },
    { key: BANK, name: 'ICICI BANK LTD' },
    { key: 'US:AAPL', name: 'APPLE INC', symbol: 'AAPL', currency: 'USD', yahoo: 'AAPL', quotes: { [todayISO(2)]: 200 } },
  ],
  statements: [
    { owner: 'Asha', date: monthAgo, opening: true, rows: { [FUND]: 1000, [BANK]: 10 } },
    { owner: 'Ravi', date: monthAgo, opening: true, rows: {} },
  ],
  purchases: [
    { owner: 'Asha', key: ETF, date: todayISO(10), units: 100, amount: 20000 },
    { owner: 'Ravi', key: FUND, date: todayISO(10), units: 500, amount: 50000 },
  ],
  usTrades: [{ owner: 'Asha', key: 'US:AAPL', date: todayISO(10), units: 2.5, price: 160, amount: 400 }],
  rates: { [yesterday]: 90 },
  valuations: [
    { owner: 'Asha', date: todayISO(3), value: 140000 }, { owner: 'Ravi', date: todayISO(3), value: 39000 },
    { owner: 'Asha', date: yesterday, value: 150000 }, { owner: 'Ravi', date: yesterday, value: 40000 },
  ],
  lastRefresh: { at: `${yesterday}T23:00:00+05:30`, outcome: 'ok', priced: 3, failed: [] },
};

test.beforeEach(async ({ page }) => {
  await resetState();
  clearInvestments();
  // Never the real price sources.
  await page.route('**/api/investments/prices/refresh', (route) => route.abort());
});
test.afterAll(async () => {
  clearInvestments();
  await resetState();
});

test('the page shows what is held, by group and by owner', async ({ page }) => {
  seedInvestments(HOUSEHOLD);
  await page.goto('/');
  await page.getByRole('link', { name: 'Investments' }).click();

  // 80,000 + 25,000 + 45,000 of Asha's, 40,000 of Ravi's; cost 20,000 + 36,000 + 50,000.
  const total = page.getByRole('region', { name: 'Total' });
  await expect(total).toContainText('₹1,90,000');
  await expect(total).toContainText(`Prices of ${dayWords(yesterday)}`);
  await expect(total).toContainText('₹1,06,000');
  await expect(total).toContainText('+₹4,000');
  await expect(total).toContainText('+3.8%');
  await expect(total).toContainText('The cost is known for 58% of the holdings.');
  await expect(total).toContainText('1 holding has no value and is not counted.');
  await expect(page.getByRole('region', { name: 'Value over time' })).toBeVisible();

  const funds = page.getByRole('region', { name: 'Mutual funds' }).getByRole('listitem');
  await expect(funds).toHaveCount(2);
  await expect(funds.nth(0)).toContainText('1,000 units · ₹80.00 each');
  await expect(funds.nth(0)).toContainText('₹80,000');
  await expect(funds.nth(1)).toContainText('Ravi');
  await expect(funds.nth(1)).toContainText('−₹10,000 (−20.0%)');
  const stocks = page.getByRole('region', { name: 'Stocks and ETFs' }).getByRole('listitem');
  await expect(stocks.nth(0)).toContainText('Nippon India ETF Nifty 50 BeES');
  await expect(stocks.nth(0)).toContainText('NIFTYBEES · 100 units');
  await expect(stocks.nth(0)).toContainText('+₹5,000 (+25.0%)');
  await expect(stocks.nth(1)).toContainText('No price');
  await expect(stocks.nth(1)).toContainText('Cost not known yet');
  const us = page.getByRole('region', { name: 'US stocks' });
  await expect(us).toContainText(`2.5 units · $200.00 each · price of ${dayWords(todayISO(2))}`);
  await expect(us.getByRole('listitem')).toContainText('₹45,000');

  await page.getByRole('button', { name: 'All', exact: true }).click();
  await page.getByRole('option', { name: 'Ravi' }).click();
  await expect(total).toContainText('₹40,000');
  await expect(total).not.toContainText('The cost is known for');
  await expect(us).toHaveCount(0);

  await page.getByRole('button', { name: 'Hide amounts' }).click();
  await expect(total).toContainText('₹ ••••••');
  await expect(page.getByText(/[₹$]\d/)).toHaveCount(0);
  await expect(page.getByText(/500 units/)).toHaveCount(0);
});

test('without holdings the page says when they come', async ({ page }) => {
  await page.goto('/investments');
  await expect(page.getByText('No holdings yet')).toBeVisible();
  await expect(page.getByText('They appear here when the first monthly statement mail arrives.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Needs attention' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Refresh prices' })).toHaveCount(0);
});

test('what is wrong is listed, and nothing when all is well', async ({ page }) => {
  const held = { ...HOUSEHOLD, securities: HOUSEHOLD.securities.map((s) => (s.key === BANK ? { ...s, quotes: { [yesterday]: 1300 } } : s)) };
  seedInvestments(held);
  await page.goto('/investments');
  await expect(page.getByRole('region', { name: 'Total' })).toBeVisible();
  const block = page.getByRole('region', { name: 'Needs attention' });
  await expect(block).toHaveCount(0);

  clearInvestments();
  seedInvestments({
    ...held,
    statements: [...held.statements, { owner: 'Asha', date: yesterday, differences: { [BANK]: [10, 15] } }],
    mails: [
      { owner: 'Asha', kind: 'contract_note', subject: 'Combined Equity Contract Note', state: 'unreadable', reason: 'The figures in it do not add up', receivedAt: `${yesterday}T20:00:00+05:30` },
      { owner: 'Ravi', kind: 'statement', subject: 'Monthly Demat Transaction with Holding Statement', state: 'waiting', reason: 'The PDF password file is missing on the server', receivedAt: `${yesterday}T09:00:00+05:30` },
    ],
    lastRefresh: {
      at: `${yesterday}T23:00:00+05:30`, outcome: 'partial', priced: 3,
      failed: [
        { security: ETF, symbol: 'NIFTYBEES.NS', source: 'yahoo', error: 'Yahoo did not answer' },
        { security: '', symbol: '', source: 'frankfurter', error: 'The source of the dollar rate did not answer' },
      ],
    },
  });
  await page.reload();
  await expect(block).toContainText(`Asha · 10 units here, 15 in the statement of ${dayWords(yesterday)}`);
  await expect(block).toContainText('could not be read');
  await expect(block).toContainText('The figures in it do not add up');
  await expect(block).toContainText('waiting, tried again by itself');
  await expect(block).toContainText('Yahoo did not answer: Nippon India ETF Nifty 50 BeES');
  await expect(block).toContainText('The source of the dollar rate did not answer');
});

test('a security without a price gets its Yahoo symbol, then its price', async ({ page }) => {
  seedInvestments(HOUSEHOLD);
  await page.goto('/investments');
  const block = page.getByRole('region', { name: 'Needs attention' });
  const symbol = block.getByLabel('Yahoo symbol of ICICI Bank Ltd');
  await expect(block.getByText('e.g. ICICIBANK.NS')).toBeVisible();

  await symbol.fill('icici bank');
  await block.getByRole('button', { name: 'Save' }).click();
  await expect(block.getByText(/symbol is like ICICIBANK\.NS/)).toBeVisible();

  await symbol.fill(' icicibank.ns ');
  await block.getByRole('button', { name: 'Save' }).click();
  await expect(block).toHaveCount(0);
  const row = page.getByRole('region', { name: 'Stocks and ETFs' }).getByRole('listitem').filter({ hasText: 'ICICI Bank Ltd' });
  await expect(row).toContainText('No price yet');

  // The refresh of the server, without its sources.
  await page.unroute('**/api/investments/prices/refresh');
  await page.route('**/api/investments/prices/refresh', async (route) => {
    expect(route.request().method()).toBe('POST');
    clearInvestments();
    seedInvestments({
      ...HOUSEHOLD,
      securities: HOUSEHOLD.securities.map((s) => (s.key === BANK ? { ...s, yahoo: 'ICICIBANK.NS', quotes: { [yesterday]: 1300 } } : s)),
    });
    await route.fulfill({ json: { at: new Date().toISOString(), outcome: 'ok', priced: 4, failed: [] } });
  });
  await page.getByRole('button', { name: 'Refresh prices' }).click();
  await expect(page.getByText('Prices refreshed')).toBeVisible();
  await expect(row).toContainText('₹13,000');
});

test('a gold bond stays without a price, and is not asked about again', async ({ page }) => {
  seedInvestments({
    ...HOUSEHOLD,
    securities: [...HOUSEHOLD.securities.filter((s) => s.key !== BANK), { key: GOLD_BOND, name: 'GOI SGB 2031' }],
    statements: [{ owner: 'Asha', date: monthAgo, opening: true, rows: { [FUND]: 1000, [GOLD_BOND]: 8 } }],
  });
  await page.goto('/investments');
  const block = page.getByRole('region', { name: 'Needs attention' });
  await block.getByRole('button', { name: 'Do not ask again for a price of GOI SGB 2031' }).click();
  await expect(page.getByText('GOI SGB 2031 stays in the list without a price')).toBeVisible();
  await expect(block).toHaveCount(0);

  await page.reload();
  const total = page.getByRole('region', { name: 'Total' });
  await expect(total).toContainText('₹1,90,000');
  await expect(total).toContainText('1 holding has no value and is not counted.');
  const row = page.getByRole('region', { name: 'Stocks and ETFs' }).getByRole('listitem').filter({ hasText: 'GOI SGB 2031' });
  await expect(row.getByText('No price', { exact: true })).toBeVisible();
  await expect(block).toHaveCount(0);
});

test('a mail that could not be read is tried again', async ({ page }) => {
  const mail = {
    owner: 'Asha', kind: 'demat', sender: 'services@cdslindia.co.in', state: 'unreadable', reason: 'An old reason',
    receivedAt: `${yesterday}T20:00:00+05:30`,
  };
  const [year, month, day] = todayISO(5).split('-');
  seedInvestments({
    ...HOUSEHOLD,
    mails: [
      { ...mail, subject: 'Transactions In Your Demat Account', text: 'A new layout' },
      {
        ...mail,
        subject: 'Transactions In Your Demat Account now',
        text: [
          'Following is/are the list of transactions for your Demat account ending with *00000042',
          'Sr. No. Company Name ISIN Quantity Type Date',
          `1 ICICI BANK LTD ${BANK} 5.000 Credit ${day}/${month}/${year} 11:07:10`,
          'For further queries, please contact',
        ].join('\n'),
      },
    ],
  });
  await page.goto('/investments');
  const block = page.getByRole('region', { name: 'Needs attention' });
  await expect(block.getByText('An old reason')).toHaveCount(2);

  const buttons = block.getByRole('button', { name: 'Try again' });
  await buttons.nth(0).click(); // the newest first: the one that is complete
  await expect(page.getByText('The mail was read')).toBeVisible();
  await expect(buttons).toHaveCount(1);
  const bank = page.getByRole('region', { name: 'Stocks and ETFs' }).getByRole('listitem').filter({ hasText: 'ICICI Bank Ltd' });
  await expect(bank).toContainText('15 units');

  await buttons.click();
  await expect(page.getByText(/^The mail could not be read again\. It is written in a form/)).toBeVisible();
  await expect(block.getByText('An old reason')).toHaveCount(0);
  await expect(block.getByText('It is written in a form that the tracker does not know', { exact: true })).toBeVisible();
});
