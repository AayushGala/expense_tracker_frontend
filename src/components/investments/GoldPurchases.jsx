import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/client';
import ConfirmDialog from '../common/ConfirmDialog';
import LoadingSpinner from '../common/LoadingSpinner';
import PaymentsWithoutGrams from './PaymentsWithoutGrams';
import { useToast } from '../../context/ToastContext';
import { formatINR } from '../../utils/formatters';
import { formatUnits, fullDay } from '../../utils/investments';

/**
 * Every purchase of gold, newest first, with what was paid, and the payments
 * without grams. What came of the gold is told of all of it, not of each. `gold` is the resource of both.
 */
export default function GoldPurchases({ gold, money, hidden, onAdd, onChanged }) {
  const toast = useToast();
  const [doomed, setDoomed] = useState(null); // the purchase that is about to be deleted
  const { data, error, refetch } = gold;
  const purchases = data?.purchases;
  const withoutGrams = data?.without_grams ?? [];

  async function remove(id) {
    try {
      await api.deleteGoldPurchase(id);
      toast.success('Purchase deleted');
    } catch (err) {
      toast.error(err.message);
    }
    onChanged();
  }

  return (
    <>
      {withoutGrams.length > 0 && <PaymentsWithoutGrams payments={withoutGrams} money={money} onChanged={onChanged} />}
      <section aria-label="Purchases">
        <div className="mb-1 flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-gray-900">
            Purchases
            {purchases?.length > 0 && <span className="ml-1.5 text-xs font-medium text-gray-400">{purchases.length}</span>}
          </h3>
          <button type="button" onClick={onAdd} className="-mr-2 rounded-lg px-2 py-1.5 text-sm font-semibold text-accent hover:underline">
            Add purchase
          </button>
        </div>
        {error && (
          <p className="py-3 text-sm text-rose-600">
            {error.message} <button type="button" onClick={refetch} className="font-semibold underline">Try again</button>
          </p>
        )}
        {!purchases && !error && <div className="flex justify-center py-6"><LoadingSpinner /></div>}
        {purchases?.length > 0 && (
          <ul className="divide-y divide-gray-100 tabular-nums">
            {purchases.map((p) => (
              <Purchase key={p.id} purchase={p} money={money} hidden={hidden} onDelete={() => setDoomed(p)} />
            ))}
          </ul>
        )}
        {doomed && (
          <ConfirmDialog
            title="Delete this purchase?"
            text={`${hidden ? 'Gold' : `${formatUnits(doomed.grams)} g`} bought on ${fullDay(doomed.date)}${hidden ? '' : ` for ${money(doomed.amount)}`}. This is for a mistake, not for gold that you sold.`}
            action="Delete"
            onConfirm={() => remove(doomed.id)}
            onClose={() => setDoomed(null)}
          />
        )}
      </section>
    </>
  );
}

const actionClass = '-ml-1 mt-0.5 rounded px-1 py-1 text-xs font-medium text-gray-400 transition-colors';

/**
 * A row like that of a trade in TradeList. One of a payment is changed there;
 * one that was entered by hand can be deleted.
 */
function Purchase({ purchase: p, money, hidden, onDelete }) {
  return (
    <li className="py-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 break-words text-sm font-medium text-gray-800">{hidden ? 'Bought' : `Bought ${formatUnits(p.grams)} g`}</p>
        {!hidden && <p className="shrink-0 text-sm font-semibold text-gray-900">{money(p.amount)}</p>}
      </div>
      <p className="mt-0.5 text-xs text-gray-400">{[fullDay(p.date), !hidden && `${formatINR(p.price)} a gram`].filter(Boolean).join(' · ')}</p>
      {p.transaction_id != null ? (
        <Link to={`/transactions/${p.transaction_id}/edit`} aria-label={`Open the payment of ${fullDay(p.date)}`} className={`inline-block ${actionClass} hover:text-gray-700`}>
          Open payment
        </Link>
      ) : (
        <button type="button" onClick={onDelete} aria-label={`Delete the purchase of ${fullDay(p.date)}`} className={`${actionClass} hover:text-rose-600`}>
          Delete
        </button>
      )}
    </li>
  );
}
