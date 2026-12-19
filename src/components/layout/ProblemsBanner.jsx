import { useSystemStatus } from '../../hooks/useSystemStatus';

/**
 * Slim warning strip above the page on every screen while the server reports
 * a problem (email not read, backup failing, parser down). No dismiss: it
 * goes away when the problem does.
 */
export default function ProblemsBanner() {
  const status = useSystemStatus();
  const problems = Array.isArray(status?.problems) ? status.problems.filter(Boolean) : [];
  if (problems.length === 0) return null;

  return (
    <div
      role="alert"
      className="flex-shrink-0 max-h-32 overflow-y-auto border-b border-amber-200 bg-amber-50 px-4 py-2 md:px-6"
    >
      <ul className="space-y-0.5 text-xs text-amber-800">
        {problems.map((p, i) => (
          <li key={i} className="flex items-start gap-1.5 break-words">
            <span aria-hidden="true" className="flex-shrink-0">⚠</span>
            <span className="min-w-0">{p}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
