import { describe, it, expect } from 'vitest';
import {
  alreadyThereWords, canBePaymentOfOrder, canChangeOrder, dayLabel, difference, isOpenOrder, joinBody, matchesPick,
  noPaymentTitle, notesFor, orderAddedText, orderGroups, orderName, orderPlace, orderStateLabel, paidWords,
  paymentFromCandidate, paymentFromMessage, paymentFromTransaction, pickPayment, pickSections, reasonFor,
  removeOrderWords, senderName, splitReview, takesOrder,
} from './orders';

const TODAY = new Date(2026, 11, 12, 18, 0);
const at = (day, hour = 12) => new Date(`2026-12-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:49:00+05:30`).toISOString();

const order = (over = {}) => ({
  id: 1, status: 'parsed', order_state: 'unpaid', merchant: 'Swiggy', platform: 'Swiggy', sender: 'noreply@swiggy.in',
  owner: 'Asha', parsed_amount: '631.00', parsed_date: '2026-12-12', received_at: at(12), ...over,
});
const txn = (over = {}) => ({
  id: 7, type: 'expense', date: '2026-12-12', amount: '631.00', description: 'RAZ*SWIGGY', notes: '', owner: 'Asha',
  account_names: ['HSBC Card'], platform: '', category_name: 'Dining Out', has_order: false, order: null, ...over,
});

describe('orderStateLabel', () => {
  it.each([
    ['waiting', 'held', 'Waiting for its payment'],
    ['probable', 'parsed', 'Needs review'],
    ['several', 'parsed', 'Needs review'],
    ['unpaid', 'parsed', 'Needs review'],
    ['joined', 'confirmed', 'Added to a payment'],
    ['joined', 'held', 'Added to a payment'],
    ['booked', 'confirmed', 'Added as a payment'],
    ['unpaid', 'ignored', null], // dismissed: its status says it
    ['paid', 'confirmed', null], // a payment itself
    ['', 'held', null],
  ])('%s, %s', (order_state, status, label) => {
    expect(orderStateLabel({ order_state, status })).toBe(label);
  });
});

describe('the two tabs', () => {
  it('has orders apart, also those that found their payment; a wallet order is a payment', () => {
    const messages = ['', 'waiting', 'joined', 'paid', 'unpaid', 'booked'].map((order_state, id) => ({ id, order_state }));
    const { payments, orders } = splitReview(messages);
    expect(payments.map((m) => m.id)).toEqual([0, 3]);
    expect(orders.map((m) => m.id)).toEqual([1, 2, 4, 5]);
  });

  it('does not take a dismissed order for an open one', () => {
    expect(isOpenOrder(order())).toBe(true);
    expect(isOpenOrder(order({ status: 'ignored' }))).toBe(false);
  });
});

describe('names', () => {
  it('names an order after the shop, else the app, else the sender', () => {
    expect(orderName(order({ merchant: 'Meghana Foods' }))).toBe('Meghana Foods');
    expect(orderPlace(order({ merchant: 'Meghana Foods' }))).toBe('Swiggy');
    expect(orderPlace(order())).toBe('');
    expect(orderName(order({ merchant: '', platform: '' }))).toBe('SWIGGY');
  });

  it('reads the sender in one word', () => {
    expect(senderName('alerts@mail.examplebank.co.in')).toBe('EXAMPLEBANK');
    expect(senderName('VM-HDFCBK-T')).toBe('HDFCBK');
  });

  it('labels days', () => {
    expect(dayLabel('2026-12-12', TODAY)).toBe('Today, 12 Dec');
    expect(dayLabel('2026-12-11', TODAY)).toBe('Yesterday, 11 Dec');
    expect(dayLabel('2026-12-05', TODAY)).toBe('Sat, 5 Dec');
    expect(dayLabel('2025-12-05', TODAY)).toBe('5 Dec 2025');
  });
});

describe('a payment beside an order', () => {
  const candidate = (over = {}) => ({
    transaction_id: 7, message_id: null, date: '2026-12-12', amount: '629.00', closed: false, part_payment: false,
    owner: 'Asha', description: 'x', account_names: ['HSBC Card'], ...over,
  });

  it('calls out what sets them apart', () => {
    const reason = (over) => reasonFor(order(), paymentFromCandidate(candidate(over), null, null));
    expect(reason({ amount: '631.00' })).toBe('Same amount');
    expect(reason({})).toBe('₹2.00 apart');
    expect(reason({ amount: '631.00', owner: 'Ravi' })).toBe('Ravi’s payment');
    expect(reason({ owner: 'Ravi' })).toBe('₹2.00 apart · Ravi’s');
    expect(reason({ part_payment: true })).toBe('Paid in part');
  });

  it('says what else there is to know', () => {
    const closed = paymentFromCandidate(candidate({ closed: true }), null, null);
    expect(notesFor(order(), closed)).toEqual(['The books are closed for that day, so nothing in the payment changes.']);
    const inReview = paymentFromCandidate(candidate({ transaction_id: null, message_id: 9 }), null, null);
    expect(inReview.ref).toEqual({ message_id: 9 });
    expect(notesFor(order({ order_state: 'several' }), inReview)).toEqual([
      'Another order fits this payment too.', 'This payment is in review too, under Payments.',
    ]);
  });

  it('asks before the same amount is counted twice', () => {
    const one = paymentFromTransaction(txn({ type: 'investment', description: 'Index fund' }));
    expect(alreadyThereWords([one])).toBe('An investment of ₹631.00 on 12 Dec is already in your books: Index fund.');
    expect(alreadyThereWords([one, one])).toBe('2 entries of ₹631.00 are already in your books.');
    expect(alreadyThereWords([])).toBe('');
    expect(noPaymentTitle(order(), [one])).toBe('Already in your books?');
    expect(noPaymentTitle(order({ order_state: 'waiting' }), [])).toBe('No payment yet');
    expect(noPaymentTitle(order(), [])).toBe('No payment found');
  });

  it('knows which messages in review can be a payment', () => {
    const message = { order_state: '', order_message_id: null, status: 'parsed', parsed_amount: '5', parsed_direction: 'debit', parsed_type: '' };
    expect(canBePaymentOfOrder(message)).toBe(true);
    for (const over of [{ order_state: 'unpaid' }, { order_message_id: 3 }, { parsed_direction: 'credit' }, { parsed_type: 'transfer' }]) {
      expect(canBePaymentOfOrder({ ...message, ...over })).toBe(false);
    }
  });

  it('says what was paid when it differs', () => {
    expect(paidWords('430.06', '429.00')).toBe('Paid ₹429.00, ₹1.06 less than the order');
    expect(paidWords('631.00', '631')).toBe('');
  });
});

describe('picking a payment', () => {
  it('asks before a payment gives up its order, or when the amounts are far apart', () => {
    const pick = (over) => pickPayment(paymentFromTransaction(txn(over)), order(), TODAY);
    expect(pick({}).question).toBeNull();
    expect(pick({ has_order: true }).question).toMatchObject({ title: 'Change its order?', action: 'Change order' });
    expect(pick({ amount: '100.00' }).question.text).toContain('₹531.00 apart');
  });

  it('puts the closest first and the rest under their day, and finds by owner', () => {
    const picks = [
      txn({ id: 1, amount: '5000.00' }), txn({ id: 2, amount: '629.00', date: '2026-12-10' }),
      txn({ id: 3 }), txn({ id: 4, date: '2026-11-20' }),
    ].map((t) => pickPayment(paymentFromTransaction(t), order(), TODAY));
    const sections = pickSections('631.00', picks, TODAY);
    expect(sections.map((s) => s.heading)).toEqual(['Closest to ₹631.00', 'Today, 12 Dec', 'Fri, 20 Nov']);
    expect(sections[0].picks.map((p) => p.value.ref.transaction_id)).toEqual([3, 2]);
    expect(difference(sections[0].picks[1])).toBe('₹2.00 apart · 2 days');
    expect(matchesPick(picks[0], 'asha')).toBe(true);
    expect(matchesPick(picks[0], '5000')).toBe(true);
    expect(matchesPick(picks[0], 'ravi')).toBe(false);
  });

  it('names a payment in review after its merchant', () => {
    const payment = paymentFromMessage({ id: 9, merchant: '', sender: 'alerts@hsbc.co.in', parsed_amount: '5', received_at: at(12), owner: 'Asha', parsed_account_name: 'HSBC Card' });
    expect(payment).toMatchObject({ title: 'HSBC', isInReview: true, day: '2026-12-12' });
  });
});

describe('the orders for a transaction', () => {
  const linked = order({
    id: 2, order_state: 'joined', status: 'confirmed', owner: 'Ravi', amount_apart: '0.00', days_apart: 0,
    linked_to: { id: 40, description: 'Swiggy', amount: '640.00', date: '2026-12-10', account: 'Axis Card', owner: 'Ravi' },
  });
  const free = order({ amount_apart: '0.00', days_apart: 0, linked_to: null });

  it('has two groups: free ones, and those of other payments with who paid', () => {
    const groups = orderGroups([linked, free], txn(), TODAY);
    expect(groups.map((g) => [g.title, g.picks.map((p) => p.value.id)])).toEqual([
      ['Not added to a payment', [1]], ['Added to another payment', [2]],
    ]);
    expect(groups[0].picks[0].question).toBeNull();
    const [pick] = groups[1].picks;
    expect(pick.linked).toBe('Added to the payment of ₹640.00 · 10 Dec · Ravi’s Axis Card');
    expect(pick.question).toMatchObject({ title: 'Move this order?', action: 'Move' });
  });

  it('keeps the first heading when every order has its payment, and is empty without any', () => {
    expect(orderGroups([linked], txn(), TODAY)[0]).toMatchObject({ picks: [], none: 'Every order has its payment.' });
    expect(orderGroups([], txn(), TODAY)).toEqual([]);
  });

  it('asks the API to move only an order that another transaction has', () => {
    expect(joinBody(free, { transaction_id: 7 })).toEqual({ transaction_id: 7 });
    expect(joinBody(linked, { transaction_id: 7 })).toEqual({ transaction_id: 7, move: true });
  });

  it('says what became of it', () => {
    expect(orderAddedText({}, false)).toBe('Order added to the payment.');
    expect(orderAddedText({ moved_from: linked.linked_to }, true)).toBe(
      'Order changed. It was moved from the payment of ₹640.00 · 10 Dec · Ravi’s Axis Card. The earlier order is in Review.',
    );
  });
});

describe('the order of a transaction', () => {
  const withOrder = (fields, before = {}, order_state = 'joined') =>
    txn({ category_name: 'Groceries', order: { message: order({ order_state }), fields, before } });

  it('can be changed unless it made the transaction, or closed books would change', () => {
    expect(canChangeOrder(withOrder([]), true)).toBe(true);
    expect(canChangeOrder(withOrder(['platform']), true)).toBe(false);
    expect(canChangeOrder(withOrder(['platform']), false)).toBe(true);
    expect(canChangeOrder(withOrder([], {}, 'booked'), false)).toBe(false);
    expect(canChangeOrder(txn(), false)).toBe(false);
  });

  it('is offered for payments only', () => {
    expect(['expense', 'split_expense', 'income', 'transfer'].map((type) => takesOrder({ type }))).toEqual([true, true, false, false]);
  });

  it('tells what taking it away does', () => {
    expect(removeOrderWords(withOrder([]))).toMatch(/^The payment stays as it is/);
    expect(removeOrderWords(withOrder(['platform']))).toMatch(/^The payment loses what it has/);
    expect(removeOrderWords(withOrder(['category'], { category: '' }))).toMatch(/^The payment stays in Groceries/);
    expect(removeOrderWords(withOrder(['category'], { category: 'Dining Out' }))).toBe('The category goes back to Dining Out, and the order to Review.');
  });
});
