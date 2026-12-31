import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { useOwners } from '../../hooks/useOwners';
import { useApiResource } from '../../hooks/useApiResource';
import api from '../../api/client';
import LoadingSpinner from '../common/LoadingSpinner';
import TypeSelector from './TypeSelector';
import ExpenseForm from './ExpenseForm';
import IncomeForm from './IncomeForm';
import TransferForm from './TransferForm';
import BillPaymentForm from './BillPaymentForm';
import InvestmentForm from './InvestmentForm';
import SplitExpenseForm from './SplitExpenseForm';
import ReimbursementForm from './ReimbursementForm';
import Card from '../common/Card';
import {
  transactionFormReducer,
  makeInitialState,
  TRANSACTION_TYPES,
} from './transactionFormReducer';
import { isDateClosed } from '../../utils/bookClose';
import { makePersonId } from './PeopleList';
import { joinTags, splitTags } from '../../utils/tags';
import { takesOrder } from '../../utils/orders';
import { todayInIndia } from '../../utils/today';
import TransactionOrder from '../orders/TransactionOrder';

const PREDEFINED_BENEFICIARIES = ['self', 'family'];

// The form keeps tags as comma-separated text.
function normalizeDetail(detail) {
  if (!detail) return null;
  return { ...detail, tags: joinTags(detail.tags) };
}

// What the API takes: tags as a list; the owner is never sent (the server
// derives it from the accounts).
function toApiPayload(data) {
  const { owner: _owner, ...rest } = data;
  return 'tags' in rest ? { ...rest, tags: splitTags(rest.tags) } : rest;
}

// Transaction rows hold type/date/notes only; amounts and account refs live
// in the entries. This rebuilds the form-shaped object for edit mode.
function buildInitialData(transaction, accounts) {
  if (!transaction) return null;

  const txnEntries = transaction.entries ?? [];
  const txnShares = transaction.shares ?? [];

  const accountEntries = txnEntries.filter((e) => e.account_id != null);
  const categoryEntries = txnEntries.filter((e) => e.category_id != null);

  const debitAccountEntry = accountEntries.find((e) => e.side === 'debit');
  const creditAccountEntry = accountEntries.find((e) => e.side === 'credit');
  const debitCategoryEntry = categoryEntries.find((e) => e.side === 'debit');
  const creditCategoryEntry = categoryEntries.find((e) => e.side === 'credit');

  const amount = txnEntries[0]?.amount ?? '';

  const base = { ...transaction, amount };

  switch (transaction.type) {
    case 'expense':
      return {
        ...base,
        from_account_id: creditAccountEntry?.account_id ?? '',
        category_id: transaction.category_id ?? debitCategoryEntry?.category_id ?? '',
      };
    case 'income':
      return {
        ...base,
        to_account_id: debitAccountEntry?.account_id ?? '',
        category_id: transaction.category_id ?? creditCategoryEntry?.category_id ?? '',
        source_transaction_id: transaction.source_transaction_id ?? null,
      };
    case 'transfer': {
      // Fee: an expense DEBIT, the destination gets the amount. Bonus: an
      // income CREDIT, the source pays the amount.
      const transfer = {
        ...base,
        from_account_id: creditAccountEntry?.account_id ?? '',
        to_account_id: debitAccountEntry?.account_id ?? '',
        amount: debitAccountEntry?.amount ?? amount,
      };
      if (debitCategoryEntry) {
        return { ...transfer, fee: debitCategoryEntry.amount, fee_category_id: debitCategoryEntry.category_id };
      }
      if (creditCategoryEntry) {
        return {
          ...transfer,
          amount: creditAccountEntry?.amount ?? amount,
          bonus: creditCategoryEntry.amount,
          bonus_category_id: creditCategoryEntry.category_id,
        };
      }
      return transfer;
    }
    case 'bill_payment':
    case 'investment':
      return {
        ...base,
        from_account_id: creditAccountEntry?.account_id ?? '',
        to_account_id: debitAccountEntry?.account_id ?? '',
      };
    case 'split_expense': {
      const totalAmount = creditAccountEntry?.amount ?? '';
      const myShare = debitCategoryEntry?.amount ?? '';
      return {
        ...base,
        from_account_id: creditAccountEntry?.account_id ?? '',
        category_id: transaction.category_id ?? debitCategoryEntry?.category_id ?? '',
        total_amount: totalAmount,
        my_share: myShare,
        shares: txnShares,
      };
    }
    case 'reimbursement':
    case 'payout': {
      // Both edit in the reimbursement form. The receivable account is one
      // side; the other is an account (money) or a category (paid for me,
      // write-off).
      const receivableIds = new Set(accounts.filter((a) => a.type === 'receivable').map((a) => a.id));
      const receivableEntry = accountEntries.find((e) => receivableIds.has(e.account_id));
      const other = txnEntries.find((e) => e !== receivableEntry);
      const person = {
        ...base,
        type: 'reimbursement',
        settle_type: transaction.type,
        person_name: transaction.person_name || txnShares[0]?.person_name || '',
        receivable_account_id: receivableEntry?.account_id ?? '',
        amount: receivableEntry?.amount ?? amount,
      };
      if (other?.category_id) return { ...person, settle_mode: 'category', category_id: other.category_id };
      if (transaction.type === 'reimbursement') {
        return { ...person, settle_mode: 'money', to_account_id: other?.account_id ?? '' };
      }
      // A payout from an account that says what it paid for was "paid for them".
      const forCategory = transaction.category_id;
      return forCategory
        ? { ...person, settle_mode: 'paid_for_them', from_account_id: other?.account_id ?? '', for_category_id: forCategory }
        : { ...person, settle_mode: 'money_out', from_account_id: other?.account_id ?? '' };
    }
    default:
      return base;
  }
}

// Flattens a typed initialData object (per-type field names) into the
// reducer's unified values bag, which is shared across types so state
// survives type-switches.
function valuesFromInitialData(initialData) {
  if (!initialData) return null;
  const v = {};

  if (initialData.amount !== undefined && initialData.amount !== '') {
    v.amount = String(initialData.amount);
  }
  if (initialData.date) v.date = initialData.date;
  if (initialData.notes != null) v.notes = initialData.notes;
  if (initialData.platform != null) v.platform = initialData.platform;
  if (initialData.tags != null) v.tags = initialData.tags;
  if (initialData.owner != null) v.owner = initialData.owner;
  if (initialData.settle_mode) v.settle_mode = initialData.settle_mode;
  if (initialData.settle_type) v.settle_type = initialData.settle_type;
  if (initialData.person_name != null) v.person_name = initialData.person_name;
  if (initialData.receivable_account_id) v.receivable_account_id = String(initialData.receivable_account_id);
  if (initialData.gold_grams != null) v.gold_grams = String(initialData.gold_grams);
  if (initialData.for_category_id) v.for_category_id = String(initialData.for_category_id);

  // ExpenseForm splits beneficiary into a type + custom-text pair; IncomeForm
  // reads the raw string. Maintain both so either form can edit.
  if (initialData.beneficiary != null) {
    v.beneficiary = initialData.beneficiary;
    if (PREDEFINED_BENEFICIARIES.includes(initialData.beneficiary)) {
      v.beneficiary_type = initialData.beneficiary;
      v.custom_beneficiary = '';
    } else if (initialData.beneficiary) {
      v.beneficiary_type = 'custom';
      v.custom_beneficiary = initialData.beneficiary;
    }
  }

  if (initialData.from_account_id != null && initialData.from_account_id !== '') {
    v.from_account_id = String(initialData.from_account_id);
  }
  if (initialData.to_account_id != null && initialData.to_account_id !== '') {
    v.to_account_id = String(initialData.to_account_id);
  }
  if (initialData.category_id != null && initialData.category_id !== '') {
    v.category_id = String(initialData.category_id);
  }

  if (initialData.source_transaction_id !== undefined) {
    v.source_transaction_id = initialData.source_transaction_id;
  }

  if (initialData.fee !== undefined && initialData.fee !== '') {
    v.fee = String(initialData.fee);
  }
  if (initialData.fee_category_id !== undefined && initialData.fee_category_id !== '') {
    v.fee_category_id = String(initialData.fee_category_id);
  }

  if (initialData.bonus !== undefined && initialData.bonus !== '') {
    v.bonus = String(initialData.bonus);
  }
  if (initialData.bonus_category_id !== undefined && initialData.bonus_category_id !== '') {
    v.bonus_category_id = String(initialData.bonus_category_id);
  }

  if (initialData.total_amount != null && initialData.total_amount !== '') {
    v.amount = String(initialData.total_amount);
  }
  if (initialData.my_share != null && initialData.my_share !== '') {
    v.custom_my_share = String(initialData.my_share);
    v.my_share_type = 'custom';
  }
  if (Array.isArray(initialData.shares) && initialData.shares.length > 0) {
    v.other_people = initialData.shares.map((r) => ({
      id: makePersonId(),
      name: r.person_name ?? '',
      amount: String(r.amount ?? ''),
    }));
    v.total_people = String(initialData.shares.length + 1);
  }

  return v;
}

export default function TransactionForm() {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const refundOfId = searchParams.get('refund_of');
  const fromSmsId = searchParams.get('from_sms');
  // ?type= preselects the type of a new transaction (e.g. from People).
  const typeParam = searchParams.get('type');

  // Return to the exact view the form was opened from (filters, page) on
  // save and cancel alike. key 'default' means the form is the first entry
  // of this tab's history (opened via a direct link), so there is nothing
  // in-app to go back to.
  function goBack() {
    if (location.key !== 'default') navigate(-1);
    else navigate(fromSmsId ? '/sms' : '/transactions');
  }
  const {
    accounts, categories, isLoading: dataLoading,
    addTransaction, invalidate, updateTransaction, closed_through,
  } = useData();
  const { getAccountOwner } = useOwners();
  const toast = useToast();

  const isEditing = Boolean(id);

  // Edit/refund source rows are fetched on demand (no longer in memory).
  const { data: editDetailRaw, isLoading: editLoading, refetch: refetchEdit } = useApiResource(
    () => api.getTransaction(id), [id], { skip: !id },
  );
  const { data: refundDetailRaw } = useApiResource(
    () => api.getTransaction(refundOfId), [refundOfId], { skip: !refundOfId },
  );
  const editDetail = useMemo(() => normalizeDetail(editDetailRaw), [editDetailRaw]);
  const refundDetail = useMemo(() => normalizeDetail(refundDetailRaw), [refundDetailRaw]);

  // Messages aren't in DataContext (the list can grow large); fetched on demand.
  const [fromSms, setFromSms] = useState(null);
  useEffect(() => {
    if (!fromSmsId) return;
    let cancelled = false;
    api.getMessage(fromSmsId)
      .then((data) => { if (!cancelled) setFromSms(data); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [fromSmsId]);

  const editInitialData = useMemo(() => {
    if (!editDetail) return null;
    return buildInitialData(editDetail, accounts);
  }, [editDetail, accounts]);

  const refundInitialData = useMemo(() => {
    if (!refundDetail) return null;
    const refundCategory = categories.find((c) => c.role === 'refund');
    if (!refundCategory) return null;

    const creditEntry = (refundDetail.entries ?? []).find(
      (e) => e.side === 'credit' && e.account_id,
    );

    return {
      type: 'income',
      date: todayInIndia(),
      amount: creditEntry?.amount ?? '',
      to_account_id: creditEntry?.account_id ?? '',
      owner: refundDetail.owner || (creditEntry?.account_id ? getAccountOwner(creditEntry.account_id) : ''),
      beneficiary: refundDetail.beneficiary ?? '',
      platform: refundDetail.platform ?? '',
      tags: refundDetail.tags ?? '',
      category_id: refundCategory.id,
      source_transaction_id: refundDetail.id,
    };
  }, [refundDetail, categories, getAccountOwner]);

  // Edits made in the SMS confirm dialog before "Use full form".
  const smsDialogValues = location.state?.smsDialogValues ?? null;

  // null until the SMS fetch resolves; the effect below dispatches
  // LOAD_INITIAL once it does.
  const fromSmsInitialData = useMemo(() => {
    if (!fromSms) return null;
    if (smsDialogValues) {
      // Dialog notes start empty; fall back to the SMS body as the parsed
      // path does.
      return { ...smsDialogValues, notes: smsDialogValues.notes || (fromSms.body ?? '') };
    }
    // Prefer the LLM-classified transaction_type when available; otherwise
    // fall back to direction-derived expense/income.
    const txnType =
      fromSms.parsed_type ||
      (fromSms.parsed_direction === 'credit' ? 'income' : 'expense');
    const base = {
      type: txnType,
      date: fromSms.parsed_date ?? todayInIndia(),
      amount: fromSms.parsed_amount ?? '',
      category_id: fromSms.parsed_category_id ?? '',
      beneficiary: '',
      notes: fromSms.body ?? '',
    };
    // parsed_account_id is the SOURCE side for debits and the DESTINATION
    // side for credits (where the money lands). For types that move money
    // between accounts (transfer/bill_payment/investment),
    // parsed_to_account_id is the explicit destination.
    if (txnType === 'income') {
      base.to_account_id = fromSms.parsed_to_account_id ?? fromSms.parsed_account_id ?? '';
    } else {
      base.from_account_id = fromSms.parsed_account_id ?? '';
      if (fromSms.parsed_to_account_id) {
        base.to_account_id = fromSms.parsed_to_account_id;
      }
    }
    return base;
  }, [fromSms, smsDialogValues]);

  // Edit and refund flows seed the initial state synchronously; SMS prefill
  // arrives later via the effect below (async fetch).
  const [state, dispatch] = useReducer(transactionFormReducer, null, () => {
    const initial = editInitialData ?? refundInitialData ?? null;
    if (initial) {
      return makeInitialState({
        type: initial.type,
        initialValues: valuesFromInitialData(initial) ?? undefined,
      });
    }
    return makeInitialState(
      TRANSACTION_TYPES.includes(typeParam) ? { type: typeParam } : undefined,
    );
  });

  // Edit/refund initial data is fetched by id (async), so load it into the
  // reducer once it resolves. A ref guards against re-firing when accounts/
  // receivables refetch (which would clobber in-progress edits).
  const initializedRef = useRef(false);
  useEffect(() => {
    if (initializedRef.current) return;
    const initial = editInitialData ?? refundInitialData;
    if (!initial) return;
    initializedRef.current = true;
    dispatch({
      type: 'LOAD_INITIAL',
      payload: {
        type: initial.type,
        values: valuesFromInitialData(initial) ?? {},
      },
    });
  }, [editInitialData, refundInitialData]);

  // Adding or removing the order can change the saved category and platform.
  // The form follows, so that Save does not put the old ones back; what else
  // was typed stays.
  const savedRef = useRef(null);
  useEffect(() => {
    const before = savedRef.current;
    savedRef.current = editDetailRaw;
    if (!before || !editDetailRaw) return;
    if (before.category_id !== editDetailRaw.category_id) {
      dispatch({ type: 'SET_FIELD', name: 'category_id', value: String(editDetailRaw.category_id ?? '') });
    }
    if (before.platform !== editDetailRaw.platform) {
      dispatch({ type: 'SET_FIELD', name: 'platform', value: editDetailRaw.platform });
    }
  }, [editDetailRaw]);

  // Don't overwrite edit/refund prefill with SMS data (those URL params
  // combined with ?from_sms would be contradictory). Waits for accounts so the
  // owner can be derived from the account the money moved through (picking an
  // account by hand does the same via the account select's onChange).
  const smsLoadedRef = useRef(false);
  useEffect(() => {
    if (!fromSmsInitialData || dataLoading || smsLoadedRef.current) return;
    if (isEditing || refundInitialData) return;
    smsLoadedRef.current = true;
    const ownerAccountId = fromSmsInitialData.type === 'income'
      ? fromSmsInitialData.to_account_id
      : fromSmsInitialData.from_account_id;
    dispatch({
      type: 'LOAD_INITIAL',
      payload: {
        type: fromSmsInitialData.type,
        values: valuesFromInitialData({
          ...fromSmsInitialData,
          owner: ownerAccountId ? getAccountOwner(ownerAccountId) : '',
        }) ?? {},
      },
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromSmsInitialData, dataLoading]);

  async function handleSubmit(transactionData) {
    if (state.submitting) return;
    dispatch({ type: 'SUBMITTING', value: true });

    // The server links and confirms the message when message_id is present.
    const payload = toApiPayload(fromSmsId && !isEditing
      ? { ...transactionData, message_id: parseInt(fromSmsId, 10) }
      : transactionData);

    try {
      if (isEditing) {
        await updateTransaction(parseInt(id), payload);
        toast.success('Transaction updated');
      } else if (payload.type === 'reimbursement' && payload.mode) {
        // A new movement with a person goes through settle, which picks the
        // type (reimbursement or payout) and the write-off direction.
        const { type: _type, ...settle } = payload;
        await api.settleReceivables(settle);
        invalidate();
        toast.success('Saved');
      } else {
        await addTransaction(payload);
        toast.success(fromSmsId ? 'Transaction created and SMS confirmed' : 'Transaction saved');
      }
      goBack();
    } catch (err) {
      console.error('TransactionForm: submit failed', err);
      toast.error(err.message || 'Failed to save transaction.');
      if (err.fields?.gold_grams) dispatch({ type: 'SET_ERRORS', errors: { gold_grams: err.fields.gold_grams } });
      dispatch({ type: 'SUBMITTING', value: false });
    }
  }

  const subFormProps = {
    values: state.values,
    errors: state.errors,
    dispatch,
    onSubmit: handleSubmit,
    isEditing,
  };

  function renderSubForm() {
    switch (state.type) {
      case 'expense':       return <ExpenseForm {...subFormProps} />;
      case 'income':        return <IncomeForm {...subFormProps} />;
      case 'transfer':      return <TransferForm {...subFormProps} />;
      case 'bill_payment':  return <BillPaymentForm {...subFormProps} />;
      case 'investment':    return <InvestmentForm {...subFormProps} />;
      case 'split_expense': return <SplitExpenseForm {...subFormProps} />;
      case 'reimbursement': return <ReimbursementForm {...subFormProps} />;
      default:              return null;
    }
  }

  if (isEditing && editLoading && !editDetailRaw) {
    return (
      <div className="max-w-2xl mx-auto py-20 flex justify-center">
        <LoadingSpinner size="h-10 w-10" />
      </div>
    );
  }

  // Closed books: the server would reject the save anyway — say so up front
  // instead of letting the user fill in a doomed form.
  if (isEditing && editDetailRaw && isDateClosed(editDetailRaw.date, closed_through)) {
    return (
      <div className="max-w-2xl mx-auto py-16">
        <Card className="p-8 text-center">
          <p className="text-3xl mb-3">🔒</p>
          <h2 className="text-lg font-bold text-gray-800">This transaction is in closed books</h2>
          <p className="mt-2 text-sm text-gray-500">
            Books are closed through <span className="font-semibold">{closed_through}</span>, so this
            transaction ({editDetailRaw.date}) is read-only. Record a correction as a new transaction
            in the open period, or reopen the books from Settings → Book Closing.
          </p>
          <button
            type="button"
            onClick={goBack}
            className="mt-5 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover transition-colors"
          >
            Go back
          </button>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto pb-10">
      {/* Back link */}
      <button
        type="button"
        onClick={goBack}
        className="inline-flex items-center gap-1.5 text-sm text-gray-400 hover:text-gray-600 transition-colors mb-4"
      >
        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z" clipRule="evenodd" />
        </svg>
        Back to Transactions
      </button>

      {/* Page header */}
      <div className="flex items-start justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            {isEditing ? 'Edit Transaction' : 'New Transaction'}
          </h1>
          <p className="text-sm text-gray-400 mt-1">
            {isEditing ? 'Update the details of this transaction.' : 'Record a new entry into your finances.'}
          </p>
        </div>
        <button
          onClick={goBack}
          className="text-sm text-gray-400 hover:text-gray-600 transition-colors"
        >
          Cancel
        </button>
      </div>

      {/* Transaction type card */}
      <Card className="p-5 mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-3">Transaction Type</p>
        <TypeSelector
          value={state.type}
          onChange={(t) => dispatch({ type: 'SET_TYPE', value: t })}
        />
      </Card>

      {/* Form card */}
      <Card className="p-6">
        {state.submitting ? (
          <div className="flex items-center justify-center py-16">
            <div className="h-8 w-8 rounded-full border-[3px] border-brand border-t-transparent animate-spin" />
          </div>
        ) : (
          renderSubForm()
        )}
      </Card>

      {isEditing && editDetailRaw && (editDetailRaw.order || takesOrder(editDetailRaw)) && (
        <Card className="p-6 mt-6">
          <TransactionOrder txn={editDetailRaw} onChanged={refetchEdit} />
          <p className="mt-2 text-xs text-gray-400">A change to the order is saved at once, without the form above.</p>
        </Card>
      )}
    </div>
  );
}
