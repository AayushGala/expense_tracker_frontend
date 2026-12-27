import Card from '../common/Card';
import { directPart, sharePercent } from '../../utils/allocation';

/** The largest companies, whether held directly or inside a fund; `limit` is how many of them to list. */
export default function TopCompanies({ companies, limit, isLoading, onShowMore, money, hidden }) {
  if (companies.count === 0) return null;
  const rows = companies.top.slice(0, limit);
  const directWords = (company) => ({ none: '', part: `${money(company.direct)} held directly`, all: 'Held directly' })[directPart(company)];
  return (
    <section aria-label="Top companies">
      <Card className="overflow-hidden">
        <div className="px-5 pt-4 pb-2">
          <h2 className="text-base font-bold text-gray-900">Top companies</h2>
          <p className="text-xs text-gray-400">
            {companies.count.toLocaleString('en-IN')} {companies.count === 1 ? 'company' : 'companies'}, {sharePercent(Number(companies.percent ?? 0))} of the total: inside the funds and held directly.
          </p>
        </div>
        <table className="w-full table-fixed text-sm tabular-nums">
          {/* The titles are for a screen reader only, so the widths are here. */}
          <colgroup><col /><col className="w-28" /><col className="w-20" /></colgroup>
          <thead className="sr-only">
            <tr><th scope="col">Company</th><th scope="col">Amount</th><th scope="col">Share of the total</th></tr>
          </thead>
          <tbody className="divide-y divide-gray-50 border-t border-gray-50">
            {rows.map((c) => (
              <tr key={c.isin || c.name} className="align-baseline">
                <td className="py-2.5 pl-5 pr-3">
                  <span className="break-words font-medium text-gray-800">{c.name}</span>
                  {directWords(c) && <span className="block text-xs text-gray-400">{directWords(c)}</span>}
                </td>
                <td className={`py-2.5 text-right font-semibold ${hidden ? 'text-gray-400' : 'text-gray-900'}`}>{money(c.value)}</td>
                <td className="py-2.5 pr-5 text-right text-gray-600">{sharePercent(Number(c.percent ?? 0))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {companies.count > rows.length && (
          <button
            type="button"
            onClick={onShowMore}
            disabled={isLoading}
            className="focus-highlight w-full border-t border-gray-100 py-3 text-xs font-semibold text-gray-500 transition-colors hover:bg-gray-50 hover:text-gray-700 disabled:opacity-50"
          >
            {isLoading ? 'Loading…' : 'Show more'}
          </button>
        )}
      </Card>
    </section>
  );
}
