import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../api/client';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import LoadingSpinner from '../components/common/LoadingSpinner';
import OrderReview from '../components/orders/OrderReview';
import PaymentOrder from '../components/orders/PaymentOrder';
import SMSStatusBadge from '../components/sms/SMSStatusBadge';
import AccountPicker from '../components/forms/AccountPicker';
import AmountInput from '../components/forms/AmountInput';
import CategoryPicker from '../components/forms/CategoryPicker';
import DateField from '../components/forms/DateField';
import GramsField from '../components/forms/GramsField';
import { takesGrams } from '../utils/accounts';
import { inputClass, labelClass } from '../utils/formStyles';
import { beneficiaryLabel, transactionTypeLabel } from '../utils/formatters';
import { isDateClosed } from '../utils/bookClose';
import { formatINR } from '../utils/formatters';
import { OPEN_ORDER_STATES, ORDER_STATES, splitReview } from '../utils/orders';
import { sourceLabel } from '../utils/sms';
import {
  CONFIRM_TYPES,
  CARD_EDITABLE_TYPES,
  TYPES_WITH_CATEGORY,
  TYPES_WITH_FROM_ACCOUNT,
  TYPES_WITH_TO_ACCOUNT,
  buildConfirmPayload,
  buildTransactionPayload,
  valuesFromParsedSms,
  valuesFromTransaction,
  windowDateFrom,
  REVIEW_WINDOWS,
} from '../utils/smsReview';

const MAX_PAGES = 4; // safety cap: 4 × 50 messages per window

const TABS = [['payments', 'Payments'], ['orders', 'Orders']];

async function fetchPayments(since, show) {
  const params = new URLSearchParams();
  const dateFrom = windowDateFrom(since);
  if (dateFrom) params.set('date_from', dateFrom);
  const statuses = show === 'all'
    ? ['pending', 'parsed', 'confirmed', 'failed']
    : ['pending', 'parsed', 'failed'];
  for (const s of statuses) params.append('status', s);
  let results = [];
  // The API paginates at 50; follow pages up to the cap.
  for (let page = 1; page <= MAX_PAGES; page++) {
    params.set('page', String(page));
    const data = await api.getMessages(params);
    results = results.concat(data.results ?? []);
    if (data.page >= data.pages) break;
  }
  const dir = show === 'all' ? -1 : 1;
  results.sort((a, b) => (a.received_at < b.received_at ? -dir : dir));
  return splitReview(results).payments;
}

// Newest first. To review: every order without a payment, however old, also
// those that still wait for it ('held'). All: also those that have one.
async function fetchOrders(since, show) {
  const params = new URLSearchParams({ page_size: '200' });
  const isAll = show === 'all';
  if (isAll && windowDateFrom(since)) params.set('date_from', windowDateFrom(since));
  for (const s of isAll ? ['held', 'parsed', 'confirmed'] : ['held', 'parsed']) params.append('status', s);
  for (const s of isAll ? ORDER_STATES : OPEN_ORDER_STATES) params.append('order_state', s);
  return (await api.getMessages(params)).results ?? [];
}

/**
 * End-of-day review: one message per card, newest window first configurable.
 * Swipe (or arrows) to move; the linked transaction's from-account /
 * to-account / category / owner are big native selects that save on change —
 * no separate transaction screen needed.
 *
 * Orders have a tab of their own: an order is no payment, it only adds
 * details to one.
 */
export default function SMSReviewPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawSince = searchParams.get('since');
  const since = REVIEW_WINDOWS.some((w) => w.value === rawSince) ? rawSince : '1';
  // 'review' (default): only messages still waiting, payments oldest first
  // like a to-do list. 'all': confirmed too, newest first, for checking past ones.
  const show = searchParams.get('show') === 'all' ? 'all' : 'review';

  const [items, setItems] = useState({ payments: [], orders: [] });
  const [currentIds, setCurrentIds] = useState({}); // by tab
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  // What the page opens with: the payments, unless only orders wait. Decided
  // once: a tab must not change under somebody who reads it.
  const [firstTab, setFirstTab] = useState(null);
  const requestRef = useRef(0);

  const rawTab = searchParams.get('tab');
  const tab = TABS.some(([value]) => value === rawTab) ? rawTab : firstTab ?? 'payments';

  const fetchItems = useCallback(async ({ isSilent = false } = {}) => {
    const request = ++requestRef.current;
    if (!isSilent) setIsLoading(true);
    setError(null);
    try {
      const [payments, orders] = await Promise.all([fetchPayments(since, show), fetchOrders(since, show)]);
      if (request !== requestRef.current) return;
      setItems({ payments, orders });
      if (!isSilent) setCurrentIds({});
      setFirstTab((known) => known ?? (payments.length === 0 && orders.length > 0 ? 'orders' : 'payments'));
    } catch (err) {
      if (request === requestRef.current) setError(err.message);
    } finally {
      if (request === requestRef.current) setIsLoading(false);
    }
  }, [since, show]);

  useEffect(() => { fetchItems(); }, [fetchItems]);

  const list = items[tab];
  const index = Math.max(list.findIndex((m) => m.id === currentIds[tab]), 0);
  const current = list[index] ?? null;

  function setParam(key, value, fallback) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value === fallback) next.delete(key);
      else next.set(key, value);
      return next;
    });
  }
  const setSince = (value) => setParam('since', value, '1');
  const setShow = (value) => setParam('show', value, 'review');
  const setTab = (value) => setParam('tab', value);

  function goto(delta) {
    const target = list[index + delta];
    if (target) setCurrentIds((prev) => ({ ...prev, [tab]: target.id }));
  }

  function handleSmsUpdated(updated) {
    setItems((prev) => ({
      ...prev,
      payments: prev.payments.map((s) => (s.id === updated.id ? { ...s, ...updated } : s)),
    }));
  }

  // The card after it takes its place, or the one before at the end.
  function removeCurrent() {
    const next = list[index + 1] ?? list[index - 1];
    setCurrentIds((prev) => ({ ...prev, [tab]: next?.id }));
    setItems((prev) => ({ ...prev, [tab]: prev[tab].filter((m) => m.id !== current.id) }));
  }

  function handleOrderChanged(isHandled) {
    if (isHandled && show === 'review') removeCurrent();
    // Other orders and payments may stand differently now.
    fetchItems({ isSilent: true });
  }

  // To review, the orders do not depend on the window.
  const hasWindow = tab === 'payments' || show === 'all';
  const emptyText = {
    payments: show === 'all' ? 'No messages in this window.' : 'No payments to review in this window.',
    orders: show === 'all' ? 'No orders in this window.' : 'Every order has its payment.',
  }[tab];
  const frame = {
    position: index + 1,
    total: list.length,
    onPrev: index > 0 ? () => goto(-1) : null,
    onNext: index < list.length - 1 ? () => goto(1) : null,
  };

  return (
    <div className="max-w-lg mx-auto space-y-3">
      <div className="flex items-center gap-1.5" role="tablist">
        {TABS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`flex-1 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors ${
              tab === value
                ? 'bg-brand text-white border-brand'
                : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300 hover:text-gray-700'
            }`}
          >
            {label}{show === 'review' && !isLoading && items[value].length > 0 && ` (${items[value].length})`}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5 text-xs">
          {[['review', 'To review'], ['all', 'All (incl. confirmed)']].map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setShow(value)}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                show === value ? 'bg-brand text-white shadow-sm' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <Link to="/sms" className="shrink-0 text-xs font-medium text-accent hover:underline">
          List view
        </Link>
      </div>

      {/* Window chips */}
      {hasWindow && (
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none -mx-1 px-1">
          {REVIEW_WINDOWS.map((w) => (
            <button
              key={w.value}
              onClick={() => setSince(w.value)}
              className={`shrink-0 inline-flex items-center rounded-xl border px-4 py-2 text-sm font-semibold transition-all duration-150 ${
                since === w.value
                  ? 'bg-accent-light text-brand border-accent shadow-sm'
                  : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300 hover:text-gray-700 hover:bg-gray-50'
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-24"><LoadingSpinner /></div>
      ) : error ? (
        <div className="bg-white rounded-2xl border border-rose-200 p-6 text-sm text-rose-600">{error}</div>
      ) : !current ? (
        <div className="bg-white rounded-2xl border border-gray-200 py-16 px-6 text-center">
          <p className="text-3xl mb-2">🎉</p>
          <p className="text-sm font-semibold text-gray-700">All caught up</p>
          <p className="mt-1 text-xs text-gray-400">{emptyText}</p>
        </div>
      ) : tab === 'orders' ? (
        <CardFrame key={current.id} {...frame}>
          <div className="p-4">
            <OrderReview message={current} onChanged={handleOrderChanged} />
          </div>
        </CardFrame>
      ) : (
        // An order that was added or taken away changes the payment's card.
        <CardFrame key={`${current.id} ${current.order_message_id}`} {...frame}>
          <ReviewCard
            sms={current}
            onSmsUpdated={handleSmsUpdated}
            onIgnored={removeCurrent}
            onOrderRemoved={() => fetchItems({ isSilent: true })}
          />
        </CardFrame>
      )}
    </div>
  );
}

// A card with the way to the ones before and after it: arrows, or a swipe.
function CardFrame({ position, total, onPrev, onNext, children }) {
  const touch = useRef(null);

  function onTouchStart(e) {
    // Not in a dialog that the card opened: React passes its events on too.
    touch.current = e.currentTarget.contains(e.target)
      ? { x: e.changedTouches[0].screenX, y: e.changedTouches[0].screenY } : null;
  }

  function onTouchEnd(e) {
    if (!touch.current) return;
    const t = e.changedTouches[0];
    const dx = t.screenX - touch.current.x;
    const dy = Math.abs(t.screenY - touch.current.y);
    if (Math.abs(dx) > 70 && dy < 60) {
      if (dx < 0) onNext?.();
      else onPrev?.();
    }
  }

  return (
    <div
      className="bg-white rounded-2xl border border-gray-200 overflow-hidden"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {children}

      {/* Prev / position / next */}
      <div className="flex items-center justify-between border-t border-gray-100 bg-gray-50 px-2 py-1.5">
        <button
          onClick={onPrev ?? undefined} disabled={!onPrev} aria-label="Previous"
          className={`rounded-lg px-4 py-2 text-lg ${onPrev ? 'text-gray-600 hover:bg-gray-100' : 'text-gray-300'}`}
        >‹</button>
        <span className="text-xs font-semibold text-gray-500">{position} of {total}</span>
        <button
          onClick={onNext ?? undefined} disabled={!onNext} aria-label="Next"
          className={`rounded-lg px-4 py-2 text-lg ${onNext ? 'text-gray-600 hover:bg-gray-100' : 'text-gray-300'}`}
        >›</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function ReviewCard({ sms, onSmsUpdated, onIgnored, onOrderRemoved }) {
  const { accounts, categories, confirmSMS, invalidate, closed_through } = useData();
  const toast = useToast();

  const isLinked = !!sms.transaction_id;
  const [txn, setTxn] = useState(null);
  const [values, setValues] = useState(() => (isLinked ? null : valuesFromParsedSms(sms)));
  const [busy, setBusy] = useState(false);
  const [gramsError, setGramsError] = useState('');
  // Possible duplicates: same amount+direction ±1 day on any account. The
  // detail endpoint computes them; dismissing shows the normal confirm form.
  const [duplicates, setDuplicates] = useState([]);
  const [dupesDismissed, setDupesDismissed] = useState(false);

  // Linked card: load the transaction and derive editable values from entries.
  useEffect(() => {
    if (!isLinked) return;
    let cancelled = false;
    api.getTransaction(sms.transaction_id).then((data) => {
      if (cancelled) return;
      setTxn(data);
      setValues(valuesFromTransaction(data));
    }).catch((err) => { if (!cancelled) toast.error(err.message); });
    return () => { cancelled = true; };
  }, [sms.transaction_id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Unlinked card: check for possible duplicate transactions.
  useEffect(() => {
    if (isLinked) return;
    let cancelled = false;
    api.getMessage(sms.id).then((data) => {
      if (!cancelled) setDuplicates(data.possible_duplicates ?? []);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [sms.id, isLinked]);

  const usableAccounts = useMemo(
    () => accounts.filter((a) => (a.type === 'asset' || a.type === 'liability') && a.is_active !== false),
    [accounts],
  );
  const cardType = values?.type ?? 'expense';
  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === (cardType === 'income' ? 'income' : 'expense')),
    [categories, cardType],
  );

  const inClosedBooks = isLinked && txn && isDateClosed(txn.date, closed_through);
  const editable = (!isLinked || (txn && CARD_EDITABLE_TYPES.has(txn.type))) && !inClosedBooks;

  // Save the linked transaction with the given values (full payload so entry
  // regeneration has everything it needs).
  async function saveTxn(nextValues) {
    setBusy(true);
    try {
      const payload = buildTransactionPayload(nextValues, accounts);
      const updated = await api.updateTransaction(txn.id, payload);
      setTxn(updated);
      setValues(valuesFromTransaction(updated));
      invalidate();
      toast.success('Saved');
    } catch (err) {
      toast.error(err.message);
      if (err.fields?.gold_grams) {
        // What was typed stays, with what is wrong beside it.
        setGramsError(err.fields.gold_grams);
        return;
      }
      // Reset to the server's state so the card never shows unsaved values.
      setValues(valuesFromTransaction(txn));
    } finally {
      setBusy(false);
    }
  }

  // Selects auto-save immediately for linked cards; text/amount/date commit on blur.
  function changeField(name, value, { autosave } = {}) {
    const next = { ...values, [name]: value };
    setValues(next);
    setGramsError('');
    if (isLinked && autosave && txn) saveTxn(next);
  }

  function commitField() {
    if (isLinked && txn) saveTxn(values);
  }

  async function handleConfirm() {
    setBusy(true);
    try {
      const created = await confirmSMS(sms.id, buildConfirmPayload(values, accounts));
      toast.success('Transaction created');
      onSmsUpdated({ id: sms.id, status: 'confirmed', transaction_id: created.id });
    } catch (err) {
      setGramsError(err.fields?.gold_grams ?? '');
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleLink(duplicate) {
    setBusy(true);
    try {
      await api.linkMessage(sms.id, duplicate.id);
      invalidate();
      toast.success(`Linked to transaction #${duplicate.id}`);
      onSmsUpdated({ id: sms.id, status: 'confirmed', transaction_id: duplicate.id });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleIgnore() {
    setBusy(true);
    try {
      await api.ignoreMessage(sms.id);
      toast.success('Ignored');
      onIgnored();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 pt-4">
        <div className="min-w-0">
          <p className="text-sm font-bold text-gray-800 truncate">{sms.sender}</p>
          <p className="text-xs text-gray-400">
            {new Date(sms.received_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}
            {[sms.owner, sourceLabel(sms.source)].filter(Boolean).map((part) => ` · ${part}`).join('')}
          </p>
        </div>
        <SMSStatusBadge message={sms} />
      </div>

      {/* SMS body */}
      <div className="mx-4 mt-3 rounded-xl bg-gray-50 border border-gray-100 px-3.5 py-3 text-[13px] leading-relaxed text-gray-700 max-h-36 overflow-y-auto whitespace-pre-line">
        {sms.body}
      </div>

      {sms.parse_note && (
        <p className="mx-4 mt-2 text-xs text-amber-600">{sms.parse_note}</p>
      )}

      {/* Transaction form */}
      <div className="px-4 pb-4 pt-3">
        {isLinked && !txn ? (
          <div className="flex justify-center py-6"><LoadingSpinner /></div>
        ) : !editable ? (
          <div className="rounded-xl border border-gray-200 p-3 text-sm">
            <p className="font-semibold">{txn.type.replace('_', ' ')} · {txn.date}</p>
            {inClosedBooks ? (
              <p className="mt-1 text-xs text-gray-400">
                🔒 In closed books — record corrections as new transactions.
              </p>
            ) : (
              <Link to={`/transactions/${txn.id}/edit`} className="mt-1 inline-block text-accent font-medium hover:underline">
                Edit in full form →
              </Link>
            )}
          </div>
        ) : values && (
          <div className="space-y-4">
            {!isLinked && sms.order_message_id && <PaymentOrder orderId={sms.order_message_id} onChanged={onOrderRemoved} />}

            {!isLinked && duplicates.length > 0 && !dupesDismissed && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
                <p className="text-xs font-semibold text-amber-800">
                  Possible duplicate — {duplicates.length === 1 ? 'a transaction' : 'transactions'} with
                  this amount already {duplicates.length === 1 ? 'exists' : 'exist'}:
                </p>
                {duplicates.map((dup) => (
                  <div key={dup.id} className="flex items-center justify-between gap-2 rounded-lg bg-white border border-amber-100 px-3 py-2">
                    <div className="min-w-0 text-xs text-gray-600">
                      <span className="font-semibold text-gray-800">
                        {formatINR(dup.amount)}
                      </span>
                      {' · '}{beneficiaryLabel(dup.beneficiary) || dup.type}
                      {dup.account_names?.length > 0 && ` · ${dup.account_names.join(', ')}`}
                      {' · '}{dup.date}
                    </div>
                    <button
                      onClick={() => handleLink(dup)}
                      disabled={busy}
                      className="shrink-0 rounded-lg bg-brand px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
                    >
                      Link to this
                    </button>
                  </div>
                ))}
                <button
                  onClick={() => setDupesDismissed(true)}
                  className="text-xs font-medium text-amber-700 hover:underline"
                >
                  It's a different transaction — create a new one
                </button>
              </div>
            )}

            {!isLinked && (
              <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none -mx-1 px-1">
                {CONFIRM_TYPES.map((t) => {
                  const isSelected = values.type === t.value;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => setValues({ ...values, type: t.value })}
                      className={`flex-shrink-0 inline-flex items-center rounded-xl px-4 py-2 text-sm font-semibold border transition-all duration-150 ${
                        isSelected
                          ? 'bg-accent-light text-brand border-accent shadow-sm'
                          : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300 hover:text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {transactionTypeLabel(t.value)}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              {/* onBlur bubbles from the input, committing typed edits on linked cards */}
              <div onBlur={commitField}>
                <AmountInput
                  variant="compact"
                  id={`review-amount-${sms.id}`}
                  value={values.amount}
                  onChange={(val) => changeField('amount', val)}
                />
              </div>
              <DateField
                value={values.date}
                onChange={(val) => changeField('date', val, { autosave: true })}
              />
            </div>

            {TYPES_WITH_FROM_ACCOUNT.has(cardType) && (
              <AccountPicker
                label={cardType === 'expense' ? 'Paid from' : 'From account'}
                value={values.from_account_id}
                accounts={usableAccounts}
                onChange={(accountId) => changeField('from_account_id', accountId, { autosave: true })}
              />
            )}

            {TYPES_WITH_TO_ACCOUNT.has(cardType) && (
              <AccountPicker
                label="To account"
                value={values.to_account_id}
                accounts={usableAccounts}
                onChange={(accountId) => changeField('to_account_id', accountId, { autosave: true })}
              />
            )}

            {takesGrams(values, accounts) && (
              <div onBlur={commitField}>
                <GramsField
                  id={`review-grams-${sms.id}`}
                  value={values.gold_grams}
                  onChange={(grams) => changeField('gold_grams', grams)}
                  error={gramsError}
                />
              </div>
            )}

            {TYPES_WITH_CATEGORY.has(cardType) && (
              <CategoryPicker
                value={values.category_id}
                categories={filteredCategories}
                onChange={(categoryId) => changeField('category_id', categoryId, { autosave: true })}
              />
            )}

            <div>
              <div onBlur={commitField}>
                <label className={labelClass}>Beneficiary</label>
                <input
                  type="text"
                  value={beneficiaryLabel(values.beneficiary)}
                  onChange={(e) => changeField('beneficiary', e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            {!isLinked ? (
              // While the duplicate banner is up, Link/dismiss are the choices;
              // Confirm only returns once the user says it's a new transaction.
              (duplicates.length === 0 || dupesDismissed) && (
                <button
                  onClick={handleConfirm}
                  disabled={busy}
                  className="w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50 transition-colors"
                >
                  {busy ? 'Saving…' : 'Confirm transaction'}
                </button>
              )
            ) : (
              <p className="text-center text-[11px] text-gray-400">
                {busy ? 'Saving…' : 'Changes save automatically'} ·{' '}
                <Link to={`/transactions/${txn?.id}/edit`} className="text-accent hover:underline">full form</Link>
              </p>
            )}
          </div>
        )}

        {/* Secondary actions */}
        <div className="mt-3 flex items-center justify-center gap-4 text-xs font-medium">
          {!isLinked ? (
            <button onClick={handleIgnore} disabled={busy} className="text-gray-400 hover:text-red-500">
              Ignore
            </button>
          ) : (
            <span className="text-gray-300">Linked to transaction #{sms.transaction_id}</span>
          )}
        </div>
      </div>
    </>
  );
}
