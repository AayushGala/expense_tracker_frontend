import { useMemo, useState } from 'react';
import api from '../../api/client';
import { useApiResource } from '../../hooks/useApiResource';
import { formatINR } from '../../utils/formatters';
import { inputClass } from '../../utils/formStyles';
import {
  canBePaymentOfOrder, difference, matchesPick, orderGroups,
  paymentFromMessage, paymentFromTransaction, pickPayment, pickSections,
} from '../../utils/orders';
import LoadingSpinner from '../common/LoadingSpinner';
import Modal from '../common/Modal';
import { inIndia, isoDay } from '../../utils/today';

function PickLine({ pick, isClosest, onPick }) {
  // The others stand under their day, and that they are apart goes without saying.
  const about = [isClosest && pick.moment, ...pick.about].filter(Boolean).join(' · ');
  const note = isClosest ? difference(pick) : '';
  return (
    <button
      type="button"
      onClick={onPick}
      className="w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-gray-50 transition-colors"
    >
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-gray-900">{pick.title}</span>
        {about && <span className="block text-xs text-gray-400">{about}</span>}
        {pick.linked && <span className="block text-xs text-gray-500">{pick.linked}</span>}
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-sm font-semibold text-gray-900 tabular-nums">
          {pick.amount != null ? formatINR(pick.amount) : '—'}
        </span>
        {note && <span className="block text-[11px] text-amber-600">{note}</span>}
      </span>
    </button>
  );
}

/**
 * Picks the other half of what came to `amount`. `load` gives groups of picks
 * (utils/orders); some have a question, asked here before they are taken.
 */
function PairPicker({ title, amount, searchHint, emptyTitle, emptyText, load, onPick, onClose }) {
  const [search, setSearch] = useState('');
  const [asked, setAsked] = useState(null);
  const { data: groups, isLoading, error, refetch } = useApiResource(load, []);

  const shown = useMemo(() => {
    const typed = search.trim();
    return (groups ?? [])
      .map((group) => ({
        ...group,
        sections: pickSections(amount, typed ? group.picks.filter((p) => matchesPick(p, typed)) : group.picks),
      }))
      // While searching, a list without a match goes.
      .filter((group) => !typed || group.sections.length > 0);
  }, [groups, search, amount]);

  function take(pick) {
    onClose();
    onPick(pick.value);
  }

  if (asked) {
    return (
      <Modal isOpen onClose={() => setAsked(null)} title={asked.question.title}>
        <p className="text-sm text-gray-600">{asked.question.text}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setAsked(null)}
            className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50 transition-colors"
          >
            Back
          </button>
          <button
            type="button"
            onClick={() => take(asked)}
            className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover transition-colors"
          >
            {asked.question.action}
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal isOpen onClose={onClose} title={amount != null ? `${title} for ${formatINR(amount)}` : title}>
      {error ? (
        <div className="py-8 text-center text-sm text-rose-600">
          <p>{error.message}</p>
          <button type="button" onClick={refetch} className="mt-2 font-medium text-accent hover:underline">Try again</button>
        </div>
      ) : isLoading || !groups ? (
        <div className="flex justify-center py-10"><LoadingSpinner /></div>
      ) : groups.length === 0 ? (
        <div className="py-10 text-center">
          <p className="text-sm font-semibold text-gray-700">{emptyTitle}</p>
          <p className="mt-1 text-xs text-gray-400">{emptyText}</p>
        </div>
      ) : (
        <div className="space-y-4">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={searchHint}
            aria-label={searchHint}
            className={inputClass}
          />
          {shown.length === 0 && <p className="text-sm text-gray-400">Nothing matches.</p>}
          {shown.map((group) => (
            <section key={group.title}>
              {group.title && <h3 className="text-sm font-bold text-gray-900">{group.title}</h3>}
              {group.sections.length === 0 && <p className="mt-1 text-xs text-gray-400">{group.none}</p>}
              {group.sections.map((section) => (
                <div key={section.heading} className="mt-2">
                  <p className="text-xs font-semibold text-gray-400">{section.heading}</p>
                  <div className="-mx-3">
                    {section.picks.map((pick) => (
                      <PickLine
                        key={pick.key}
                        pick={pick}
                        isClosest={section.isClosest}
                        onPick={() => (pick.question ? setAsked(pick) : take(pick))}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>
      )}
    </Modal>
  );
}

/** The orders without a payment, then those of other payments, to give `txn` the one it paid for. */
export function OrderPicker({ txn, onPick, onClose }) {
  return (
    <PairPicker
      title="Pick the order"
      amount={txn.amount}
      searchHint="Search by name or amount"
      emptyTitle="No orders yet"
      emptyText="Orders from your mails show up here."
      load={async () => orderGroups(await api.getOrdersFor(txn.id), txn)}
      onPick={onPick}
      onClose={onClose}
    />
  );
}

const PICK_DAYS = 45;

/** The spending of the weeks around `order`, also what is still in review, to join it with one that it did not find by itself. */
async function paymentsFor(order) {
  const from = inIndia(order.received_at);
  from.setDate(from.getDate() - PICK_DAYS);
  const spending = new URLSearchParams({ date_from: isoDay(from), page_size: '200' });
  spending.append('type', 'expense');
  spending.append('type', 'split_expense');
  const [transactions, inReview] = await Promise.all([
    api.getTransactions(spending),
    api.getMessages(new URLSearchParams({ status: 'parsed', page_size: '200' })),
  ]);
  const payments = [
    ...inReview.results.filter(canBePaymentOfOrder).map(paymentFromMessage),
    ...transactions.results.map((txn) => paymentFromTransaction(txn)),
  ];
  return payments.length > 0 ? [{ title: '', picks: payments.map((p) => pickPayment(p, order)), none: '' }] : [];
}

export function PaymentPicker({ order, onPick, onClose }) {
  return (
    <PairPicker
      title="Pick the payment"
      amount={order.parsed_amount}
      searchHint="Search by name, account or amount"
      emptyTitle="No payments to pick from"
      emptyText="There is no payment in the weeks around this order."
      load={() => paymentsFor(order)}
      onPick={onPick}
      onClose={onClose}
    />
  );
}
