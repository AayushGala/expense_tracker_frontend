import { useState } from 'react';
import api from '../../api/client';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { isDateClosed } from '../../utils/bookClose';
import {
  ORDER_REMOVED, canChangeOrder, joinBody, orderAddedText, removeOrderWords, takesOrder,
} from '../../utils/orders';
import ConfirmDialog from '../common/ConfirmDialog';
import OrderContent from './OrderContent';
import { OrderPicker } from './PairPicker';

const quietButton = 'rounded-xl border border-gray-200 px-3.5 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50 transition-colors';

/**
 * The order of a transaction, with what can be done about it: add one, change
 * it, or take it away. `txn` is the detail from GET /api/transactions/{id}.
 * Each action is saved at once; `onChanged` is called after it.
 */
export default function TransactionOrder({ txn, onChanged }) {
  const { invalidate, closed_through } = useData();
  const toast = useToast();
  const [open, setOpen] = useState(null); // 'pick' | 'remove'
  const [busy, setBusy] = useState(false);

  const { order } = txn;
  if (!order && !takesOrder(txn)) return null;
  const canChange = canChangeOrder(txn, isDateClosed(txn.date, closed_through));

  async function act(action) {
    setBusy(true);
    try {
      toast.success(await action(), { duration: 7000 });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
      // Also when it was refused: then someone else has changed it.
      invalidate();
      onChanged?.();
    }
  }

  const give = (picked) => act(async () => orderAddedText(
    await api.joinOrder(picked.id, joinBody(picked, { transaction_id: txn.id })), Boolean(order),
  ));
  const remove = () => act(async () => {
    await api.unlinkOrder(order.message.id);
    return ORDER_REMOVED;
  });

  return (
    <section aria-label="Order">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-2">Order</p>
      <div className="rounded-xl ring-1 ring-gray-200 px-4 py-3">
        {order ? (
          <>
            <OrderContent order={order.message} paid={txn.amount} />
            {canChange && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => setOpen('pick')} className={quietButton}>Change order</button>
                <button type="button" disabled={busy} onClick={() => setOpen('remove')} className={quietButton}>Not this order</button>
              </div>
            )}
          </>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-gray-400">An app’s mail about what this payment bought</p>
            <button type="button" disabled={busy} onClick={() => setOpen('pick')} className={`shrink-0 ${quietButton}`}>Add an order</button>
          </div>
        )}
      </div>

      {open === 'pick' && <OrderPicker txn={txn} onPick={give} onClose={() => setOpen(null)} />}
      {open === 'remove' && (
        <ConfirmDialog
          title="Not this order?"
          text={removeOrderWords(txn)}
          action="Remove"
          onConfirm={remove}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}
