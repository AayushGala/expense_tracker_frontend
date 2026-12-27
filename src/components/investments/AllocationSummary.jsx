import Card from '../common/Card';
import HideAmountsToggle from '../common/HideAmountsToggle';
import Swatch from './Swatch';
import { sharePercent } from '../../utils/allocation';
import { D, toNumber } from '../../utils/money';

/** From this percent on a part of the bar has room for its number. */
const LABEL_FROM = 10;

/** The total, one bar with all buckets, and the asset classes; `children` say where it is from. */
export default function AllocationSummary({ division, rows, classes, money, hidden, onToggleHidden, children }) {
  const amountColor = hidden ? 'text-gray-400' : 'text-gray-900';
  const unpriced = division.unpriced.length;
  return (
    <section aria-label="Allocation">
      <Card className="overflow-hidden">
        <div className="px-5 pt-5">
          <div className="flex items-center gap-2.5">
            <p className="text-[11px] text-gray-400 uppercase tracking-wider font-semibold">Current value</p>
            <HideAmountsToggle hidden={hidden} onToggle={onToggleHidden} />
          </div>
          <p className={`text-3xl font-bold tracking-tight tabular-nums md:text-4xl ${amountColor}`}>{money(division.value)}</p>
          {unpriced > 0 && (
            <p className="mt-1.5 text-xs text-gray-400">
              {unpriced === 1 ? '1 holding without a value is' : `${unpriced} holdings without a value are`} not in these figures.
            </p>
          )}
          <Bar rows={rows} money={money} />
        </div>
        <dl className="mt-4 divide-y divide-gray-100 border-t border-gray-100 tabular-nums lg:flex lg:divide-x lg:divide-y-0">
          {classes.map((c) => (
            <div key={c.key} className="flex items-center justify-between gap-3 px-5 py-2.5 lg:flex-1 lg:flex-col lg:items-stretch lg:justify-start lg:py-4">
              <dt className="min-w-0">
                <span className={`flex items-center gap-1.5 text-sm font-semibold ${c.isUnknown ? 'text-amber-700' : 'text-gray-700'}`}>
                  {c.buckets.length === 1 && <Swatch color={c.parts[0].color} />}
                  {c.title}
                </span>
                {c.buckets.length > 1 && (
                  <span className="mt-0.5 flex flex-wrap gap-x-2.5 text-[11px] text-gray-500">
                    {c.parts.map((part) => (
                      <span key={part.key} className="inline-flex items-center gap-1">
                        <Swatch color={part.color} />{part.title.replace(' cap', '')}
                      </span>
                    ))}
                  </span>
                )}
              </dt>
              <dd className="flex shrink-0 items-baseline gap-3 lg:mt-auto lg:block">
                <span className="order-2 w-14 text-right text-sm font-bold text-gray-900 lg:block lg:w-auto lg:text-left lg:text-xl">
                  {sharePercent(c.percent)}
                </span>
                <span className={`text-sm lg:block ${hidden ? 'text-gray-400' : 'text-gray-600'}`}>{money(c.value)}</span>
              </dd>
            </div>
          ))}
        </dl>
        {children}
      </Card>
    </section>
  );
}

/** What is owed (cash below zero) has no length, so it is in the rows only. */
function Bar({ rows, money }) {
  const parts = rows.filter((row) => D(row.value).gt(0));
  return (
    <div
      role="img"
      aria-label={parts.map((part) => `${part.title} ${sharePercent(part.percent)}`).join(', ')}
      className="mt-4 flex h-7 gap-0.5"
    >
      {parts.map((part) => (
        <span
          key={part.key}
          title={`${part.title}: ${money(part.value)}, ${sharePercent(part.percent)}`}
          className={`flex min-w-[3px] items-center overflow-hidden rounded-[4px] pl-1.5 text-[11px] font-semibold ${part.isLight ? 'text-gray-900' : 'text-white'} ${part.percent < LABEL_FROM ? '!pl-0' : ''}`}
          style={{ background: part.color, flex: `${toNumber(part.value)} 1 0px` }}
        >
          {part.percent >= LABEL_FROM && `${Math.round(part.percent)}%`}
        </span>
      ))}
    </div>
  );
}
