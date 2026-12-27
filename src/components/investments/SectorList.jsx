import Card from '../common/Card';
import { sharePercent } from '../../utils/allocation';
import { D } from '../../utils/money';

/** The sectors of the shares inside the funds, largest first. */
export default function SectorList({ sectors, money, hidden }) {
  if (sectors.top.length === 0) return null;
  const largest = Number(sectors.top[0].percent) || 1;
  const smaller = sectors.count - sectors.top.length;
  return (
    <section aria-label="Sectors">
      <Card className="overflow-hidden pb-4">
        <div className="px-5 pt-4 pb-3">
          <h2 className="text-base font-bold text-gray-900">Sectors</h2>
          <p className="text-xs text-gray-400">Of the Indian shares inside the funds, in percent of the total.</p>
        </div>
        <ul className="space-y-3 px-5 text-sm tabular-nums">
          {sectors.top.map((s) => (
            <li key={s.name}>
              <div className="flex items-baseline gap-3">
                <span className="min-w-0 flex-1 break-words text-gray-700">{s.name}</span>
                <span className={`shrink-0 font-semibold ${hidden ? 'text-gray-400' : 'text-gray-900'}`}>{money(s.value)}</span>
                <span className="w-12 shrink-0 text-right text-gray-600">{sharePercent(Number(s.percent ?? 0))}</span>
              </div>
              <span aria-hidden="true" className="mt-1 block h-1.5 overflow-hidden rounded-full bg-gray-100">
                <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(0, (Number(s.percent) / largest) * 100)}%` }} />
              </span>
            </li>
          ))}
        </ul>
        {smaller > 0 && <p className="px-5 pt-3 text-xs text-gray-400">And {smaller} smaller {smaller === 1 ? 'one' : 'ones'}</p>}
        {D(sectors.stocks_without_sector).gt(0) && (
          <p className="px-5 pt-3 text-xs text-gray-400">
            {money(sectors.stocks_without_sector)} in stocks held directly is not here: no source tells their sector.
          </p>
        )}
      </Card>
    </section>
  );
}
