export const VIEWS = [{ key: 'holdings', label: 'Holdings' }, { key: 'allocation', label: 'Allocation' }];

/** What is held, or what it is made of. */
export default function ViewTabs({ view, onChange }) {
  return (
    <div role="tablist" aria-label="View" className="flex gap-1 border-b border-gray-200">
      {VIEWS.map(({ key, label }) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={view === key}
          onClick={() => onChange(key)}
          className={`-mb-px flex-1 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors sm:flex-none ${
            view === key ? 'border-brand text-brand' : 'border-transparent text-gray-400 hover:border-gray-300 hover:text-gray-600'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
