/** The quiet sign, in a list, that a transaction has its order. */
export default function OrderMark({ txn }) {
  if (!txn.has_order) return null;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="ml-1.5 inline-block h-3 w-3 align-[-1px] text-gray-400"
      viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      role="img"
      aria-label="With its order"
    >
      <title>With its order</title>
      <path d="M5 3v18l2.5-1.5L10 21l2-1.5 2 1.5 2.5-1.5L19 21V3l-2.5 1.5L14 3l-2 1.5L10 3 7.5 4.5z" />
      <path d="M9 9h6M9 13h6" />
    </svg>
  );
}
