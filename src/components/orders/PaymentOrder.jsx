import { useState } from 'react';
import api from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { useApiResource } from '../../hooks/useApiResource';
import { ORDER_REMOVED } from '../../utils/orders';
import ConfirmDialog from '../common/ConfirmDialog';
import OrderContent from './OrderContent';

/** The order that stands beside a payment still in review (`order_message_id`). */
export default function PaymentOrder({ orderId, onChanged }) {
  const toast = useToast();
  const { data: order } = useApiResource(() => api.getMessage(orderId), [orderId]);
  const [isAsking, setIsAsking] = useState(false);
  if (!order) return null;

  async function remove() {
    try {
      await api.unlinkOrder(orderId);
      toast.success(ORDER_REMOVED);
    } catch (err) {
      toast.error(err.message);
    }
    onChanged?.();
  }

  return (
    <section aria-label="Order" className="rounded-xl border border-gray-200 px-3.5 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-2">Order</p>
      <OrderContent order={order} />
      <div className="mt-2 flex items-center justify-between gap-3">
        <p className="text-xs text-gray-400">It becomes part of the transaction when you confirm the payment.</p>
        <button
          type="button"
          onClick={() => setIsAsking(true)}
          className="shrink-0 text-xs font-medium text-gray-500 hover:text-gray-700 hover:underline"
        >
          Not this order
        </button>
      </div>
      {isAsking && (
        <ConfirmDialog
          title="Not this order?"
          text="The payment loses what it has from the order. The order goes back to Review."
          action="Remove"
          onConfirm={remove}
          onClose={() => setIsAsking(false)}
        />
      )}
    </section>
  );
}
