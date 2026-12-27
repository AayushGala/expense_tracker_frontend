/** The title of a table column; one with a `sortKey` sorts the rows when it is pressed. */
export default function SortHeader({ children, sortKey, sort, onSort, className = '' }) {
  const isSorted = sortKey && sort.key === sortKey;
  return (
    <th
      scope="col"
      aria-sort={isSorted ? (sort.isAscending ? 'ascending' : 'descending') : undefined}
      className={`py-2.5 text-[11px] font-semibold uppercase tracking-wider text-gray-400 ${className}`}
    >
      {sortKey ? (
        <button
          type="button"
          onClick={() => onSort(sortKey)}
          className={`uppercase tracking-wider transition-colors hover:text-gray-700 ${isSorted ? 'text-gray-700' : ''}`}
        >
          {isSorted && <span aria-hidden="true" className="mr-1 text-[9px]">{sort.isAscending ? '▲' : '▼'}</span>}
          {children}
        </button>
      ) : children}
    </th>
  );
}
