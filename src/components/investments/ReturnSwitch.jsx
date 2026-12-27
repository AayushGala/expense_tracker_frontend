import { RETURN_MODES } from '../../utils/investments';

/** XIRR or absolute, for every percentage on the page. */
export default function ReturnSwitch({ mode, onChange }) {
  return (
    <div role="group" aria-label="Show returns as" className="inline-flex shrink-0 rounded-xl bg-gray-100 p-1">
      {RETURN_MODES.map(({ key, label }) => (
        <button
          key={key}
          type="button"
          aria-pressed={mode === key}
          onClick={() => onChange(key)}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
            mode === key ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
