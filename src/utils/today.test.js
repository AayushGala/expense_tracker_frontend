import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { currentMonthKey } from '../components/reports/insightsUi';
import { makeInitialState } from '../components/transactions/transactionFormReducer';
import { lastMonthEnd } from './bookClose';
import { daysToGo } from './budgets';
import { getFinancialYearRange, getThisMonthRange } from './datePresets';
import { formatDate } from './formatters';
import { daysHeld } from './investments';
import { momentLabel } from './orders';
import { windowDateFrom } from './smsReview';
import { dayInIndia, inIndia, todayInIndia } from './today';
import { csvTimestamp } from './transactionCsv';

// These hold in every zone that the tests run in. At 00:30 in India it is still
// the day before in UTC; at 23:30 it is not another day yet.
const clockAt = (moment) => vi.setSystemTime(new Date(moment));

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('at 00:30 on 1 January in India', () => {
  beforeEach(() => clockAt('2027-01-01T00:30:00+05:30'));

  it('today is the new day', () => {
    expect(todayInIndia()).toBe('2027-01-01');
    expect(inIndia().getHours()).toBe(0);
    expect(inIndia().getMinutes()).toBe(30);
  });

  it('a new transaction is of today', () => {
    expect(makeInitialState().values.date).toBe('2027-01-01');
  });

  it('it is the new month', () => {
    expect(currentMonthKey()).toBe('2027-01');
    expect(getThisMonthRange()).toEqual({ dateFrom: '2027-01-01', dateTo: '2027-01-31' });
    expect(getFinancialYearRange().dateFrom).toBe('2026-04-01');
    expect(lastMonthEnd()).toBe('2026-12-31');
    expect(daysToGo()).toBe('30 days to go');
  });

  it('days are counted from today', () => {
    expect(windowDateFrom('1')).toBe('2027-01-01');
    expect(daysHeld('2026-12-31')).toBe(1);
    expect(csvTimestamp()).toBe('2027-01-01T00-30-00');
  });
});

describe('at 23:30 on 31 December in India', () => {
  beforeEach(() => clockAt('2026-12-31T23:30:00+05:30'));

  it('today is still the old day', () => {
    expect(todayInIndia()).toBe('2026-12-31');
    expect(makeInitialState().values.date).toBe('2026-12-31');
    expect(currentMonthKey()).toBe('2026-12');
    expect(getThisMonthRange().dateTo).toBe('2026-12-31');
    expect(lastMonthEnd()).toBe('2026-11-30');
    expect(daysToGo()).toBe('Last day');
    expect(windowDateFrom('1')).toBe('2026-12-31');
  });
});

describe('a moment from the server', () => {
  it('has its day and time in India', () => {
    clockAt('2027-01-01T09:00:00+05:30');
    expect(dayInIndia('2026-12-31T19:00:00Z')).toBe('2027-01-01');
    expect(momentLabel('2026-12-31T19:00:00Z')).toBe('Today 00:30');
    expect(momentLabel('2026-12-31T18:00:00Z')).toBe('31 Dec 23:30');
    expect(formatDate('2026-12-31T19:00:00Z')).toBe('01 Jan 2027');
    expect(formatDate('2026-12-31')).toBe('31 Dec 2026');
  });
});
