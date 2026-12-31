import { dayLabel } from './orders';
import { inIndia, isoDay } from './today';

/**
 * `transaction_id` is the source of truth for "is this SMS linked to a
 * transaction." `status` can drift — e.g. if the linked transaction is
 * deleted, Django's SET_NULL nulls the FK but leaves `status='confirmed'`.
 * Anywhere the UI displays a status or decides which actions to show, derive
 * from this helper instead of reading `sms.status` directly.
 */
export function effectiveSmsStatus(sms) {
  if (!sms) return null;
  if (sms.transaction_id) return 'confirmed';
  if (sms.status === 'confirmed') {
    return sms.parsed_amount != null ? 'parsed' : 'pending';
  }
  return sms.status;
}

/** 'sms' → 'SMS', 'email' → 'Email'. */
export function sourceLabel(source) {
  if (source === 'sms') return 'SMS';
  if (source === 'email') return 'Email';
  return source ?? '';
}

// What became of a message, in the words of the phone app.
const STATUS_LABELS = {
  pending: 'Waiting for the parser',
  parsed: 'In Review',
  confirmed: 'Added',
  failed: 'Could not be read',
  ignored: 'Ignored',
  // Kept but not parsed, because "Use SMS" is off.
  held: 'On hold',
};

export const STATUS_OPTIONS = Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }));

/** The label of `status`, which is the message's effectiveSmsStatus. */
export function statusLabel(status, message) {
  // The server's note begins so when its model, and not a person, put it aside.
  if (status === 'ignored' && message?.parse_note?.startsWith('Not a transaction')) return 'Not a transaction';
  return STATUS_LABELS[status] ?? status;
}

/** Messages under the day they came, in the order they are in: [{ day, label, messages }]. */
export function messageDays(messages, today = inIndia()) {
  const days = [];
  for (const message of messages) {
    const at = inIndia(message.received_at);
    const day = message.received_at && !Number.isNaN(at.getTime()) ? isoDay(at) : '';
    if (days.at(-1)?.day !== day) days.push({ day, label: day ? dayLabel(day, today) : 'No date', messages: [] });
    days.at(-1).messages.push(message);
  }
  return days;
}

/** "12:42" */
export function timeLabel(receivedAt) {
  const at = inIndia(receivedAt);
  if (!receivedAt || Number.isNaN(at.getTime())) return '';
  return at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}
