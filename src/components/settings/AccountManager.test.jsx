import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AccountManager from './AccountManager';
import {
  MOCK_ACCOUNT_TYPES,
  MOCK_ACCOUNTS,
  MOCK_BOOTSTRAP,
  createMockApi,
} from '../../test/helpers';

// ---------------------------------------------------------------------------
// Mock modules
// ---------------------------------------------------------------------------

let mockApi;

vi.mock('../../api/client', () => ({
  default: new Proxy({}, { get(_, prop) { return mockApi[prop]; } }),
}));

vi.mock('../../hooks/useOwners', () => ({
  useOwners: () => ({ owners: ['Alice', 'Bob'] }),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// We need to wrap AccountManager in a DataProvider since it uses useData
import { DataProvider } from '../../context/DataContext';

function renderAccountManager() {
  return render(
    <DataProvider>
      <AccountManager />
    </DataProvider>
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('AccountManager', () => {
  beforeEach(() => {
    mockApi = createMockApi();
  });

  it('renders without crashing when accountTypes is an array', async () => {
    renderAccountManager();

    await waitFor(() => {
      expect(screen.getByText('Add Account')).toBeInTheDocument();
    });
  });

  it('renders without crashing when there are no account types', async () => {
    mockApi = createMockApi({
      getBootstrapData: vi.fn().mockResolvedValue({ ...MOCK_BOOTSTRAP, account_types: [] }),
    });

    renderAccountManager();

    await waitFor(() => {
      expect(screen.getByText('Add Account')).toBeInTheDocument();
    });
  });

  it('does not crash when loading fails', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    mockApi = createMockApi({
      getBootstrapData: vi.fn().mockRejectedValue(new Error('fail')),
    });

    renderAccountManager();

    await waitFor(() => {
      expect(screen.getByText('Add Account')).toBeInTheDocument();
    });

    consoleSpy.mockRestore();
  });

  it('displays existing accounts', async () => {
    renderAccountManager();

    await waitFor(() => {
      expect(screen.getByText('HDFC Savings')).toBeInTheDocument();
      expect(screen.getByText('ICICI Credit')).toBeInTheDocument();
    });
  });

  it('shows "No accounts yet" when there are no accounts in a group', async () => {
    mockApi = createMockApi({
      getBootstrapData: vi.fn().mockResolvedValue({ ...MOCK_BOOTSTRAP, accounts: [] }),
    });

    renderAccountManager();

    await waitFor(() => {
      // Each type group card shows its own empty state
      const emptyMessages = screen.getAllByText('No accounts yet.');
      expect(emptyMessages.length).toBeGreaterThanOrEqual(1);
    });
  });

  it('shows validation error when adding account with empty name', async () => {
    const user = userEvent.setup();
    renderAccountManager();

    await waitFor(() => {
      expect(screen.getByText('Add Account')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /^add$/i }));

    expect(screen.getByText('Name is required.')).toBeInTheDocument();
    expect(mockApi.createAccount).not.toHaveBeenCalled();
  });

  describe('Value from Investments', () => {
    const refused = 'another active account of this owner is already valued by investments';
    const refuse = () => vi.fn().mockRejectedValue(
      Object.assign(new Error(refused), { status: 400, fields: { valued_by_investments: refused } }),
    );
    const theSwitch = () => screen.getByRole('switch', { name: 'Value from Investments' });

    it('is sent with a new asset account and its owner, and is not there for a liability', async () => {
      const user = userEvent.setup();
      renderAccountManager();
      await user.type(await screen.findByPlaceholderText('Account name'), 'Broker');
      expect(screen.getByText(/at the value of the shared gold/)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'No owner' }));
      await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'Alice' }));
      expect(screen.getByText(/what Alice’s investments are worth today/)).toBeInTheDocument();
      await user.click(theSwitch());
      await user.click(screen.getByRole('button', { name: 'Add' }));
      expect(mockApi.createAccount).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Broker', owner: 'Alice', valued_by_investments: true }),
      );

      await user.click(screen.getByRole('button', { name: 'Asset' }));
      await user.click(screen.getByRole('option', { name: 'Liability' }));
      expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    });

    it('is changed in the edit form of an asset account', async () => {
      const user = userEvent.setup();
      renderAccountManager();
      const [asset, liability] = await screen.findAllByRole('button', { name: 'Edit' });
      await user.click(liability);
      expect(screen.getAllByRole('switch')).toHaveLength(1); // of the form for a new account
      await user.click(asset);
      const edited = screen.getAllByRole('switch')[1];
      expect(edited).not.toBeChecked();
      await user.click(edited);
      await user.click(screen.getAllByRole('button', { name: 'Save' })[0]);
      expect(mockApi.updateAccount).toHaveBeenCalledWith(1, { valued_by_investments: true });
    });

    it('shows why the server refused it, and keeps the form open', async () => {
      const user = userEvent.setup();
      mockApi = createMockApi({ updateAccount: refuse(), createAccount: refuse() });
      renderAccountManager();
      await user.type(await screen.findByPlaceholderText('Account name'), 'Broker');
      await user.click(theSwitch());
      await user.click(screen.getByRole('button', { name: 'Add' }));
      expect(await screen.findByText(refused)).toBeInTheDocument();
      expect(screen.getByPlaceholderText('Account name')).toHaveValue('Broker');

      await user.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
      await user.click(screen.getAllByRole('switch')[1]);
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(screen.getAllByText(refused)).toHaveLength(2));
      expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    });
  });
});
