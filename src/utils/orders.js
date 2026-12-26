import { D } from './money';
import { formatINR, transactionTitle, transactionTypeLabel } from './formatters';

// An app's order mail says what was bought, the bank's message which account
// paid. The tracker joins the two into one transaction. The payment is the
// transaction, and an order only adds its details to it: every text says it
// so. "Order" is what was bought, "payment" is what the bank says. The words
// are those of the phone app. Pure functions, tested in orders.test.js.

/** `order_state` of an order without a payment. */
export const OPEN_ORDER_STATES = ['waiting', 'probable', 'several', 'unpaid'];

/** Every order that is not a payment itself ('paid': a wallet that no bank reports). */
export const ORDER_STATES = [...OPEN_ORDER_STATES, 'joined', 'booked'];

export const isOrder = (message) => ORDER_STATES.includes(message?.order_state);

/** An order that still needs its payment. A dismissed one keeps its last state. */
export const isOpenOrder = (message) =>
  OPEN_ORDER_STATES.includes(message?.order_state) && ['held', 'parsed'].includes(message.status);

/** Where an order stands, in words; null when the message's own status says it. */
export function orderStateLabel(message) {
  if (!isOrder(message)) return null;
  if (message.order_state === 'joined') return 'Added to a payment';
  if (message.order_state === 'booked') return 'Added as a payment';
  if (!isOpenOrder(message)) return null;
  return message.order_state === 'waiting' ? 'Waiting for its payment' : 'Needs review';
}

/** The two tabs of Review. */
export function splitReview(messages) {
  return {
    payments: messages.filter((m) => !isOrder(m)),
    orders: messages.filter(isOrder),
  };
}

/**
 * What the messages list can be narrowed to. `statuses` go along unless others
 * were chosen: a dismissed order keeps its state.
 */
export const ORDER_FILTERS = [
  { value: 'all', label: 'Orders only', states: [...ORDER_STATES, 'paid'], statuses: [] },
  { value: 'waiting', label: 'Waiting for its payment', states: ['waiting'], statuses: ['held'] },
  { value: 'review', label: 'Orders to review', states: ['probable', 'several', 'unpaid'], statuses: ['parsed'] },
  { value: 'joined', label: 'Added to a payment', states: ['joined'], statuses: [] },
  { value: 'booked', label: 'Added as a payment', states: ['booked'], statuses: [] },
];

// ---- names and days ----

const DOMAIN_ENDINGS = new Set(['com', 'in', 'co', 'net', 'org', 'bank', 'io', 'app']);

/** "alerts@mail.examplebank.co.in" → "EXAMPLEBANK", "VM-HDFCBK-T" → "HDFCBK". */
export function senderName(sender) {
  const text = (sender ?? '').trim();
  const domain = text.split('@')[1];
  if (!domain) return text.match(/^[A-Za-z]{2}-([^-]+)(?:-[A-Za-z])?$/)?.[1] ?? (text || 'Bank message');
  const parts = domain.split('.').filter((part) => !DOMAIN_ENDINGS.has(part.toLowerCase()));
  return (parts.at(-1) ?? domain).toUpperCase();
}

const same = (a, b) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

/** What was ordered from: the shop, else the app. */
export const orderName = (order) =>
  (order.merchant ?? '').trim() || (order.platform ?? '').trim() || senderName(order.sender);

/** The app, unless orderName says it already. */
export const orderPlace = (order) => (same(order.platform, orderName(order)) ? '' : (order.platform ?? '').trim());

const pad = (n) => String(n).padStart(2, '0');
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const asDate = (day) => new Date(`${day}T00:00:00`);

/** "10 Dec" */
export const shortDay = (day) => asDate(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** "Today, 22 Dec", "Yesterday, 21 Dec", "Sat, 19 Dec", "5 Dec 2025" */
export function dayLabel(day, today = new Date()) {
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (day === isoDay(today)) return `Today, ${shortDay(day)}`;
  if (day === isoDay(yesterday)) return `Yesterday, ${shortDay(day)}`;
  const date = asDate(day);
  if (date.getFullYear() !== today.getFullYear()) return `${shortDay(day)} ${date.getFullYear()}`;
  return `${date.toLocaleDateString('en-GB', { weekday: 'short' })}, ${shortDay(day)}`;
}

/** "Today 12:42", "19 Dec 12:42" */
export function momentLabel(receivedAt, today = new Date()) {
  const at = new Date(receivedAt);
  if (!receivedAt || Number.isNaN(at.getTime())) return '';
  const day = isoDay(at);
  return `${day === isoDay(today) ? 'Today' : shortDay(day)} ${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

const messageDay = (message) =>
  message.parsed_date ?? (message.received_at ? isoDay(new Date(message.received_at)) : null);

const daysBetween = (a, b) => (a && b ? Math.abs(Math.round((asDate(a) - asDate(b)) / 86400000)) : null);

// ---- payments an order may belong to ----

const kindOf = (type) => (!type || type === 'expense' ? '' : transactionTypeLabel(type));

/**
 * A payment as it is shown beside an order: from a transaction (row or
 * detail). `message` is the bank's message for it, when known.
 */
export function paymentFromTransaction(txn, message) {
  return {
    ref: { transaction_id: txn.id },
    title: transactionTitle(txn, message),
    amount: D(txn.amount),
    day: txn.date,
    // When the bank's message came, which tells two payments of one day apart.
    told: message?.received_at ?? '',
    // The account for what people owe comes before the one that paid.
    account: txn.account_names?.at(-1) ?? '',
    owner: txn.owner ?? '',
    kind: kindOf(txn.type),
    isInReview: false,
    isClosed: false,
    isPart: false,
    // It has an order already, which goes back to review when it gets another.
    hasOrder: Boolean(txn.has_order),
  };
}

/** From a bank's message that is itself still in review. */
export function paymentFromMessage(message) {
  return {
    ref: { message_id: message.id },
    title: (message.merchant ?? '').trim() || senderName(message.sender),
    amount: D(message.parsed_amount),
    day: messageDay(message),
    told: message.received_at ?? '',
    account: message.parsed_account_name ?? '',
    owner: message.owner ?? '',
    kind: '',
    isInReview: true,
    isClosed: false,
    isPart: false,
    hasOrder: false,
  };
}

/** A suggestion of the server. `detail` or `message` is what it leaves out, null when that did not load. */
export function paymentFromCandidate(candidate, detail, message) {
  let base;
  if (detail) base = paymentFromTransaction(detail, message ?? detail.payment_messages?.[0]);
  else if (message) base = paymentFromMessage(message);
  else base = { title: (candidate.description ?? '').trim() || 'A payment', told: '', kind: '', hasOrder: false };
  return {
    ...base,
    ref: candidate.message_id != null
      ? { message_id: candidate.message_id } : { transaction_id: candidate.transaction_id },
    amount: D(candidate.amount),
    day: candidate.date,
    account: candidate.account_names?.at(-1) ?? base.account ?? '',
    owner: candidate.owner ?? '',
    isInReview: candidate.message_id != null,
    isClosed: candidate.closed,
    isPart: candidate.part_payment,
  };
}

/** A transaction of the order's amount that the tracker did not take for its payment. */
export function paymentFromDuplicate(duplicate, detail) {
  const txn = detail ?? duplicate;
  return paymentFromTransaction(txn, detail?.payment_messages?.[0]);
}

export function canBePaymentOfOrder(message) {
  return !message.order_state && message.order_message_id == null && message.status === 'parsed'
    && message.parsed_amount != null && message.parsed_direction === 'debit'
    && (!message.parsed_type || message.parsed_type === 'expense');
}

const possessive = (owner, thing) => (owner ? `${owner}’s ${thing}` : thing);

/** "Asha’s HSBC Card"; two people can have an account of the same name. */
export function accountWords(payment) {
  if (!payment.account) return payment.owner ? `${payment.owner}’s payment` : '';
  return possessive(payment.owner, payment.account);
}

/** "Today 12:42", or without a message of the bank's the day alone. */
export function paymentMoment(payment, today = new Date()) {
  if (payment.told && isoDay(new Date(payment.told)) === payment.day) return momentLabel(payment.told, today);
  return payment.day ? dayLabel(payment.day, today) : '';
}

/** "Split Expense", "Asha’s HSBC Card", "in review" */
export const aboutPayment = (payment) =>
  [payment.kind, accountWords(payment), payment.isInReview ? 'in review' : ''].filter(Boolean);

/** "₹1.06 apart", "Same amount" */
export function apartWords(total, paid) {
  if (total == null || D(total).eq(D(paid))) return 'Same amount';
  return `${formatINR(D(total).minus(D(paid)).abs())} apart`;
}

/** So far apart that a slip of the finger is likelier than a discount. */
export const isFarApart = (total, paid) =>
  total != null && paid != null && D(total).minus(D(paid)).abs().times(10).gt(D(total));

/** The one thing to look at before saying that `payment` is `order`'s. */
export function reasonFor(order, payment) {
  if (payment.isPart) return 'Paid in part';
  const apart = apartWords(order.parsed_amount, payment.amount);
  const payer = payment.owner && order.owner && !same(payment.owner, order.owner) ? payment.owner : '';
  if (!payer) return apart;
  return apart === 'Same amount' ? `${payer}’s payment` : `${apart} · ${payer}’s`;
}

/** What else there is to know before the two are joined. */
export function notesFor(order, payment) {
  return [
    payment.isPart && `The bank charged ${formatINR(payment.amount)}${order.parsed_amount != null ? ` of ${formatINR(order.parsed_amount)}` : ''}. Points or a coupon may have paid the rest.`,
    payment.isClosed
      ? 'The books are closed for that day, so nothing in the payment changes.'
      : order.order_state === 'several' && 'Another order fits this payment too.',
    payment.isInReview && 'This payment is in review too, under Payments.',
  ].filter(Boolean);
}

/** "this order of ₹345.00" */
export const thisOrder = (order) =>
  `this order${order.parsed_amount != null ? ` of ${formatINR(order.parsed_amount)}` : ''}`;

/** The heading on an order that no payment fits; `existing` has its amount all the same. */
export function noPaymentTitle(order, existing) {
  if (existing.length > 0) return 'Already in your books?';
  return order.order_state === 'waiting' ? 'No payment yet' : 'No payment found';
}

/** Said before an order is added as a payment of its own; '' when nothing has its amount. */
export function alreadyThereWords(existing) {
  if (existing.length === 0) return '';
  const [one] = existing;
  if (existing.length > 1) return `${existing.length} entries of ${formatINR(one.amount)} are already in your books.`;
  let what = 'A payment';
  if (one.kind === 'Investment') what = 'An investment';
  else if (one.kind && one.kind !== transactionTypeLabel('split_expense')) what = `A ${one.kind.toLowerCase()}`;
  return `${what} of ${formatINR(one.amount)} on ${shortDay(one.day)} is already in your books: ${one.title}.`;
}

/** "Paid ₹429.00, ₹1.06 less than the order"; '' when they are the same. */
export function paidWords(total, paid) {
  if (total == null || paid == null || D(total).eq(D(paid))) return '';
  const apart = D(total).minus(D(paid));
  return `Paid ${formatINR(paid)}, ${formatINR(apart.abs())} ${apart.gt(0) ? 'less' : 'more'} than the order`;
}

// ---- picking the other half by hand ----
//
// A pick is one line to choose: { value, key, title, amount, day, moment,
// about, apart, daysApart, linked, question }. `question` is asked before it is
// taken: { title, text, action }.

/** "₹1.06 apart · 3 days"; a day is what mails usually differ by. */
export function difference(pick) {
  const isApart = pick.apart != null && !D(pick.apart).isZero();
  return [
    isApart && `${formatINR(pick.apart)} apart`,
    pick.daysApart > 1 && `${pick.daysApart} days${isApart ? '' : ' apart'}`,
  ].filter(Boolean).join(' · ');
}

export function matchesPick(pick, typed) {
  const text = typed.trim().toLowerCase();
  const amount = pick.amount != null ? [formatINR(pick.amount), D(pick.amount).toFixed(2)] : [];
  return [pick.title, pick.linked, ...pick.about, ...amount].some((part) => (part ?? '').toLowerCase().includes(text));
}

/** A payment for `order`. */
export function pickPayment(payment, order, today = new Date()) {
  const total = order.parsed_amount;
  const isFar = isFarApart(total, payment.amount);
  const apart = isFar
    ? `The order was ${formatINR(total)}, and ${payment.title} was ${formatINR(payment.amount)}: ${apartWords(total, payment.amount)}.`
    : '';
  let question = null;
  if (payment.hasOrder) {
    question = {
      title: 'Change its order?',
      text: [`${payment.title}, ${formatINR(payment.amount)}, has an order already. That order goes back to Review.`, apart].filter(Boolean).join(' '),
      action: 'Change order',
    };
  } else if (isFar) {
    question = { title: 'Is this the payment?', text: apart, action: 'Same payment' };
  }
  return {
    value: payment,
    key: JSON.stringify(payment.ref),
    title: payment.title,
    amount: payment.amount,
    day: payment.day,
    moment: paymentMoment(payment, today),
    about: [...aboutPayment(payment), payment.hasOrder ? 'has an order' : ''].filter(Boolean),
    apart: total != null ? D(total).minus(payment.amount).abs() : null,
    daysApart: daysBetween(payment.day, messageDay(order)),
    linked: '',
    question,
  };
}

/** "the payment of ₹429.00 · 10 Dec · Asha’s Blue Card", for `linked_to` and `moved_from`. */
export function paymentWords(payment) {
  const account = (payment.account ?? '').trim();
  return [
    `${!account && payment.owner ? `${payment.owner}’s` : 'the'} payment of ${formatINR(payment.amount)}`,
    payment.date && shortDay(payment.date),
    account && possessive(payment.owner, account),
  ].filter(Boolean).join(' · ');
}

/** An order for transaction `txn`, from GET /api/transactions/{id}/orders. */
export function pickOrder(order, txn, today = new Date()) {
  const total = order.parsed_amount;
  const day = messageDay(order);
  const name = orderName(order);
  const isFar = isFarApart(total, txn.amount);
  const goesBack = txn.order ? 'The order it has now goes back to Review.' : '';
  let question = null;
  if (order.linked_to) {
    question = {
      title: 'Move this order?',
      text: [
        `From ${paymentWords(order.linked_to)}.`,
        isFar && `The amounts are ${apartWords(total, txn.amount)}.`,
        goesBack,
      ].filter(Boolean).join(' '),
      action: 'Move',
    };
  } else if (isFar) {
    question = {
      title: 'Is this the order?',
      text: [`The payment was ${formatINR(txn.amount)}, and ${name} was ${formatINR(total)}: ${apartWords(total, txn.amount)}.`, goesBack].filter(Boolean).join(' '),
      action: 'Add the order',
    };
  }
  // The payment's description is mostly the order's own name, so it is said
  // only when it adds something.
  const description = order.linked_to?.description?.trim();
  return {
    value: order,
    key: String(order.id),
    title: name,
    amount: total != null ? D(total) : null,
    day,
    moment: order.received_at && isoDay(new Date(order.received_at)) === day
      ? momentLabel(order.received_at, today) : (day ? dayLabel(day, today) : ''),
    about: [orderPlace(order), order.owner ? `${order.owner}’s order` : ''].filter(Boolean),
    apart: order.amount_apart ?? null,
    daysApart: order.days_apart ?? null,
    linked: order.linked_to
      ? [`Added to ${paymentWords(order.linked_to)}`, description && !same(description, name) ? description : ''].filter(Boolean).join(' · ')
      : '',
    question,
  };
}

/** The orders that `txn` can be given, in two groups; empty when there is none at all. */
export function orderGroups(orders, txn, today = new Date()) {
  const picks = orders.filter((o) => o.linked_to?.id !== txn.id).map((o) => pickOrder(o, txn, today));
  if (picks.length === 0) return [];
  const linked = picks.filter((p) => p.value.linked_to);
  return [
    { title: 'Not added to a payment', picks: picks.filter((p) => !p.value.linked_to), none: 'Every order has its payment.' },
    ...(linked.length > 0 ? [{ title: 'Added to another payment', picks: linked, none: '' }] : []),
  ];
}

/**
 * Up to three picks of about the same week and nearly the same amount as the
 * other half, then all others under their day, newest first.
 */
export function pickSections(amount, picks, today = new Date()) {
  const near = amount == null ? [] : picks
    .filter((p) => p.amount != null && p.apart != null && p.daysApart != null && p.daysApart <= 7 && !isFarApart(amount, p.amount))
    .sort((a, b) => D(a.apart).comparedTo(D(b.apart)) || a.daysApart - b.daysApart)
    .slice(0, 3);
  const days = new Map();
  for (const pick of picks.filter((p) => !near.includes(p)).sort((a, b) => (b.day ?? '').localeCompare(a.day ?? ''))) {
    if (!days.has(pick.day)) days.set(pick.day, []);
    days.get(pick.day).push(pick);
  }
  return [
    ...(near.length > 0 ? [{ heading: `Closest to ${formatINR(amount)}`, isClosest: true, picks: near }] : []),
    ...[...days].map(([day, list]) => ({ heading: day ? dayLabel(day, today) : 'No date', isClosest: false, picks: list })),
  ];
}

// ---- a transaction and its order ----

/** Whether a transaction is a payment that an order can belong to. */
export const takesOrder = (txn) => txn.type === 'expense' || txn.type === 'split_expense';

/**
 * Whether its order can be changed or taken away. Not when it was made from
 * the order, and in closed books only while that changes nothing.
 */
export const canChangeOrder = (txn, isClosed) =>
  txn.order?.message.order_state === 'joined' && (!isClosed || txn.order.fields.length === 0);

/** What joining `order` with the payment `ref` asks of the API. */
export const joinBody = (order, ref) => (order.linked_to && ref.transaction_id ? { ...ref, move: true } : ref);

/** What became of it: `joined` is the API's answer, `hadOrder` whether another order had to go. */
export function orderAddedText(joined, hadOrder) {
  return [
    hadOrder ? 'Order changed.' : 'Order added to the payment.',
    joined.moved_from && `It was moved from ${paymentWords(joined.moved_from)}.`,
    hadOrder && 'The earlier order is in Review.',
  ].filter(Boolean).join(' ');
}

export const ORDER_REMOVED = 'Order removed. It is in Review, under Orders.';

/** What becomes of a transaction when its order is taken away. */
export function removeOrderWords(txn) {
  const { fields, before } = txn.order;
  const back = 'The order goes back to Review.';
  if (fields.length === 0) return `The payment stays as it is. ${back}`;
  if (!fields.includes('category')) return `The payment loses what it has from the order. ${back}`;
  if (!before.category) return `The payment stays in ${txn.category_name} until you change it. ${back}`;
  return `The category goes back to ${before.category}, and the order to Review.`;
}
