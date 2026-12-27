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
  tradeRates: { [todayISO(10)]: 90 },
  valuations: [
    { owner: 'Asha', date: todayISO(3), value: 140000 }, { owner: 'Ravi', date: todayISO(3), value: 39000 },
    { owner: 'Asha', date: yesterday, value: 150000 }, { owner: 'Ravi', date: yesterday, value: 40000 },
  ],
  lastRefresh: { at: `${yesterday}T23:00:00+05:30`, outcome: 'ok', priced: 3, failed: [] },
};

test.beforeEach(async ({ page }) => {
  await resetState();
  clearInvestments();
  // Never the real sources.
  await page.route(/\/api\/investments\/(prices|allocation)\/refresh$/, (route) => route.abort());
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
  await expect(total).toContainText('It is not known yet what all units of 2 holdings cost.');
  await expect(total).toContainText('1 holding without a value');
  await expect(page.getByRole('region', { name: 'Value over time' })).toBeVisible();

  // The first row has the titles.
  const funds = page.getByRole('region', { name: 'Mutual funds' }).getByRole('row');
  await expect(funds).toHaveCount(3);
  await expect(funds.nth(1)).toContainText('1,000');
  await expect(funds.nth(1)).toContainText('₹80,000');
  await funds.nth(1).getByRole('button', { name: 'Not known: What was paid is not known yet' }).last().click();
  await expect(page.getByRole('tooltip')).toHaveText('What was paid is not known yet');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(funds.nth(2)).toContainText('Ravi');
  await expect(funds.nth(2)).toContainText('−₹10,000');
  const stocks = page.getByRole('region', { name: 'Stocks & ETFs' }).getByRole('row');
  await expect(stocks.nth(1)).toContainText('Nippon India ETF Nifty 50 BeES');
  await expect(stocks.nth(1)).toContainText('NIFTYBEES');
  await expect(stocks.nth(1)).toContainText('+₹5,000');
  await expect(stocks.nth(2)).toContainText('No price');
  const us = page.getByRole('region', { name: 'US stocks' });
  await expect(us).toContainText(`price of ${dayWords(todayISO(2))}`);
  await expect(us.getByRole('row').nth(1)).toContainText('₹45,000');
  await expect(us.getByRole('row').nth(1)).toContainText('$500.00');

  await page.getByRole('button', { name: 'Combined', exact: true }).click();
  await page.getByRole('option', { name: 'Ravi' }).click();
  await expect(total).toContainText('₹40,000');
  await expect(total).not.toContainText('It is not known yet');
  await expect(us).toHaveCount(0);

  await page.getByRole('button', { name: 'Hide amounts' }).click();
  await expect(total).toContainText('₹ ••••••');
  await expect(page.getByText(/[₹$]\d/)).toHaveCount(0);
  await expect(funds.nth(1)).toContainText('••••');
});

// Everything known; what was bought a year ago has an XIRR equal to its absolute return.
const yearAgo = todayISO(365);
const PORTFOLIO = {
  securities: [
    ...HOUSEHOLD.securities.map((s) => (s.key === BANK ? { ...s, symbol: 'ICICIBANK', yahoo: 'ICICIBANK.NS', quotes: { [yesterday]: 150 } } : s)),
    { key: 'INE154A01025', name: 'ITC LTD', symbol: 'ITC' },
  ],
  statements: [{ owner: 'Asha', date: monthAgo, opening: true, rows: { [FUND]: 1000, [BANK]: 100 } }],
  history: [
    { owner: 'Asha', type: 'buy', key: 'INE154A01025', date: todayISO(1095), units: 50, price: 200 },
    { owner: 'Asha', type: 'buy', key: BANK, date: todayISO(800), units: 40, price: 80 },
    { owner: 'Asha', type: 'sell', key: 'INE154A01025', date: todayISO(730), units: 50, price: 220 },
    { owner: 'Asha', type: 'sell', key: BANK, date: todayISO(400), units: 40, price: 90 },
    { owner: 'Asha', type: 'buy', key: FUND, date: yearAgo, units: 1000, price: 64 },
    { owner: 'Asha', type: 'buy', key: BANK, date: yearAgo, units: 100, price: 120, note: 'From the public issue' },
  ],
  usTrades: [{ owner: 'Asha', key: 'US:AAPL', date: yearAgo, units: 2, price: 160, amount: 320 }],
  rates: { [yesterday]: 90 },
  tradeRates: { [yearAgo]: 80 },
};

test('the returns are XIRR, and absolute when that is chosen, for the total, each category and each holding', async ({ page }) => {
  seedInvestments(PORTFOLIO);
  await page.goto('/investments');

  // 80,000 + 15,000 + 36,000 for 64,000 + 12,000 + 25,600.
  const total = page.getByRole('region', { name: 'Total' });
  await expect(total).toContainText('₹1,31,000');
  await expect(total).toContainText('₹1,01,600');
  await expect(total).toContainText('+₹29,400');
  await expect(total).toContainText('XIRR, a year+28.9%');
  const cards = page.getByRole('region', { name: 'Categories' }).getByRole('button');
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(0)).toContainText('Mutual funds61% of all₹80,000');
  await expect(cards.nth(0)).toContainText('XIRR+25.0%');
  await expect(cards.nth(1)).toContainText('+₹3,000');
  await expect(cards.nth(2)).toContainText('XIRR+40.6%');
  const bank = page.getByRole('region', { name: 'Stocks & ETFs' }).getByRole('row').filter({ hasText: 'ICICI Bank Ltd' });
  await expect(bank).toContainText('₹12,000₹15,000+₹3,000+25.0%');

  await total.getByRole('button', { name: 'Absolute' }).click();
  await expect(total).toContainText('Absolute return+28.9%');
  await expect(cards.nth(0)).toContainText('Absolute+25.0%');
  await expect(page.getByRole('columnheader', { name: 'Absolute' })).toHaveCount(3);
  await page.reload();
  await expect(total).toContainText('Absolute return+28.9%');
  await total.getByRole('button', { name: 'XIRR' }).click();
  await expect(total).toContainText('XIRR, a year+28.9%');

  await cards.nth(2).click();
  await expect(page.getByRole('region', { name: 'US stocks' })).toBeInViewport();
});

test('a category without holdings has no card, and a column sorts the holdings', async ({ page }) => {
  const TEA = 'INE192A01025';
  seedInvestments({
    ...PORTFOLIO,
    securities: [...PORTFOLIO.securities, { key: TEA, name: 'TATA CONSUMER PRODUCTS LTD', symbol: 'TATACONSUM', quotes: { [yesterday]: 900 } }],
    statements: [{ owner: 'Asha', date: monthAgo, opening: true, rows: { [BANK]: 100, [TEA]: 10 } }],
    history: [...PORTFOLIO.history.filter((h) => h.key === BANK), { owner: 'Asha', type: 'buy', key: TEA, date: yearAgo, units: 10, price: 500 }],
    usTrades: [],
  });
  await page.goto('/investments');
  await expect(page.getByRole('region', { name: 'Categories' }).getByRole('button')).toHaveCount(1);
  const rows = page.getByRole('region', { name: 'Stocks & ETFs' }).getByRole('row');
  await expect(rows.nth(1)).toContainText('ICICI Bank Ltd');
  await page.getByRole('columnheader', { name: 'Gain' }).getByRole('button').click();
  await expect(rows.nth(1)).toContainText('Tata Consumer Products Ltd');
  await page.getByRole('columnheader', { name: 'Gain' }).getByRole('button').click();
  await expect(rows.nth(1)).toContainText('ICICI Bank Ltd');
});

test('a holding opens with its figures and its trades', async ({ page }) => {
  seedInvestments(PORTFOLIO);
  await page.goto('/investments');
  await page.getByRole('region', { name: 'Stocks & ETFs' }).getByRole('cell', { name: '₹15,000' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'ICICI Bank Ltd' })).toBeVisible();
  await expect(dialog).toContainText('XIRR, a year+25.0%');
  await expect(dialog).toContainText('Absolute return+25.0%');
  await expect(dialog).toContainText('Average price₹120.00');
  await expect(dialog).toContainText(`Current price₹150.00of ${dayWords(yesterday)}`);
  await expect(dialog).toContainText('Realised so far+₹400');
  const trades = dialog.getByRole('listitem');
  await expect(trades).toHaveCount(3);
  await expect(trades.nth(0)).toContainText('Bought₹12,000');
  await expect(trades.nth(0)).toContainText('100 units at ₹120.00');
  await expect(trades.nth(1)).toContainText('+₹400 gained');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  // Also from the keyboard, and in dollars.
  await page.getByRole('button', { name: /^Apple/ }).press('Enter');
  await expect(dialog.getByRole('listitem')).toContainText('$320.00');
});

test('what was sold is on its own page', async ({ page }) => {
  seedInvestments(PORTFOLIO);
  await page.goto('/investments');
  await expect(page.getByRole('region', { name: 'Total' })).toBeVisible();
  await expect(page.getByText('ITC')).toHaveCount(0);
  await page.getByRole('link', { name: 'Sold holdings · realised gain +₹1,000' }).click();

  await expect(page).toHaveURL(/\/investments\/sold$/);
  const total = page.getByRole('region', { name: 'Total' });
  await expect(total).toContainText('+₹1,000');
  await expect(total).toContainText('Invested₹10,000');
  await expect(total).toContainText('Proceeds₹11,000');
  const row = page.getByRole('region', { name: 'Sold holdings' }).getByRole('row').nth(1);
  await expect(row).toContainText('₹10,000₹11,000+₹1,000+10.0%');
  await row.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('listitem')).toHaveCount(2);
  await expect(dialog.getByRole('listitem').nth(0)).toContainText('Sold₹11,000');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Hide amounts' }).click();
  await expect(page.getByText(/[₹$]\d/)).toHaveCount(0);
  await expect(row).toContainText('+10.0%');
  await page.getByRole('main').getByRole('link', { name: 'Investments' }).click();
  await expect(page).toHaveURL(/\/investments$/);
});

test('hidden amounts stay hidden in a holding, its percentages do not', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hideAmounts', '1'));
  seedInvestments(PORTFOLIO);
  await page.goto('/investments');
  await expect(page.getByRole('region', { name: 'Total' })).toContainText('+28.9%');
  await page.getByRole('button', { name: 'ICICI Bank Ltd' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('listitem')).toHaveCount(3);
  await expect(dialog).toContainText('+25.0%');
  await expect(page.getByText(/[₹$]\d/)).toHaveCount(0);
  await expect(page.getByText(/\d units/)).toHaveCount(0);
});

test('on a phone the holdings are a list that fits', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  seedInvestments(PORTFOLIO);
  await page.goto('/investments');
  const fund = page.getByRole('region', { name: 'Mutual funds' }).getByRole('listitem');
  await expect(fund).toContainText('₹80,000Invested ₹64,000+₹16,000+25.0%');
  await expect(page.getByRole('table')).toHaveCount(0);
  const fits = () => page.getByRole('main').evaluate((el) => el.scrollWidth <= el.clientWidth);
  expect(await fits()).toBe(true);
  await page.getByRole('group', { name: 'Sort by' }).getByRole('button', { name: 'Gain' }).click();
  await expect(page.getByRole('button', { name: 'Gain ↓' })).toBeVisible();
  await fund.click();
  await expect(page.getByRole('dialog')).toContainText('Average price₹64.00');
  await page.goto('/investments/sold');
  await expect(page.getByRole('listitem').filter({ hasText: 'ITC' })).toContainText('+₹1,000');
  expect(await fits()).toBe(true);
});

test('everyone together has one return, that of the household', async ({ page }) => {
  seedInvestments({
    securities: [HOUSEHOLD.securities[0]],
    statements: ['Asha', 'Ravi'].map((owner) => ({ owner, date: monthAgo, opening: true, rows: { [FUND]: 1000 } })),
    history: [
      { owner: 'Asha', type: 'buy', key: FUND, date: yearAgo, units: 1000, price: 64 },
      { owner: 'Ravi', type: 'buy', key: FUND, date: yearAgo, units: 1000, price: 100 },
    ],
  });
  await page.goto('/investments');
  // 1,60,000 a year after 1,64,000.
  const total = page.getByRole('region', { name: 'Total' });
  await expect(total).toContainText('₹1,60,000');
  await expect(total).toContainText('XIRR, a year−2.4%');
  await expect(total).not.toContainText('Asha');
  await expect(page.getByRole('region', { name: 'Categories' }).getByRole('button')).toContainText('XIRR−2.4%');
  await page.getByRole('button', { name: 'Combined', exact: true }).click();
  await page.getByRole('option', { name: 'Asha' }).click();
  await expect(total).toContainText('XIRR, a year+25.0%');
});

// 1,50,000 in all: of the fund 1,20,000, the bank 15,000, silver 10,000, and 5,000 of what nobody knows.
const SILVER = 'INF000X01BB1';
const UNKNOWN = 'INF000X01CC9';
const TWO = {
  securities: [
    {
      ...HOUSEHOLD.securities[0],
      contents: {
        date: '2026-11-30', mix: { large: 60, mid: 10, international: 15, debt: 5, cash: 10 },
        holdings: [[BANK, 'ICICI Bank Limited', 8], ['INE040A01034', 'HDFC Bank Limited', 7], ['US02079K3059', 'Alphabet Inc', 5],
          ...Array.from({ length: 30 }, (_, i) => [`INE${String(i).padStart(3, '0')}Z01010`, `Small company ${i + 1}`, 0.5])],
        sectors: { 'Financial Services': 30, 'Information Technology': 10 },
      },
    },
    { key: BANK, name: 'ICICI BANK LTD', symbol: 'ICICIBANK', yahoo: 'ICICIBANK.NS', quotes: { [yesterday]: 150 } },
    { key: SILVER, name: 'SAMPLE SILVER ETF', amfi: 'etf', quotes: { [yesterday]: 100 } },
    { key: UNKNOWN, name: 'SAMPLE FOCUSED FUND', amfi: 'fund', quotes: { [yesterday]: 50 }, compositionError: 'Advisorkhoj has no page for this fund' },
  ],
  sizes: { date: '2026-06-30', companies: { [BANK]: ['ICICI Bank Ltd', 'large'], INE040A01034: ['HDFC Bank Ltd', 'large'] } },
  statements: [
    { owner: 'Asha', date: monthAgo, opening: true, rows: { [FUND]: 1000, [BANK]: 100, [SILVER]: 100 } },
    { owner: 'Ravi', date: monthAgo, opening: true, rows: { [FUND]: 500, [UNKNOWN]: 100 } },
  ],
};
const allocationOf = (page) => ({
  summary: page.getByRole('region', { name: 'Allocation' }),
  buckets: page.getByRole('region', { name: 'Where the money is' }),
  companies: page.getByRole('region', { name: 'Top companies' }),
  sectors: page.getByRole('region', { name: 'Sectors' }),
  attention: page.getByRole('region', { name: 'Needs attention' }),
});
const fitsWidth = (page) => page.getByRole('main').evaluate((el) => el.scrollWidth <= el.clientWidth);

test('the allocation shows where the money is, of everyone and of one', async ({ page }) => {
  seedInvestments(TWO);
  await page.goto('/investments');
  await page.getByRole('tab', { name: 'Allocation' }).click();
  await expect(page).toHaveURL(/\?view=allocation$/);
  const { summary, buckets } = allocationOf(page);
  await expect(summary).toContainText('₹1,50,000');
  await expect(summary).toContainText('LargeMid66.0%₹99,000');
  await expect(summary).toContainText('International12.0%₹18,000');
  await expect(summary).toContainText('DebtCash12.0%₹18,000');
  await expect(summary).toContainText('Gold & silverSilver6.7%₹10,000');
  await expect(summary).toContainText('Unclassified3.3%₹5,000');
  await expect(summary.getByRole('img', { name: /^Large cap 58\.0%, Mid cap 8\.0%, International 12\.0%/ })).toBeVisible();
  await expect(summary).toContainText('Fund portfolios of 30 Nov 2026 · Stock sizes of 30 Jun 2026');

  await expect(buckets.getByRole('button')).toHaveCount(7);
  await expect(buckets).toContainText('Nothing in: Small cap, Gold, Other');
  await expect(buckets.getByRole('button', { name: /^Unclassified/ })).toContainText('Not known what it is made of');
  const large = buckets.getByRole('button', { name: /^Large cap/ });
  await expect(large).toContainText('₹87,00058.0%');
  await large.click();
  const from = buckets.getByRole('list', { name: 'Holdings in Large cap' }).getByRole('listitem');
  await expect(from).toHaveCount(2);
  await expect(from.nth(0)).toContainText('₹72,00082.8%');
  await expect(from.nth(1)).toContainText('ICICI Bank Ltd₹15,00017.2%');
  await large.click();
  await expect(from).toHaveCount(0);

  await page.getByRole('button', { name: 'Combined', exact: true }).click();
  await page.getByRole('option', { name: 'Ravi' }).click();
  await expect(page).toHaveURL(/view=allocation&owner=Ravi$/);
  await expect(summary).toContainText('₹45,000');
  await page.reload();
  await expect(summary).toContainText('₹45,000');
  await expect(summary).not.toContainText('Stock sizes');
  await page.getByRole('tab', { name: 'Holdings' }).click();
  await expect(page).toHaveURL(/\/investments\?owner=Ravi$/);
  await expect(page.getByRole('region', { name: 'Total' })).toContainText('₹45,000');
});

test('the companies are those in the funds and those held directly, with their sectors', async ({ page }) => {
  seedInvestments(TWO);
  await page.goto('/investments?view=allocation');
  const { companies, sectors } = allocationOf(page);
  const rows = companies.getByRole('row');
  await expect(rows).toHaveCount(11); // with the titles
  await expect(rows.nth(1)).toContainText('ICICI Bank Ltd₹15,000 held directly₹24,60016.4%');
  await expect(rows.nth(2)).toContainText('HDFC Bank Ltd₹8,4005.6%');
  await expect(rows.nth(3)).toContainText('Alphabet Inc₹6,0004.0%');
  await expect(companies).toContainText('33 companies');
  const more = companies.getByRole('button', { name: 'Show more' });
  await more.click();
  await expect(rows).toHaveCount(34);
  await expect(more).toHaveCount(0);

  await expect(sectors.getByRole('listitem')).toHaveCount(2);
  await expect(sectors.getByRole('listitem').nth(0)).toContainText('Financial Services₹36,00024.0%');
  await expect(sectors).toContainText('₹15,000 in stocks held directly is not here');
});

test('what a fund is made of is entered by hand, and taken back', async ({ page }) => {
  seedInvestments(TWO);
  await page.goto('/investments?view=allocation');
  const { summary, buckets, attention } = allocationOf(page);
  await expect(attention).toContainText('Advisorkhoj has no page for this fund');
  await attention.getByRole('button', { name: /^Enter what it is made of/ }).click();
  const save = attention.getByRole('button', { name: 'Save' });
  await attention.getByLabel('Mid cap %').fill('60');
  await expect(attention.getByRole('status')).toHaveText('Adds up to 60%, and must be 100%');
  await expect(save).toBeDisabled();
  await attention.getByLabel('Small cap %').fill('39.5');
  await attention.getByLabel('Cash %').fill('0.5');
  await save.click();
  await expect(attention).toHaveCount(0);
  await expect(buckets.getByRole('button', { name: /^Mid cap/ })).toContainText('₹15,00010.0%');
  await expect(buckets.getByRole('button', { name: /^Small cap/ })).toContainText('₹1,975');
  await expect(buckets.getByRole('button', { name: /^Unclassified/ })).toHaveCount(0);

  await summary.getByRole('button', { name: /^Take back what was entered for Sample Focused Fund/ }).click();
  await expect(buckets.getByRole('button', { name: /^Unclassified/ })).toBeVisible();
  await attention.getByRole('button', { name: /^Enter its Advisorkhoj name/ }).click();
  await attention.getByLabel(/^Advisorkhoj name of/).fill('a?b');
  await attention.getByRole('button', { name: 'Save' }).click();
  await expect(attention.getByText(/an Advisorkhoj name is that of a fund there/i)).toBeVisible();
  await attention.getByLabel(/^Advisorkhoj name of/).fill('Sample-Focused-Fund');
  await attention.getByRole('button', { name: 'Save' }).click();
  await expect(attention).toHaveCount(0);
});

test('without any contents the allocation asks for them, and says what did not come', async ({ page }) => {
  const [fund] = TWO.securities;
  const unread = { securities: [{ ...fund, contents: undefined }], statements: [{ owner: 'Asha', date: monthAgo, opening: true, rows: { [FUND]: 1000 } }] };
  const error = 'Advisorkhoj, which tells what funds hold, did not answer';
  const failed = [{ security: FUND, symbol: '', source: 'advisorkhoj', error }];
  seedInvestments(unread);
  await page.goto('/investments?view=allocation');
  await expect(page.getByText('It is not known yet what your holdings are made of')).toBeVisible();

  const answers = [
    [{ ...unread, securities: [{ ...unread.securities[0], compositionError: error }] }, { outcome: 'failed', read: 0, failed }],
    [{ ...unread, securities: [fund], sizes: TWO.sizes, lastRefresh: { at: `${yesterday}T23:00:00+05:30`, outcome: 'partial', priced: 1, failed: [{ security: '', symbol: '', source: 'amfi_sizes', error: 'AMFI did not answer' }] } },
      { outcome: 'ok', read: 1, failed: [] }],
  ];
  await page.route('**/api/investments/allocation/refresh', async (route) => {
    const [seeds, answer] = answers.shift();
    clearInvestments();
    seedInvestments(seeds);
    await new Promise((resolve) => { setTimeout(resolve, 300); });
    await route.fulfill({ json: { at: new Date().toISOString(), ...answer } });
  });
  await page.getByRole('button', { name: 'Refresh allocation' }).click();
  await expect(page.getByRole('button', { name: 'Refreshing…' })).toBeVisible();
  await expect(page.getByText(`Nothing came, so what was known stays. ${error}.`)).toBeVisible();
  const { summary, attention } = allocationOf(page);
  await expect(attention).toContainText(error);
  await page.getByRole('button', { name: 'Refresh allocation' }).click();
  await expect(page.getByText('Allocation refreshed')).toBeVisible();
  await expect(summary).toContainText('₹80,000');
  await expect(attention).toContainText('The last refresh of the allocation did not get everything');
  await expect(attention).toContainText('AMFI did not answer');
});

test('hidden amounts stay hidden in the allocation, its shares do not', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hideAmounts', '1'));
  seedInvestments(TWO);
  await page.goto('/investments?view=allocation');
  const { summary, buckets, sectors } = allocationOf(page);
  await buckets.getByRole('button', { name: /^Large cap/ }).click();
  await expect(summary).toContainText('66.0%');
  await expect(buckets).toContainText('82.8%');
  await expect(sectors).toContainText('24.0%');
  await expect(page.getByText(/[₹$]\s*\d/)).toHaveCount(0);
  await expect(page.locator('[title*="₹1"], [title*="₹8"]')).toHaveCount(0);
});

test('on a phone the allocation fits', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  seedInvestments(TWO);
  await page.goto('/investments?view=allocation');
  const { summary, buckets, attention } = allocationOf(page);
  await expect(summary).toContainText('₹1,50,000');
  await buckets.getByRole('button', { name: /^Large cap/ }).click();
  await attention.getByRole('button', { name: /^Enter what it is made of/ }).click();
  expect(await fitsWidth(page)).toBe(true);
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
  const row = page.getByRole('region', { name: 'Stocks & ETFs' }).getByRole('row').filter({ hasText: 'ICICI Bank Ltd' });
  await expect(row).toContainText('No price yet');

  // The refresh of the server, without its sources.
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
  await expect(total).toContainText('1 holding without a value');
  const row = page.getByRole('region', { name: 'Stocks & ETFs' }).getByRole('row').filter({ hasText: 'GOI SGB 2031' });
  await expect(row.getByText('No price', { exact: true })).toBeVisible();
  await expect(block).toHaveCount(0);
});

test('a gold bond gets its NSE symbol, not one of Yahoo', async ({ page }) => {
  seedInvestments({
    ...HOUSEHOLD,
    securities: [...HOUSEHOLD.securities.filter((s) => s.key !== BANK), { key: GOLD_BOND, name: 'GOI SGB 2031' }],
    statements: [{ owner: 'Asha', date: monthAgo, opening: true, rows: { [FUND]: 1000, [GOLD_BOND]: 8 } }],
  });
  await page.goto('/investments');
  const block = page.getByRole('region', { name: 'Needs attention' });
  const symbol = block.getByLabel('NSE symbol of GOI SGB 2031');
  await symbol.fill('sgb.de31');
  await block.getByRole('button', { name: 'Save' }).click();
  await expect(block.getByText(/NSE symbol is like SGBDE31III/)).toBeVisible();
  await symbol.fill('sgbde31iii');
  await block.getByRole('button', { name: 'Save' }).click();
  await expect(block).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Stocks & ETFs' })).toContainText('SGBDE31III');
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
  const bank = page.getByRole('region', { name: 'Stocks & ETFs' }).getByRole('row').filter({ hasText: 'ICICI Bank Ltd' });
  await expect(bank).toContainText('15');

  await buttons.click();
  await expect(page.getByText(/^The mail could not be read again\. It is written in a form/)).toBeVisible();
  await expect(block.getByText('An old reason')).toHaveCount(0);
  await expect(block.getByText('It is written in a form that the tracker does not know', { exact: true })).toBeVisible();
});
