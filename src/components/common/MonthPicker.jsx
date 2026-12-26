import { currentMonthKey, monthLabel, shiftMonth } from '../reports/insightsUi';

/** "‹ December 2026 ›". `firstMonth`, when known, is as far back as it goes. */
export default function MonthPicker({ month, firstMonth, onChange }) {
  return (
    <div className="flex items-center gap-1 min-w-0">
      <button
        type="button"
        onClick={() => onChange(shiftMonth(month, -1))}
        disabled={Boolean(firstMonth) && month <= firstMonth}
        aria-label="Previous month"
        className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent"
      >
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z" clipRule="evenodd" />
        </svg>
      </button>
      <h2 className="text-base font-bold text-gray-900 min-w-[8.5rem] text-center">{monthLabel(month)}</h2>
      <button
        type="button"
        onClick={() => onChange(shiftMonth(month, 1))}
        disabled={month >= currentMonthKey()}
        aria-label="Next month"
        className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent"
      >
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" />
        </svg>
      </button>
    </div>
  );
}
