import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MOCK_ACCOUNTS, MOCK_BOOTSTRAP, createMockApi } from '../../test/helpers';

let mockApi;
vi.mock('../../api/client', () => ({
  default: new Proxy({}, { get(_, prop) { return mockApi[prop]; } }),
}));

import { DataProvider } from '../../context/DataContext';
import { ToastProvider } from '../../context/ToastContext';
import BookCloseManager from './BookCloseManager';

function show(isValued) {
  mockApi = createMockApi({
    getBootstrapData: vi.fn().mockResolvedValue({
      ...MOCK_BOOTSTRAP, accounts: [{ ...MOCK_ACCOUNTS[0], valued_by_investments: isValued }],
    }),
    getBookCloses: vi.fn().mockResolvedValue([
      { id: 1, closed_through: '2026-11-30', created_at: '2026-12-02T10:00:00+05:30', net_worth: '5000.00', notes: '', verified: true },
    ]),
  });
  render(<ToastProvider><DataProvider><BookCloseManager /></DataProvider></ToastProvider>);
}

describe('BookCloseManager', () => {
  it('says that net worth is at book value once an account is valued by investments', async () => {
    show(true);
    expect(await screen.findByText(/Net worth ₹5,000\.00 at book value · closed/)).toBeInTheDocument();
  });

  it('says nothing of it otherwise', async () => {
    show(false);
    expect(await screen.findByText(/Net worth ₹5,000\.00 · closed/)).toBeInTheDocument();
  });
});
