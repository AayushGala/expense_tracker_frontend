import { D, Decimal } from './money';

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

// Indian numbering: formatINR(125000) → "₹1,25,000.00".
// Accepts Decimal, string, or number; coerces for Intl.
export function formatINR(amount) {
  if (amount == null || amount === '') return inrFormatter.format(0);
  const num = typeof amount === 'number' ? amount : D(amount).toNumber();
  return inrFormatter.format(num);
}

const wholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0,
});

// In whole rupees, for limits and what is left of them: "₹1,25,000".
export function formatWholeINR(amount) {
  const rupees = D(amount).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  return wholeFormatter.format(rupees.isZero() ? 0 : rupees.toNumber());
}

// Shown in place of an amount while useHideAmounts is on.
export const MASKED_AMOUNT = '₹ ••••••';

// The day in India, of a timestamp as of a date (which is read as midnight UTC, 05:30 there).
const DATE_FORMAT_OPTIONS = { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' };

export function formatDate(dateStr) {
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-GB', DATE_FORMAT_OPTIONS).replace(/\//g, ' ');
}

export function transactionTypeLabel(type) {
  const labels = {
    expense: 'Expense',
    income: 'Income',
    transfer: 'Transfer',
    bill_payment: 'Bill Payment',
    investment: 'Investment',
    split_expense: 'Split Expense',
    // Both record money with a person; named by which way the balance moves.
    reimbursement: 'From person',
    payout: 'To person',
  };
  return labels[type] ?? type;
}

// Money between the household's own accounts: what matters is where it went.
const MOVE_TYPES = new Set(['transfer', 'bill_payment', 'investment']);

// What to call a transaction: what a person wrote about it, else its merchant
// or order, else for money moved the account it went to. `message`, when
// known, can supply a missing merchant. Takes an API row or detail.
export function transactionTitle(txn, message) {
  return [
    txn.notes,
    txn.description,
    // The server lists the receiving account first.
    MOVE_TYPES.has(txn.type) ? txn.account_names?.[0] : '',
    message?.merchant,
    txn.person_name,
    txn.platform,
    txn.category_name,
  ].map((text) => (text ?? '').trim()).find(Boolean) ?? transactionTypeLabel(txn.type);
}

// The parts of a row's second line that the title does not say already; the
// description is one of them when a note took its place in the title.
export function withoutTitle(title, parts) {
  const seen = new Set([title.trim().toLowerCase()]);
  return parts.filter((part) => {
    const key = (part ?? '').trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Beneficiaries are stored as the keys 'self' / 'family' or a typed name;
// show them capitalised ("Self", "Family").
export function beneficiaryLabel(value) {
  if (!value) return '';
  return value.charAt(0).toUpperCase() + value.slice(1);
}

// For "describe this transaction" fallbacks: 'self' says nothing, so only
// family or a named person is worth showing.
export function otherBeneficiary(value) {
  return value && value !== 'self' ? beneficiaryLabel(value) : '';
}
