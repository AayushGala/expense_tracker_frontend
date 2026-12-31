import { useEffect, useMemo, useReducer } from 'react';
import { useNavigate } from 'react-router-dom';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import api from '../../api/client';
import { useApiResource } from '../../hooks/useApiResource';
import { usePeople } from '../../hooks/useReportData';
import CalendarPicker from '../common/CalendarPicker';
import Select from '../common/Select';
import GramsField from '../forms/GramsField';
import PersonInput from '../forms/PersonInput';
import OrderReview from '../orders/OrderReview';
import PaymentOrder from '../orders/PaymentOrder';
import SMSStatusBadge from './SMSStatusBadge';
import {
  inputClass, labelClass, errorClass, accountOption, categoryOptions,
} from '../../utils/formStyles';
import { takesGrams } from '../../utils/accounts';
import { beneficiaryLabel, formatDate, formatINR } from '../../utils/formatters';
import { formatUnits } from '../../utils/investments';
import { isOrder } from '../../utils/orders';
import { sourceLabel } from '../../utils/sms';
import { D, round2 } from '../../utils/money';
import { todayInIndia } from '../../utils/today';

const PREDEFINED_BENEFICIARIES = ['self', 'family'];

const SUPPORTED_TYPES = ['expense', 'income', 'bill_payment', 'transfer', 'investment'];
const TYPES_WITH_FROM_ACCOUNT = new Set(['expense', 'transfer', 'bill_payment', 'investment']);
const TYPES_WITH_TO_ACCOUNT = new Set(['income', 'transfer', 'bill_payment', 'investment']);
const TYPES_WITH_CATEGORY = new Set(['expense', 'income']);
const TYPE_LABELS = {
  expense: 'Expense',
  income: 'Income',
  bill_payment: 'Bill Pay',
  transfer: 'Transfer',
  investment: 'Invest',
};

function resolveInitialType(sms) {
  if (sms?.parsed_type && SUPPORTED_TYPES.includes(sms.parsed_type)) {
    return sms.parsed_type;
  }
  return sms?.parsed_direction === 'credit' ? 'income' : 'expense';
}

function deriveBeneficiaryFields(raw) {
  // LLM usually parses a merchant name ("Swiggy") which is neither 'self' nor
  // 'family' — surface that under "custom" with the value pre-filled.
  const value = (raw ?? '').trim();
  if (PREDEFINED_BENEFICIARIES.includes(value)) {
    return { beneficiary_type: value, custom_beneficiary: '' };
  }
  if (!value) {
    return { beneficiary_type: 'self', custom_beneficiary: '' };
  }
  return { beneficiary_type: 'custom', custom_beneficiary: value };
}

function initialStateFromSms(sms) {
  const type = resolveInitialType(sms);
  return {
    values: {
      type,
      amount: sms?.parsed_amount ?? '',
      date: sms?.parsed_date ?? todayInIndia(),
      from_account_id: String(sms?.parsed_account_id ?? ''),
      // Money in lands in the parsed account unless a destination was named.
      to_account_id: String(sms?.parsed_to_account_id ?? (type === 'income' ? sms?.parsed_account_id ?? '' : '')),
      category_id: String(sms?.parsed_category_id ?? ''),
      ...deriveBeneficiaryFields(''),  // beneficiary is user-only; start at 'self'
      notes: '',
      gold_grams: '',
    },
    errors: {},
    submitting: false,
    actionBusy: false,
  };
}

function drawerReducer(state, action) {
  switch (action.type) {
    case 'RESET_FROM_SMS':
      return initialStateFromSms(action.sms);

    case 'SET_FIELD': {
      const { name, value } = action;
      const nextErrors = { ...state.errors };
      if (name in nextErrors) delete nextErrors[name];
      return {
        ...state,
        values: { ...state.values, [name]: value },
        errors: nextErrors,
      };
    }

    case 'SET_TYPE': {
      // Expense and income use different category sets, so the old id is
      // rarely valid for the new type.
      const nextErrors = { ...state.errors };
      delete nextErrors.category_id;
      return {
        ...state,
        values: { ...state.values, type: action.value, category_id: '' },
        errors: nextErrors,
      };
    }

    case 'SET_ERRORS':
      return { ...state, errors: action.errors ?? {} };

    case 'SUBMITTING':
      return { ...state, submitting: Boolean(action.value) };

    case 'ACTION_BUSY':
      return { ...state, actionBusy: Boolean(action.value) };

    default:
      return state;
  }
}

/**
 * Detail of a message. An order gets its review card; any other message this
 * detail + confirm form.
 *
 * Shows the original body, the masked
 * version sent to the LLM (for audit), and the parsed fields. When the SMS
 * is parsed and not yet linked, an editable confirm form lets the user
 * commit it as a transaction.
 */
export default function SMSDetailDrawer({ onChanged, ...props }) {
  // Never the confirm form for an order: that would count its payment twice.
  if (isOrder(props.sms)) return <OrderDrawer {...props} onChanged={onChanged} />;
  return <PaymentDrawer {...props} />;
}

function OrderDrawer({ sms, onSuccess, onChanged }) {
  const toast = useToast();

  async function handleReparse() {
    try {
      await api.reparseMessage(sms.id);
      toast.success('Message queued for parsing');
      onSuccess?.();
    } catch (err) {
      toast.error(err.message);
    }
  }

  return (
    <div className="space-y-4">
      <OrderReview message={sms} onChanged={(isHandled) => (isHandled ? onSuccess?.() : onChanged?.())} />
      {!sms.transaction_id && !sms.payment_message_id && (
        <button type="button" onClick={handleReparse} className="text-xs font-medium text-gray-400 hover:text-gray-600">
          ↻ Reparse
        </button>
      )}
    </div>
  );
}

function PaymentDrawer({ sms, onSuccess, onClose, onViewLinkedTransaction }) {
  const { accounts, categories, confirmSMS } = useData();
  const navigate = useNavigate();
  const toast = useToast();
  const people = usePeople();

  const usableAccounts = accounts.filter(
    (a) => (a.type === 'asset' || a.type === 'liability') && a.is_active !== false,
  );

  const accountMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts],
  );
  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const isLinked = !!sms?.transaction_id;
  const canConfirm = !isLinked && sms?.parsed_amount != null;

  // Once confirmed, the linked transaction is the truth (it may have been
  // edited since), so show it instead of the parse.
  const { data: linkedTxn, isLoading: linkedTxnLoading } = useApiResource(
    () => api.getTransaction(sms.transaction_id), [sms?.transaction_id], { skip: !isLinked },
  );

  const [state, dispatch] = useReducer(drawerReducer, sms, initialStateFromSms);
  const { values, errors, submitting, actionBusy } = state;

  // Re-sync when the user opens a different SMS without closing the modal.
  useEffect(() => {
    if (!sms) return;
    dispatch({ type: 'RESET_FROM_SMS', sms });
  }, [sms?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === values.type),
    [categories, values.type],
  );

  const isForGold = takesGrams(values, accounts);

  function setField(name, value) {
    dispatch({ type: 'SET_FIELD', name, value });
  }

  function validate() {
    const errs = {};
    const parsed = D(values.amount);
    if (!values.amount || parsed.lte(0)) errs.amount = 'Enter a positive amount.';
    if (!values.date) errs.date = 'Date is required.';
    if (TYPES_WITH_FROM_ACCOUNT.has(values.type) && !values.from_account_id) {
      errs.from_account_id = 'Select an account.';
    }
    if (TYPES_WITH_TO_ACCOUNT.has(values.type) && !values.to_account_id) {
      errs.to_account_id = 'Select an account.';
    }
    if (TYPES_WITH_CATEGORY.has(values.type) && !values.category_id) {
      errs.category_id = 'Select a category.';
    }
    if (values.beneficiary_type === 'custom' && !(values.custom_beneficiary ?? '').trim()) {
      errs.custom_beneficiary = 'Enter a beneficiary name.';
    }
    return errs;
  }

  async function handleConfirm() {
    const errs = validate();
    if (Object.keys(errs).length > 0) {
      dispatch({ type: 'SET_ERRORS', errors: errs });
      return;
    }
    dispatch({ type: 'SUBMITTING', value: true });
    dispatch({ type: 'SET_ERRORS', errors: {} });
    const beneficiary = values.beneficiary_type === 'custom'
      ? values.custom_beneficiary.trim()
      : values.beneficiary_type;
    const payload = {
      type: values.type,
      amount: round2(D(values.amount)).toString(),
      date: values.date,
      beneficiary,
      notes: values.notes,
    };
    if (TYPES_WITH_FROM_ACCOUNT.has(values.type)) {
      payload.from_account_id = parseInt(values.from_account_id, 10);
    }
    if (TYPES_WITH_TO_ACCOUNT.has(values.type)) {
      payload.to_account_id = parseInt(values.to_account_id, 10);
    }
    if (TYPES_WITH_CATEGORY.has(values.type)) {
      payload.category_id = parseInt(values.category_id, 10);
    }
    if (isForGold && values.gold_grams.trim()) payload.gold_grams = values.gold_grams.trim();
    try {
      await confirmSMS(sms.id, payload);
      toast.success('Message confirmed as a transaction');
      onSuccess?.();
    } catch (err) {
      const msg = err.message || 'Failed to confirm message.';
      const grams = err.fields?.gold_grams;
      dispatch({ type: 'SET_ERRORS', errors: grams ? { gold_grams: grams } : { submit: msg } });
      toast.error(msg);
    } finally {
      dispatch({ type: 'SUBMITTING', value: false });
    }
  }

  async function handleReparse() {
    dispatch({ type: 'ACTION_BUSY', value: true });
    try {
      await api.reparseMessage(sms.id);
      toast.success('Message queued for parsing');
      onSuccess?.();
    } catch (err) {
      const msg = err.message || 'Reparse failed.';
      dispatch({ type: 'SET_ERRORS', errors: { submit: msg } });
      toast.error(msg);
    } finally {
      dispatch({ type: 'ACTION_BUSY', value: false });
    }
  }

  function handleViewLinkedTxn() {
    if (onViewLinkedTransaction) {
      onViewLinkedTransaction(sms.transaction_id);
    }
  }

  function handleUseFullForm() {
    // For what the inline confirm form can't express (refund, split, fees,
    // tags) — TransactionForm reads `?from_sms` and the server links the
    // message on save via `message_id`. The dialog's edits ride along in router
    // state so the full form starts from them instead of the parsed fields.
    const dialogValues = {
      type: values.type,
      amount: values.amount,
      date: values.date,
      category_id: TYPES_WITH_CATEGORY.has(values.type) ? values.category_id : '',
      beneficiary: values.beneficiary_type === 'custom'
        ? (values.custom_beneficiary ?? '').trim()
        : values.beneficiary_type,
      notes: values.notes,
    };
    if (TYPES_WITH_FROM_ACCOUNT.has(values.type)) dialogValues.from_account_id = values.from_account_id;
    if (TYPES_WITH_TO_ACCOUNT.has(values.type)) dialogValues.to_account_id = values.to_account_id;
    if (isForGold) dialogValues.gold_grams = values.gold_grams;
    onClose?.();
    navigate(`/transactions/new?from_sms=${sms.id}`, { state: { smsDialogValues: dialogValues } });
  }

  if (!sms) return null;

  const parsedAccountName = sms.parsed_account_id ? accountMap.get(sms.parsed_account_id)?.name : null;
  const parsedToAccountName = sms.parsed_to_account_id ? accountMap.get(sms.parsed_to_account_id)?.name : null;
  const parsedCategoryName = sms.parsed_category_id ? categoryMap.get(sms.parsed_category_id)?.name : null;

  const hasParsedFields = (
    sms.parsed_amount != null ||
    sms.parsed_direction ||
    sms.parsed_type ||
    sms.parsed_account_id != null ||
    sms.parsed_to_account_id != null ||
    sms.parsed_category_id != null ||
    sms.parsed_date ||
    sms.parse_confidence
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <p className="text-sm font-bold text-gray-900">
            {sms.sender || 'Unknown sender'}
          </p>
          <p className="text-[11px] text-gray-400 mt-0.5">
            {sms.received_at && formatDate(sms.received_at)}
            {[sms.owner, sourceLabel(sms.source)].filter(Boolean).map((part) => <span key={part}> · {part}</span>)}
          </p>
        </div>
        <SMSStatusBadge message={sms} />
      </div>

      {/* Original SMS body */}
      <div>
        <p className="text-[11px] uppercase tracking-wider text-gray-400 font-semibold mb-1.5">
          Original message
        </p>
        <div className="rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-700 font-mono whitespace-pre-wrap break-words">
          {sms.body}
        </div>
      </div>

      {isLinked && (
        <LinkedTransaction txn={linkedTxn} loading={linkedTxnLoading} accountMap={accountMap} />
      )}

      {/* Parsed result — replaced by the linked transaction once confirmed;
          shown as a fallback if that fetch fails. */}
      {hasParsedFields && (!isLinked || (!linkedTxn && !linkedTxnLoading)) && (
        <div>
          <p className="text-[11px] uppercase tracking-wider text-gray-400 font-semibold mb-1.5">
            Parsed result
          </p>
          <dl className="rounded-xl ring-1 ring-gray-100 divide-y divide-gray-50 text-sm">
            <ParsedRow label="Amount" value={sms.parsed_amount ? formatINR(sms.parsed_amount) : '—'} />
            <ParsedRow label="Direction" value={sms.parsed_direction || '—'} />
            <ParsedRow label="Type" value={sms.parsed_type ? sms.parsed_type.replace(/_/g, ' ') : '—'} />
            <ParsedRow label="From Account" value={parsedAccountName || '—'} />
            <ParsedRow label="To Account" value={parsedToAccountName || '—'} />
            <ParsedRow label="Category" value={parsedCategoryName || '—'} />
            <ParsedRow label="Date" value={sms.parsed_date || '—'} />
            <ParsedRow label="Confidence" value={sms.parse_confidence || '—'} />
          </dl>
          {sms.parse_note && (
            <p className="text-[11px] text-gray-400 mt-1.5 italic">
              LLM note: {sms.parse_note}
            </p>
          )}
        </div>
      )}

      {!isLinked && sms.order_message_id && <PaymentOrder orderId={sms.order_message_id} onChanged={onSuccess} />}

      {canConfirm && (
        <div className="border-t border-gray-100 pt-4">
          <p className="text-[11px] uppercase tracking-wider text-gray-400 font-semibold mb-3">
            Confirm as transaction
          </p>

          {/* Type radio (5 types) */}
          <div className="grid grid-cols-5 gap-2 mb-4">
            {SUPPORTED_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => dispatch({ type: 'SET_TYPE', value: t })}
                className={`rounded-xl border py-2.5 text-xs font-semibold transition-colors ${
                  values.type === t
                    ? 'bg-brand text-white border-brand'
                    : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300'
                }`}
              >
                {TYPE_LABELS[t]}
              </button>
            ))}
          </div>

          {/* Amount + Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div>
              <label className={labelClass}>Amount</label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-lg font-bold text-gray-300">₹</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={values.amount}
                  onChange={(e) => setField('amount', e.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-gray-50/50 pl-8 pr-3 py-2.5 text-sm font-semibold text-gray-900 focus:border-accent focus:bg-white focus:outline-none focus:ring-2 focus:ring-accent/20"
                />
              </div>
              {errors.amount && <p className={errorClass}>{errors.amount}</p>}
            </div>

            <div>
              <label className={labelClass}>Date</label>
              <CalendarPicker value={values.date} onChange={(val) => setField('date', val)} className="w-full" />
              {errors.date && <p className={errorClass}>{errors.date}</p>}
            </div>
          </div>

          {/* Accounts — From / To, conditional on type */}
          {TYPES_WITH_FROM_ACCOUNT.has(values.type) && (
            <div className="mb-4">
              <label className={labelClass}>Paid From</label>
              <Select
                value={values.from_account_id}
                onChange={(e) => setField('from_account_id', e.target.value)}
                options={usableAccounts.map(accountOption)}
                placeholder="Select account"
              />
              {errors.from_account_id && <p className={errorClass}>{errors.from_account_id}</p>}
            </div>
          )}
          {TYPES_WITH_TO_ACCOUNT.has(values.type) && (
            <div className="mb-4">
              <label className={labelClass}>{values.type === 'income' ? 'Received Into' : 'To Account'}</label>
              <Select
                value={values.to_account_id}
                onChange={(e) => setField('to_account_id', e.target.value)}
                options={usableAccounts.map(accountOption)}
                placeholder="Select account"
              />
              {errors.to_account_id && <p className={errorClass}>{errors.to_account_id}</p>}
            </div>
          )}

          {isForGold && (
            <div className="mb-4">
              <GramsField value={values.gold_grams} onChange={(v) => setField('gold_grams', v)} error={errors.gold_grams} />
            </div>
          )}

          {/* Category — only for expense/income */}
          {TYPES_WITH_CATEGORY.has(values.type) && (
            <div className="mb-4">
              <label className={labelClass}>Category</label>
              <Select
                value={values.category_id}
                onChange={(e) => setField('category_id', e.target.value)}
                options={categoryOptions(filteredCategories)}
                placeholder="Select category"
              />
              {errors.category_id && <p className={errorClass}>{errors.category_id}</p>}
            </div>
          )}

          {/* Beneficiary + Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Beneficiary</label>
              <Select
                value={values.beneficiary_type}
                onChange={(e) => setField('beneficiary_type', e.target.value)}
                options={[
                  ...PREDEFINED_BENEFICIARIES.map((b) => ({
                    value: b,
                    label: b.charAt(0).toUpperCase() + b.slice(1),
                  })),
                  { value: 'custom', label: 'Other (custom)' },
                ]}
              />
              {values.beneficiary_type === 'custom' && (
                <div className="mt-2">
                  <PersonInput
                    placeholder="Enter name"
                    value={values.custom_beneficiary}
                    onChange={(name) => setField('custom_beneficiary', name)}
                    people={people}
                  />
                  {errors.custom_beneficiary && (
                    <p className={errorClass}>{errors.custom_beneficiary}</p>
                  )}
                </div>
              )}
            </div>
            <div>
              <label className={labelClass}>Notes</label>
              <input
                type="text"
                value={values.notes}
                onChange={(e) => setField('notes', e.target.value)}
                className={inputClass}
                placeholder="Optional"
              />
            </div>
          </div>
        </div>
      )}

      {errors.submit && (
        <p className="text-sm text-rose-500 text-center">{errors.submit}</p>
      )}

      {/* Actions */}
      <div className="flex flex-wrap gap-2 border-t border-gray-100 pt-4">
        {isLinked && (
          <button
            type="button"
            onClick={handleViewLinkedTxn}
            className="flex-1 min-w-[120px] rounded-xl bg-accent-light text-brand py-2.5 text-sm font-semibold hover:bg-accent/30 transition-colors"
          >
            View Linked Transaction
          </button>
        )}
        {!isLinked && (
          <button
            type="button"
            onClick={handleReparse}
            disabled={actionBusy}
            className="flex-1 min-w-[100px] rounded-xl border border-gray-200 py-2.5 text-sm font-semibold text-gray-500 hover:bg-gray-50 disabled:opacity-50 transition-colors"
          >
            ↻ Reparse
          </button>
        )}
        {!isLinked && (
          <button
            type="button"
            onClick={handleUseFullForm}
            className="flex-1 min-w-[120px] rounded-xl border border-gray-200 py-2.5 text-sm font-semibold text-gray-500 hover:bg-gray-50 transition-colors"
          >
            Use full form
          </button>
        )}
        {canConfirm && (
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="flex-1 min-w-[120px] rounded-xl bg-brand py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50 transition-colors"
          >
            {submitting ? 'Confirming…' : 'Confirm'}
          </button>
        )}
      </div>
    </div>
  );
}

function LinkedTransaction({ txn, loading, accountMap }) {
  if (loading) {
    return <p className="text-sm text-gray-400">Loading confirmed transaction…</p>;
  }
  if (!txn) return null;
  // Double-entry layout: money leaves the CREDIT account, lands in the DEBIT one.
  const entries = txn.entries ?? [];
  const fromEntry = entries.find((e) => e.side === 'credit' && e.account_id);
  const toEntry = entries.find((e) => e.side === 'debit' && e.account_id);
  const accountName = (entry) => (entry ? accountMap.get(entry.account_id)?.name ?? '—' : '—');
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wider text-gray-400 font-semibold mb-1.5">
        Confirmed transaction
      </p>
      <dl className="rounded-xl ring-1 ring-gray-100 divide-y divide-gray-50 text-sm">
        <ParsedRow label="Type" value={txn.type.replace(/_/g, ' ')} />
        <ParsedRow label="Amount" value={txn.amount ? formatINR(txn.amount) : '—'} />
        <ParsedRow label="From Account" value={accountName(fromEntry)} />
        <ParsedRow label="To Account" value={accountName(toEntry)} />
        {txn.gold_grams != null && <ParsedRow label="Gold" value={`${formatUnits(txn.gold_grams)} g`} />}
        <ParsedRow label="Category" value={txn.category_name || (txn.category_names ?? []).join(', ') || '—'} />
        <ParsedRow label="Date" value={txn.date || '—'} />
        <ParsedRow label="Beneficiary" value={beneficiaryLabel(txn.beneficiary) || '—'} />
        <ParsedRow label="Owner" value={txn.owner || '—'} />
        {txn.notes && <ParsedRow label="Notes" value={txn.notes} />}
      </dl>
    </div>
  );
}

function ParsedRow({ label, value }) {
  return (
    <div className="grid grid-cols-3 gap-3 px-3 py-2">
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">{label}</dt>
      <dd className="col-span-2 text-sm text-gray-700 break-words">{value}</dd>
    </div>
  );
}
