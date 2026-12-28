import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createMockApi } from '../../test/helpers';

// jsdom has none; the chart asks for its own width with it.
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

let mockApi;
vi.mock('../../api/client', () => ({
  default: new Proxy({}, { get(_, prop) { return mockApi[prop]; } }),
}));

import { DataProvider } from '../../context/DataContext';
import NetWorthReport from './NetWorthReport';

const point = (month, value) => ({ month, assets: value, liabilities: 0, receivables: 0, net_worth: value });

async function show(marketValueFrom) {
  mockApi = createMockApi({
    getNetWorthHistory: vi.fn().mockResolvedValue({
      data: [point('2026-09', 100), point('2026-10', 150), point('2026-11', 160)], market_value_from: marketValueFrom,
    }),
  });
  render(<DataProvider><NetWorthReport /></DataProvider>);
  await screen.findByText('Net worth now');
}

describe('NetWorthReport', () => {
  it('says from which day investments count at market value', async () => {
    await show('2026-10-31');
    expect(screen.getByText('Investments at market value from 31 Oct 2026; before that, at money put in.')).toBeInTheDocument();
  });

  it.each([[null], ['2026-09-12'], ['2025-12-31']])('says nothing when no step is shown (%s)', async (from) => {
    await show(from);
    expect(screen.queryByText(/at market value from/)).not.toBeInTheDocument();
  });
});
