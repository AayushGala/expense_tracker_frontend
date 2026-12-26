import { useMemo, useState } from 'react';
import api from '../../api/client';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { useApiResource } from '../../hooks/useApiResource';
import { formatINR } from '../../utils/formatters';
import { sourceLabel } from '../../utils/sms';
import {
  ORDER_REMOVED, aboutPayment, alreadyThereWords, isOpenOrder, momentLabel, noPaymentTitle, notesFor,
  orderAddedText, orderName, orderPlace, paymentFromCandidate, paymentFromDuplicate, paymentFromMessage,
  paymentFromTransaction, paymentMoment, reasonFor, removeOrderWords, thisOrder,
} from '../../utils/orders';
import ConfirmDialog from '../common/ConfirmDialog';
import LoadingSpinner from '../common/LoadingSpinner';
import Modal from '../common/Modal';
import AccountPicker from '../forms/AccountPicker';
import CategoryPicker from '../forms/CategoryPicker';
import SMSStatusBadge from '../sms/SMSStatusBadge';
import TransactionDetail from '../transactions/TransactionDetail';
import { OrderMail } from './OrderContent';
import { PaymentPicker } from './PairPicker';

const primaryButton = 'rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50 transition-colors';
const secondaryButton = 'rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50 transition-colors';

const orNull = (promise) => promise.catch(() => null);

// An order as it is now, and the payments that matter for it. What the
// server's short lists leave out is loaded too; that failing costs only details.
async function loadOrder(id) {
  const order = await api.getMessage(id);
  const [candidates, existing, joinedTxn, joinedMessage] = await Promise.all([
    Promise.all(order.candidates.map(async (c) => (c.message_id != null
      ? paymentFromCandidate(c, null, await orNull(api.getMessage(c.message_id)))
      : paymentFromCandidate(c, await orNull(api.getTransaction(c.transaction_id)), null)))),
    Promise.all(order.possible_duplicates.map(async (d) => paymentFromDuplicate(d, await orNull(api.getTransaction(d.id))))),
    order.transaction_id ? orNull(api.getTransaction(order.transaction_id)) : null,
    order.payment_message_id ? orNull(api.getMessage(order.payment_message_id)) : null,
  ]);
  return { order, candidates, existing, joinedTxn, joinedMessage };
}

/**
 * The review card of an order: what was ordered, and the one question there
 * is about it. Is this the payment, which one is it, or, without any, what to
 * do about it. An order is never a payment form: that would count it twice.
 *
 * `onChanged(isHandled)` is called after every action.
 */
export default function OrderReview({ message, onChanged }) {
  const { invalidate } = useData();
  const toast = useToast();
  const { data: look, error, refetch } = useApiResource(() => loadOrder(message.id), [message.id]);
  const [busy, setBusy] = useState(false);

  const order = look?.order ?? message;

  async function act(action, { isHandled = true } = {}) {
    setBusy(true);
    try {
      toast.success(await action());
      invalidate();
      onChanged?.(isHandled);
    } catch (err) {
      toast.error(err.message);
      // Things have changed since the card was drawn.
      onChanged?.(false);
    } finally {
      setBusy(false);
      refetch();
    }
  }

  const actions = {
    busy,
    join: (payment) => act(async () => orderAddedText(await api.joinOrder(order.id, payment.ref), payment.hasOrder)),
    refuse: (payments) => act(async () => {
      await api.refusePayments(order.id, payments.map((p) => p.ref));
      return payments.length === 1 ? 'Not its payment' : 'None of these is its payment';
    }, { isHandled: false }),
    book: (request) => act(async () => {
      const txn = await api.confirmMessage(order.id, request);
      return `Added ${formatINR(txn.amount)} · ${orderName(order)}`;
    }),
    dismiss: () => act(async () => {
      await api.ignoreMessage(order.id);
      return 'Dismissed';
    }),
    remove: () => act(async () => {
      await api.unlinkOrder(order.id);
      return ORDER_REMOVED;
    }, { isHandled: false }),
    reload: () => { refetch(); onChanged?.(false); },
  };

  let question;
  if (error) {
    question = (
      <div className="text-center text-sm text-rose-600">
        {error.message}{' '}
        <button type="button" onClick={refetch} className="font-medium text-accent hover:underline">Try again</button>
      </div>
    );
  } else if (!look) {
    question = <div className="flex justify-center py-6"><LoadingSpinner /></div>;
  } else if (!isOpenOrder(order)) {
    question = <Settled look={look} actions={actions} />;
  } else if (look.candidates.length === 1) {
    question = <SamePayment order={order} payment={look.candidates[0]} actions={actions} />;
  } else if (look.candidates.length > 1) {
    question = <WhichPayment order={order} payments={look.candidates} actions={actions} />;
  } else {
    question = <NoPayment order={order} existing={look.existing} actions={actions} />;
  }

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-bold text-gray-800 break-words">{orderName(order)}</p>
          <p className="text-xs text-gray-400">
            {[momentLabel(order.received_at), orderPlace(order), order.owner, sourceLabel(order.source)].filter(Boolean).join(' · ')}
          </p>
        </div>
        <SMSStatusBadge message={order} />
      </div>
      <p className="text-2xl font-bold text-gray-900 tabular-nums">
        {order.parsed_amount != null ? formatINR(order.parsed_amount) : '—'}
      </p>
      <OrderMail order={order} />
      {question}
    </div>
  );
}

function Question({ title, chip, text, children }) {
  return (
    <section aria-label={title} className="rounded-xl border border-gray-200 p-3.5 space-y-3">
      <div>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-gray-900">{title}</h3>
          {chip && <span className="shrink-0 rounded-lg bg-accent-light px-2 py-0.5 text-[11px] font-semibold text-brand">{chip}</span>}
        </div>
        {text && <p className="mt-0.5 text-xs text-gray-500">{text}</p>}
      </div>
      {children}
    </section>
  );
}

function Side({ label, amount, name, about }) {
  return (
    <div className="min-w-0 rounded-lg bg-gray-50 px-3 py-2.5">
      <p className="text-[11px] text-gray-400">{label}</p>
      <p className="text-base font-bold text-gray-900 tabular-nums">{amount != null ? formatINR(amount) : '—'}</p>
      <p className="text-xs font-semibold text-gray-700 break-words line-clamp-2">{name}</p>
      {about.filter(Boolean).map((line) => <p key={line} className="text-[11px] text-gray-400 break-words">{line}</p>)}
    </div>
  );
}

/** The order and the payment side by side, with what sets them apart called out. */
function SamePayment({ order, payment, actions }) {
  return (
    <Question title="Same payment?" chip={reasonFor(order, payment)}>
      <div className="grid grid-cols-2 gap-2">
        <Side
          label="Order"
          amount={order.parsed_amount}
          name={orderName(order)}
          about={[momentLabel(order.received_at), order.owner && `${order.owner}’s order`]}
        />
        <Side
          label="Payment"
          amount={payment.amount}
          name={payment.title}
          about={[paymentMoment(payment), ...aboutPayment(payment)]}
        />
      </div>
      {notesFor(order, payment).map((note) => <p key={note} className="text-xs text-gray-500">{note}</p>)}
      <div className="flex gap-2">
        <button type="button" disabled={actions.busy} onClick={() => actions.refuse([payment])} className={secondaryButton}>
          Different
        </button>
        <button type="button" disabled={actions.busy} onClick={() => actions.join(payment)} className={`flex-1 ${primaryButton}`}>
          Same payment
        </button>
      </div>
    </Question>
  );
}

function PaymentLine({ order, payment, actions }) {
  const about = [paymentMoment(payment), ...aboutPayment(payment)].filter(Boolean).join(' · ');
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-gray-100 bg-white px-3 py-2">
      <div className="min-w-0 text-xs text-gray-500">
        <p className="text-gray-800">
          <span className="font-semibold tabular-nums">{formatINR(payment.amount)}</span>{' · '}{payment.title}
        </p>
        <p>{about}</p>
        <p className="text-gray-400">{reasonFor(order, payment)}</p>
      </div>
      <button
        type="button"
        disabled={actions.busy}
        onClick={() => actions.join(payment)}
        className="shrink-0 rounded-lg bg-brand px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
      >
        Same payment
      </button>
    </div>
  );
}

function WhichPayment({ order, payments, actions }) {
  const inReview = payments.filter((p) => p.isInReview).length;
  const text = [
    `${payments.length} payments fit ${thisOrder(order)}.`,
    inReview > 0 && `${inReview === 1 ? 'One of them is' : `${inReview} of them are`} in review too, under Payments.`,
  ].filter(Boolean).join(' ');
  return (
    <Question title="Which payment is it?" text={text}>
      {payments.map((payment) => (
        <PaymentLine key={JSON.stringify(payment.ref)} order={order} payment={payment} actions={actions} />
      ))}
      <button type="button" disabled={actions.busy} onClick={() => actions.refuse(payments)} className={`w-full ${secondaryButton}`}>
        None of these
      </button>
    </Question>
  );
}

/** `existing` has the order's amount: it comes first, because adding the payment again would count it twice. */
function NoPayment({ order, existing, actions }) {
  const [open, setOpen] = useState(null); // 'pick' | 'book'
  let text = `Pick the payment that ${thisOrder(order)} belongs to, or add it.`;
  if (existing.length > 0) text = `Your books have the amount of ${thisOrder(order)}.`;
  else if (order.order_state === 'waiting') text = `When the payment comes, ${thisOrder(order)} is added to it by itself.`;
  return (
    <Question title={noPaymentTitle(order, existing)} text={text}>
      {existing.map((payment) => (
        <PaymentLine key={payment.ref.transaction_id} order={order} payment={payment} actions={actions} />
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={actions.busy} onClick={() => setOpen('pick')} className={`flex-1 whitespace-nowrap ${primaryButton}`}>
          Pick the payment
        </button>
        <button type="button" disabled={actions.busy} onClick={() => setOpen('book')} className={`flex-1 whitespace-nowrap ${secondaryButton}`}>
          Add as a payment
        </button>
      </div>
      <button
        type="button"
        disabled={actions.busy}
        onClick={actions.dismiss}
        className="block w-full text-center text-xs font-medium text-gray-400 hover:text-red-500"
      >
        Dismiss
      </button>
      {open === 'pick' && <PaymentPicker order={order} onPick={actions.join} onClose={() => setOpen(null)} />}
      {open === 'book' && <BookOrder order={order} existing={existing} onBook={actions.book} onClose={() => setOpen(null)} />}
    </Question>
  );
}

/** For a payment that no bank message told of: only the account is missing, and at times the category. */
function BookOrder({ order, existing, onBook, onClose }) {
  const { accounts, categories } = useData();
  const [accountId, setAccountId] = useState(order.parsed_account_id ? String(order.parsed_account_id) : '');
  const [categoryId, setCategoryId] = useState(order.parsed_category_id ? String(order.parsed_category_id) : '');
  const [errors, setErrors] = useState({});

  // Whoever ordered paid, more likely than not.
  const payingAccounts = useMemo(() => {
    const isOwn = (a) => (a.owner && a.owner === order.owner ? 0 : 1);
    return accounts
      .filter((a) => (a.type === 'asset' || a.type === 'liability') && a.is_active !== false)
      .sort((a, b) => isOwn(a) - isOwn(b));
  }, [accounts, order.owner]);
  const expenseCategories = useMemo(() => categories.filter((c) => c.type === 'expense'), [categories]);

  function submit(e) {
    e.preventDefault();
    const missing = {};
    if (!accountId) missing.account = 'Select the account.';
    if (!categoryId) missing.category = 'Select a category.';
    setErrors(missing);
    if (Object.keys(missing).length > 0) return;
    onClose();
    onBook({ from_account_id: parseInt(accountId, 10), category_id: parseInt(categoryId, 10) });
  }

  return (
    <Modal isOpen onClose={onClose} title="Add as a payment" maxWidth="max-w-md">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-gray-500">
          {orderName(order)}{order.parsed_amount != null && ` · ${formatINR(order.parsed_amount)}`}. For a payment that is missing in your books.
        </p>
        {existing.length > 0 && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {alreadyThereWords(existing)} Add another?
          </p>
        )}
        <AccountPicker label="Paid from" value={accountId} accounts={payingAccounts} onChange={setAccountId} error={errors.account} />
        <CategoryPicker value={categoryId} categories={expenseCategories} onChange={setCategoryId} error={errors.category} />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButton}>{existing.length > 0 ? 'Do not add' : 'Cancel'}</button>
          <button type="submit" className={primaryButton}>{existing.length > 0 ? 'Add another' : 'Add'}</button>
        </div>
      </form>
    </Modal>
  );
}

/** An order that has its payment, or was dismissed. */
function Settled({ look, actions }) {
  const { order, joinedTxn, joinedMessage } = look;
  const [isAsking, setIsAsking] = useState(false);
  const [viewing, setViewing] = useState(null);
  const isJoined = order.order_state === 'joined';

  let payment = null;
  if (joinedTxn) payment = paymentFromTransaction(joinedTxn, joinedTxn.payment_messages[0]);
  else if (joinedMessage) payment = paymentFromMessage(joinedMessage);
  if (!payment) {
    return order.status === 'ignored' && <p className="text-xs text-gray-400">This order was dismissed.</p>;
  }

  function closeTransaction() {
    setViewing(null);
    actions.reload();
  }

  return (
    <Question
      title={isJoined ? 'Added to a payment' : 'Added as a payment'}
      text={payment.isInReview ? 'It becomes part of the transaction when you confirm the payment.' : ''}
    >
      <div className="rounded-lg bg-gray-50 px-3 py-2.5 text-xs text-gray-500">
        <p className="text-gray-800">
          <span className="font-semibold tabular-nums">{formatINR(payment.amount)}</span>{' · '}{payment.title}
        </p>
        <p>{[paymentMoment(payment), ...aboutPayment(payment)].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="flex gap-2">
        {joinedTxn && (
          <button type="button" disabled={actions.busy} onClick={() => setViewing(joinedTxn)} className={`flex-1 ${secondaryButton}`}>
            Open the transaction
          </button>
        )}
        {isJoined && (
          <button type="button" disabled={actions.busy} onClick={() => setIsAsking(true)} className={`flex-1 ${secondaryButton}`}>
            Not this payment
          </button>
        )}
      </div>
      {isAsking && (
        <ConfirmDialog
          title="Not this payment?"
          text={joinedTxn?.order ? removeOrderWords(joinedTxn) : 'The payment loses what it has from the order. The order goes back to Review.'}
          action="Remove"
          onConfirm={actions.remove}
          onClose={() => setIsAsking(false)}
        />
      )}
      <Modal isOpen={viewing !== null} onClose={closeTransaction} title="Transaction Details">
        {viewing && <TransactionDetail transaction={viewing} onClose={closeTransaction} onSelectTransaction={setViewing} />}
      </Modal>
    </Question>
  );
}
