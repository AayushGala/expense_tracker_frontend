import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from 'react';
import api from '../api/client';
import { D } from '../utils/money';
import { readCachedData, writeCachedData } from '../utils/dataCache';

const initialState = {
  accounts: [],
  categories: [],
  // transactions/entries are no longer held in memory — they're server-paginated
  // and aggregated.
  receivables: [],
  accountTypes: [],
  settings: {},
  // Date (YYYY-MM-DD) through which the books are closed; transactions at or
  // before it are read-only. Arrives via the bootstrap payload.
  closed_through: null,
  isLoading: true,
  error: null,
  // Bumped after every transaction mutation so server-backed hooks (list,
  // balances, reports, summary) refetch.
  dataVersion: 0,
  // Accounts made here that the Accounts page has not shown yet.
  addedAccountIds: [],
};

const SET_DATA            = 'SET_DATA';
const SET_LOADING         = 'SET_LOADING';
const SET_ERROR           = 'SET_ERROR';
const BUMP_VERSION        = 'BUMP_VERSION';
const ADD_ACCOUNT         = 'ADD_ACCOUNT';
const ACCOUNTS_SHOWN      = 'ACCOUNTS_SHOWN';
const UPDATE_ACCOUNT      = 'UPDATE_ACCOUNT';
const DELETE_ACCOUNT      = 'DELETE_ACCOUNT';
const ADD_CATEGORY        = 'ADD_CATEGORY';
const UPDATE_CATEGORY     = 'UPDATE_CATEGORY';
const DELETE_CATEGORY     = 'DELETE_CATEGORY';
const SET_SETTINGS        = 'SET_SETTINGS';

function dataReducer(state, action) {
  switch (action.type) {
    case SET_DATA: {
      return {
        ...state,
        ...action.payload,
        isLoading: false,
        error: null,
      };
    }

    case SET_LOADING:
      return { ...state, isLoading: action.payload };

    case SET_ERROR:
      return { ...state, error: action.payload, isLoading: false };

    case BUMP_VERSION:
      return { ...state, dataVersion: state.dataVersion + 1 };

    // --- Accounts ---

    case ADD_ACCOUNT:
      return {
        ...state,
        accounts: [...state.accounts, action.payload],
        addedAccountIds: [...state.addedAccountIds, action.payload.id],
      };

    case ACCOUNTS_SHOWN:
      return { ...state, addedAccountIds: [] };

    case UPDATE_ACCOUNT: {
      const { id, data } = action.payload;
      return {
        ...state,
        accounts: state.accounts.map((a) => (a.id === id ? { ...a, ...data } : a)),
      };
    }

    case DELETE_ACCOUNT:
      return {
        ...state,
        accounts: state.accounts.filter((a) => a.id !== action.payload),
      };

    // --- Categories ---

    case ADD_CATEGORY:
      return { ...state, categories: [...state.categories, action.payload] };

    case UPDATE_CATEGORY: {
      const { id, data } = action.payload;
      return {
        ...state,
        categories: state.categories.map((c) => (c.id === id ? { ...c, ...data } : c)),
      };
    }

    case DELETE_CATEGORY: {
      // The server makes a deleted category's children top-level; mirror that
      // so the tree doesn't show orphans before the next refetch.
      const deletedId = action.payload;
      return {
        ...state,
        categories: state.categories
          .filter((c) => c.id !== deletedId)
          .map((c) => (c.parent_id === deletedId ? { ...c, parent_id: null, parent_name: '' } : c)),
      };
    }

    // --- Settings ---

    case SET_SETTINGS: {
      const { key, value } = action.payload;
      return {
        ...state,
        settings: { ...state.settings, [key]: value },
      };
    }

    default:
      return state;
  }
}

// API → frontend transforms. Amounts arrive as exact decimal strings and
// become Decimals here so downstream arithmetic doesn't suffer float drift.
function transformReceivable(r) {
  return { ...r, amount: D(r.amount) };
}

const DataContext = createContext(null);

export function DataProvider({ children }) {
  const [state, dispatch] = useReducer(dataReducer, initialState);

  const initialLoadDone = useRef(false);

  // Turns a raw payload ({...bootstrap, receivables}, strings, no Decimals)
  // into reducer state. Shared by the network path and the IndexedDB
  // rehydrate path so both go through the exact same transforms.
  const applyRawData = useCallback((data) => {
    dispatch({
      type: SET_DATA,
      payload: {
        accountTypes: data.account_types ?? [],
        accounts: data.accounts ?? [],
        categories: data.categories ?? [],
        receivables: (data.receivables ?? []).map(transformReceivable),
        settings: data.settings ?? {},
        closed_through: data.closed_through || null,
      },
    });
  }, []);

  const loadData = useCallback(async () => {
    // Only block the UI on the very first load; refetches stay silent.
    if (!initialLoadDone.current) {
      dispatch({ type: SET_LOADING, payload: true });
    }
    try {
      const [bootstrap, receivables] = await Promise.all([api.getBootstrapData(), api.getReceivables()]);
      const data = { ...bootstrap, receivables };
      applyRawData(data);        // transforms (strings -> Decimal) happen here
      writeCachedData(data);     // cache the (now small) payload for instant rehydrate
      initialLoadDone.current = true;
    } catch (err) {
      console.error('DataContext: loadData failed', err);
      dispatch({ type: SET_ERROR, payload: err.message ?? String(err) });
    }
  }, [applyRawData]);


  // After any transaction mutation, bump dataVersion (so the server-backed
  // list/balances/reports/summary refetch) and reload the bootstrap data (so
  // the in-context receivables reflect split/reimbursement changes).
  const invalidate = useCallback(() => {
    dispatch({ type: BUMP_VERSION });
    loadData();
  }, [loadData]);

  const addTransaction = useCallback(async (transactionData) => {
    const result = await api.createTransaction(transactionData);
    invalidate();
    return result;
  }, [invalidate]);

  const updateTransaction = useCallback(async (id, transactionData) => {
    const result = await api.updateTransaction(id, transactionData);
    invalidate();
    return result;
  }, [invalidate]);

  const deleteTransaction = useCallback(async (id) => {
    await api.deleteTransaction(id);
    invalidate();
  }, [invalidate]);

  // Confirms a message server-side (creates a transaction, links the message
  // to it). SMSPage handles its own list refresh via the onSuccess callback.
  const confirmSMS = useCallback(async (messageId, payload) => {
    const result = await api.confirmMessage(messageId, payload);
    invalidate();
    return result;
  }, [invalidate]);

  const addAccount = useCallback(async (accountData) => {
    const result = await api.createAccount(accountData);
    dispatch({ type: ADD_ACCOUNT, payload: result });
    return result;
  }, []);

  const markAccountsShown = useCallback(() => dispatch({ type: ACCOUNTS_SHOWN }), []);

  const updateAccount = useCallback(async (id, data) => {
    const result = await api.updateAccount(id, data);
    dispatch({ type: UPDATE_ACCOUNT, payload: { id, data: result } });
    return result;
  }, []);

  const deleteAccount = useCallback(async (id) => {
    await api.deleteAccount(id);
    dispatch({ type: DELETE_ACCOUNT, payload: id });
  }, []);

  const addCategory = useCallback(async (categoryData) => {
    const result = await api.createCategory(categoryData);
    dispatch({ type: ADD_CATEGORY, payload: result });
    return result;
  }, []);

  const updateCategory = useCallback(async (id, data) => {
    const result = await api.updateCategory(id, data);
    dispatch({ type: UPDATE_CATEGORY, payload: { id, data: result } });
    return result;
  }, []);

  const deleteCategory = useCallback(async (id) => {
    await api.deleteCategory(id);
    // The server refuses (409) while transactions use the category.
    dispatch({ type: DELETE_CATEGORY, payload: id });
  }, []);

  // Account types arrive with bootstrap; after changing one, reload it.
  const loadAccountTypes = loadData;

  const addAccountType = useCallback(async (data) => {
    await api.createAccountType(data);
    await loadAccountTypes();
  }, [loadAccountTypes]);

  const updateAccountType = useCallback(async (id, data) => {
    await api.updateAccountType(id, data);
    await loadAccountTypes();
  }, [loadAccountTypes]);

  const deleteAccountType = useCallback(async (id) => {
    await api.deleteAccountType(id);
    await loadAccountTypes();
  }, [loadAccountTypes]);

  const addAccountSubType = useCallback(async (data) => {
    await api.createAccountSubType(data);
    await loadAccountTypes();
  }, [loadAccountTypes]);

  const updateAccountSubType = useCallback(async (id, data) => {
    await api.updateAccountSubType(id, data);
    await loadAccountTypes();
  }, [loadAccountTypes]);

  const deleteAccountSubType = useCallback(async (id) => {
    await api.deleteAccountSubType(id);
    await loadAccountTypes();
  }, [loadAccountTypes]);

  // Mount: rehydrate from the IndexedDB cache first so a discarded-tab reload
  // paints the last-seen data immediately (no spinner, no blocking network),
  // then revalidate over the network in the background. Stale-while-revalidate.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const cached = await readCachedData();
      if (!cancelled && cached && !initialLoadDone.current) {
        applyRawData(cached);            // isLoading -> false immediately
        initialLoadDone.current = true;  // makes the background loadData() silent
      }
      if (!cancelled) loadData();  // background revalidate
    })();
    return () => { cancelled = true; };
  }, [loadData, applyRawData]);

  // ---------------------------------------------------------------------------
  // Settings
  // ---------------------------------------------------------------------------

  const updateSettings = useCallback(async (key, value) => {
    dispatch({ type: SET_SETTINGS, payload: { key, value } });
    try {
      await api.updateSetting(key, value);
    } catch (err) {
      console.error('DataContext: updateSettings failed', err);
      await loadData();
    }
  }, [loadData]);

  const value = useMemo(() => ({
    ...state,
    loadData,
    invalidate,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    addAccount,
    markAccountsShown,
    updateAccount,
    deleteAccount,
    addCategory,
    updateCategory,
    deleteCategory,
    confirmSMS,
    addAccountType,
    updateAccountType,
    deleteAccountType,
    addAccountSubType,
    updateAccountSubType,
    deleteAccountSubType,
    updateSettings,
  }), [
    state, loadData, invalidate,
    addTransaction, updateTransaction, deleteTransaction,
    addAccount, markAccountsShown, updateAccount, deleteAccount,
    addCategory, updateCategory, deleteCategory,
    confirmSMS,
    addAccountType, updateAccountType, deleteAccountType,
    addAccountSubType, updateAccountSubType, deleteAccountSubType,
    updateSettings,
  ]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  const ctx = useContext(DataContext);
  if (ctx === null) {
    throw new Error('useData must be used inside a <DataProvider>');
  }
  return ctx;
}
