import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { DataProvider, useData } from './DataContext';
import {
  MOCK_BOOTSTRAP,
  MOCK_ACCOUNT_TYPES,
  createMockApi,
} from '../test/helpers';

// ---------------------------------------------------------------------------
// Mock the api module
// ---------------------------------------------------------------------------

let mockApi;

vi.mock('../api/client', () => {
  return {
    default: new Proxy(
      {},
      {
        get(_, prop) {
          // `mockApi` is reassigned per-test; the proxy always reads the live reference.
          return mockApi[prop];
        },
      }
    ),
  };
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function wrapper({ children }) {
  return <DataProvider>{children}</DataProvider>;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('DataContext', () => {
  beforeEach(() => {
    mockApi = createMockApi();
  });

  // -----------------------------------------------------------------------
  // Initial loading
  // -----------------------------------------------------------------------

  it('loads bootstrap data and receivables on mount', async () => {
    mockApi = createMockApi({
      getReceivables: vi.fn().mockResolvedValue([
        { id: 7, transaction_id: 3, person_name: 'Asha', amount: '600.00', kind: 'split', label: 'Dinner' },
      ]),
    });
    const { result } = renderHook(() => useData(), { wrapper });

    // Initially loading
    expect(result.current.isLoading).toBe(true);

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.accounts).toHaveLength(MOCK_BOOTSTRAP.accounts.length);
    expect(result.current.accounts[0].name).toBe('HDFC Savings');
    expect(result.current.accounts[0].type).toBe('asset');
    expect(result.current.accounts[0].type_id).toBe(1);
    expect(result.current.categories).toEqual(MOCK_BOOTSTRAP.categories);
    expect(result.current.accountTypes).toEqual(MOCK_ACCOUNT_TYPES);
    expect(mockApi.getBootstrapData).toHaveBeenCalledTimes(1);
    expect(mockApi.getReceivables).toHaveBeenCalledTimes(1);
    // Money becomes a Decimal at the boundary.
    expect(result.current.receivables[0].amount.toString()).toBe('600');
    expect(result.current.receivables[0].transaction_id).toBe(3);
  });

  // Bug fix: applyRawData built the SET_DATA payload explicitly and silently
  // dropped closed_through, so lock checks always compared against null.
  it('exposes closed_through from the bootstrap payload', async () => {
    mockApi = createMockApi({
      getBootstrapData: vi.fn().mockResolvedValue({
        ...MOCK_BOOTSTRAP,
        closed_through: '2026-06-30',
      }),
    });
    const { result } = renderHook(() => useData(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.closed_through).toBe('2026-06-30');
  });

  it('closed_through defaults to null when books were never closed', async () => {
    const { result } = renderHook(() => useData(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.closed_through).toBeNull();
  });

  // -----------------------------------------------------------------------
  // accountTypes stays an array even when loadData runs
  // (Bug fix: SET_DATA was overwriting accountTypes with undefined)
  // -----------------------------------------------------------------------

  it('preserves accountTypes when SET_DATA runs', async () => {
    const { result } = renderHook(() => useData(), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // accountTypes should be an array, not undefined
    expect(Array.isArray(result.current.accountTypes)).toBe(true);
    expect(result.current.accountTypes).toEqual(MOCK_ACCOUNT_TYPES);
  });

  // -----------------------------------------------------------------------
  // loadData failure sets error state
  // -----------------------------------------------------------------------

  it('sets error state when the receivables fail to load', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockApi = createMockApi({
      getReceivables: vi.fn().mockRejectedValue(new Error('Server down')),
    });
    const { result } = renderHook(() => useData(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBe('Server down');
    consoleSpy.mockRestore();
  });

  it('sets error state when loadData fails', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    mockApi = createMockApi({
      getBootstrapData: vi.fn().mockRejectedValue(new Error('Server down')),
    });

    const { result } = renderHook(() => useData(), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.error).toBe('Server down');

    consoleSpy.mockRestore();
  });

  // -----------------------------------------------------------------------
  // Account CRUD
  // -----------------------------------------------------------------------

  it('adds an account', async () => {
    const { result } = renderHook(() => useData(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.addAccount({ name: 'New', type_id: 1, sub_type_id: 1 });
    });

    expect(mockApi.createAccount).toHaveBeenCalledWith({ name: 'New', type_id: 1, sub_type_id: 1 });
    expect(result.current.accounts.at(-1).type).toBe('asset');
    expect(result.current.accounts).toHaveLength(MOCK_BOOTSTRAP.accounts.length + 1);
  });

  it('updates an account', async () => {
    const { result } = renderHook(() => useData(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.updateAccount(1, { name: 'Renamed' });
    });

    expect(mockApi.updateAccount).toHaveBeenCalledWith(1, { name: 'Renamed' });
  });

  // -----------------------------------------------------------------------
  // Category CRUD
  // -----------------------------------------------------------------------

  it('adds a category', async () => {
    const { result } = renderHook(() => useData(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.addCategory({ name: 'Travel', type: 'expense' });
    });

    expect(mockApi.createCategory).toHaveBeenCalledWith({ name: 'Travel', type: 'expense' });
    expect(result.current.categories).toHaveLength(MOCK_BOOTSTRAP.categories.length + 1);
  });

  it('deletes a category surgically and re-parents its children', async () => {
    mockApi = createMockApi({
      getBootstrapData: vi.fn().mockResolvedValue({
        ...MOCK_BOOTSTRAP,
        categories: [
          ...MOCK_BOOTSTRAP.categories,
          { id: 3, name: 'Dining Out', type: 'expense', role: '', parent_id: 1, parent_name: 'Food' },
        ],
      }),
    });
    const { result } = renderHook(() => useData(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    const beforeCount = result.current.categories.length;

    await act(async () => {
      await result.current.deleteCategory(1);
    });

    expect(mockApi.deleteCategory).toHaveBeenCalledWith(1);
    // No full reload — surgical only
    expect(mockApi.getBootstrapData).toHaveBeenCalledTimes(1);
    expect(result.current.categories.find((c) => c.id === 1)).toBeUndefined();
    expect(result.current.categories).toHaveLength(beforeCount - 1);
    // Its children become top-level locally, as on the server.
    expect(result.current.categories.find((c) => c.id === 3).parent_id).toBeNull();
  });

  // -----------------------------------------------------------------------
  // Account Type CRUD
  // -----------------------------------------------------------------------

  it('adds an account type and reloads', async () => {
    const { result } = renderHook(() => useData(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.addAccountType({ name: 'equity', label: 'Equity' });
    });

    expect(mockApi.createAccountType).toHaveBeenCalledWith({ name: 'equity', label: 'Equity' });
    // Account types come with bootstrap, so it reloads.
    expect(mockApi.getBootstrapData).toHaveBeenCalledTimes(2); // initial + reload
  });

  it('deletes an account type and reloads', async () => {
    const { result } = renderHook(() => useData(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.deleteAccountType(1);
    });

    expect(mockApi.deleteAccountType).toHaveBeenCalledWith(1);
    expect(mockApi.getBootstrapData).toHaveBeenCalledTimes(2);
  });

  // -----------------------------------------------------------------------
  // Account Sub-Type CRUD
  // -----------------------------------------------------------------------

  it('adds an account sub-type and reloads', async () => {
    const { result } = renderHook(() => useData(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.addAccountSubType({ name: 'wallet', label: 'Wallet', account_type_id: 1 });
    });

    expect(mockApi.createAccountSubType).toHaveBeenCalledWith({ name: 'wallet', label: 'Wallet', account_type_id: 1 });
    expect(mockApi.getBootstrapData).toHaveBeenCalledTimes(2);
  });

  // -----------------------------------------------------------------------
  // Transaction CRUD
  // -----------------------------------------------------------------------

  it('adds a transaction and invalidates (bumps version + refreshes bootstrap)', async () => {
    mockApi.createTransaction.mockResolvedValue({ id: 10, type: 'expense' });

    const { result } = renderHook(() => useData(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    const beforeVersion = result.current.dataVersion;

    await act(async () => {
      await result.current.addTransaction({ amount: 100 });
    });

    expect(mockApi.createTransaction).toHaveBeenCalledWith({ amount: 100 });
    // Transactions are no longer held in memory; the mutation bumps dataVersion
    // (so server-backed hooks refetch) and reloads the bootstrap data.
    expect(result.current.dataVersion).toBe(beforeVersion + 1);
    expect(mockApi.getBootstrapData).toHaveBeenCalledTimes(2);
  });

  it('deletes a transaction and invalidates', async () => {
    const { result } = renderHook(() => useData(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    const beforeVersion = result.current.dataVersion;

    await act(async () => {
      await result.current.deleteTransaction(1);
    });

    expect(mockApi.deleteTransaction).toHaveBeenCalledWith(1);
    expect(result.current.dataVersion).toBe(beforeVersion + 1);
    expect(mockApi.getBootstrapData).toHaveBeenCalledTimes(2);
  });

  // -----------------------------------------------------------------------
  // Settings
  // -----------------------------------------------------------------------

  it('updates settings optimistically', async () => {
    const { result } = renderHook(() => useData(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => {
      result.current.updateSettings('theme', 'dark');
    });

    // Optimistic update — should be immediate
    expect(result.current.settings.theme).toBe('dark');
    expect(mockApi.updateSetting).toHaveBeenCalledWith('theme', 'dark');
  });

  // -----------------------------------------------------------------------
  // useData outside provider
  // -----------------------------------------------------------------------

  it('throws when useData is used outside DataProvider', () => {
    // Suppress console.error from React for the expected error
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => {
      renderHook(() => useData());
    }).toThrow('useData must be used inside a <DataProvider>');

    consoleSpy.mockRestore();
  });
});
