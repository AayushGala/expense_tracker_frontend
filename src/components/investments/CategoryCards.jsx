import { percentWords } from '../../utils/budgets';
import { gainColor, noTotalReturnReason, returnLabel, returnOf, signedMoney, signedPercent } from '../../utils/investments';
import { D, toNumber } from '../../utils/money';

/** One card for each group that has something; a press goes to its holdings. */
export default function CategoryCards({ groups, value, mode, money, hidden, onOpen }) {
  return (
    <section aria-label="Categories" className="grid gap-3 lg:auto-cols-fr lg:grid-flow-col lg:gap-4">
      {groups.map((group) => (
        <CategoryCard key={group.key} group={group} value={value} mode={mode} money={money} hidden={hidden} onOpen={onOpen} />
      ))}
    </section>
  );
}

function CategoryCard({ group, value, mode, money, hidden, onOpen }) {
  const { title, total } = group;
  const share = total.value != null && D(value).gt(0) ? toNumber(D(total.value).div(D(value)).times(100)) : null;
  const amountColor = hidden ? 'text-gray-400' : 'text-gray-900';
  return (
    <button
      type="button"
      onClick={() => onOpen(group.key)}
      className="rounded-2xl bg-white p-5 text-left shadow-sm ring-1 ring-gray-200/60 transition-shadow hover:shadow-md"
    >
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-bold text-gray-700">{title}</span>
        {share != null && <span className="text-xs text-gray-400 tabular-nums">{percentWords(share)} of all</span>}
      </span>
      <span className={`mt-1.5 block text-xl font-bold tabular-nums ${amountColor}`}>
        {total.value == null ? 'No price yet' : money(total.value)}
      </span>
      <span aria-hidden="true" className="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-gray-100">
        <span className="block h-full rounded-full bg-accent" style={{ width: `${share ?? 0}%` }} />
      </span>
      <span className="mt-3 block space-y-1 text-[13px] tabular-nums">
        <Line label="Invested">
          <span className={amountColor}>{total.invested == null ? '–' : money(total.invested)}</span>
        </Line>
        <Line label="Gain">
          {total.gain == null
            ? <span className="text-gray-400">–</span>
            : <span className={hidden ? 'text-gray-400' : gainColor(total.gain)}>{hidden ? money(total.gain) : signedMoney(total.gain, money)}</span>}
        </Line>
        <Line label={returnLabel(mode)}><GroupReturn total={total} mode={mode} /></Line>
      </span>
    </button>
  );
}

function Line({ label, children }) {
  return (
    <span className="flex items-baseline justify-between gap-3">
      <span className="text-gray-400">{label}</span>
      <span className="text-right font-semibold">{children}</span>
    </span>
  );
}

const Percent = ({ value }) => (value == null
  ? <span className="text-gray-400">–</span>
  : <span className={gainColor(value)}>{signedPercent(value)}</span>);

/** In words where there is none: a button cannot have another one in it that tells why. */
function GroupReturn({ total, mode }) {
  if (mode === 'xirr' && total.xirrs.length > 0) {
    return total.xirrs.map(({ owner, xirr }) => (
      <span key={owner} className="ml-3 inline-block whitespace-nowrap">
        <span className="font-normal text-gray-400">{owner}</span> <Percent value={xirr} />
      </span>
    ));
  }
  const reason = noTotalReturnReason(total, mode);
  return reason ? <span className="text-xs font-normal text-gray-400">{reason}</span> : <Percent value={returnOf(total, mode)} />;
}
