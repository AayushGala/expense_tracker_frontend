import { useState } from 'react';
import { formatINR } from '../../utils/formatters';
import { momentLabel, orderName, orderPlace, paidWords } from '../../utils/orders';

const FOLDED_LINES = 6;

/** The mail of an order: its first lines, and all of it on request. */
export function OrderMail({ order }) {
  const [showsAll, setShowsAll] = useState(false);
  const lines = (order.body ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
  const isLong = lines.length > FOLDED_LINES;
  if (lines.length === 0) return null;
  return (
    <div className="rounded-xl bg-gray-50 border border-gray-100 px-3.5 py-3 text-[13px] leading-relaxed text-gray-700">
      <p className={`whitespace-pre-line break-words ${showsAll ? 'max-h-72 overflow-y-auto' : 'line-clamp-6'}`}>
        {(showsAll ? lines : lines.slice(0, FOLDED_LINES)).join('\n')}
      </p>
      {isLong && (
        <button
          type="button"
          onClick={() => setShowsAll(!showsAll)}
          className="mt-1 text-xs font-medium text-accent hover:underline"
        >
          {showsAll ? 'Hide the mail' : 'Show full mail'}
        </button>
      )}
    </div>
  );
}

/** What was ordered, from where and when; `paid` is what the payment was, when it is known. */
export default function OrderContent({ order, paid, showOwner = true }) {
  const about = [
    orderPlace(order),
    showOwner && order.owner && `${order.owner}’s order`,
    order.received_at && `Mail came ${momentLabel(order.received_at).replace(/^Today/, 'today')}`,
  ].filter(Boolean).join(' · ');
  const difference = paidWords(order.parsed_amount, paid);
  return (
    <div className="space-y-2">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-900 break-words">{orderName(order)}</p>
          <p className="text-xs text-gray-400 mt-0.5">{about}</p>
        </div>
        {order.parsed_amount != null && (
          <p className="shrink-0 text-sm font-semibold text-gray-900 tabular-nums">{formatINR(order.parsed_amount)}</p>
        )}
      </div>
      {difference && <p className="text-xs text-gray-500">{difference}</p>}
      <OrderMail order={order} />
    </div>
  );
}
