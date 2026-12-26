import { orderStateLabel } from '../../utils/orders';
import { effectiveSmsStatus } from '../../utils/sms';

const STYLES = {
  pending:   'bg-gray-100 text-gray-600 ring-gray-200/60',
  parsed:    'bg-brand text-white ring-brand/20',
  confirmed: 'bg-accent-light text-brand ring-accent/30',
  failed:    'bg-rose-100 text-rose-700 ring-rose-200/60',
  ignored:   'bg-gray-50 text-gray-400 ring-gray-200/60',
  held:      'bg-gray-50 text-gray-500 ring-gray-200/60',
};

const LABELS = {
  pending:   'Pending',
  parsed:    'Parsed',
  confirmed: 'Confirmed',
  failed:    'Failed',
  ignored:   'Ignored',
  held:      'Held',
};

/** Where a message stands. An order says so in its own words. */
export default function SMSStatusBadge({ message, className = '' }) {
  const orderLabel = orderStateLabel(message);
  // An order beside a payment in review is held, but it has found its payment.
  const status = orderLabel && message.order_state === 'joined' ? 'confirmed' : effectiveSmsStatus(message);
  const style = STYLES[status] ?? 'bg-gray-50 text-gray-600 ring-gray-200/60';
  const label = orderLabel ?? LABELS[status] ?? status;
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-lg px-2 py-0.5 text-[11px] font-semibold ring-1 ${style} ${className}`}
    >
      {label}
    </span>
  );
}
