import { useState } from 'react';
import Card from '../common/Card';
import Swatch from './Swatch';
import { emptyBuckets, shareOf, sharePercent } from '../../utils/allocation';

/** Each bucket with its amount; a press shows the holdings that it is made of. */
export default function BucketList({ rows, money, hidden }) {
  const [opened, setOpened] = useState(() => new Set());
  const empty = emptyBuckets(rows);

  const toggle = (key) => setOpened((before) => {
    const next = new Set(before);
    if (!next.delete(key)) next.add(key);
    return next;
  });

  return (
    <section aria-label="Where the money is">
      <Card className="overflow-hidden">
        <div className="px-5 pt-4 pb-2">
          <h2 className="text-base font-bold text-gray-900">Where the money is</h2>
          <p className="text-xs text-gray-400">Looking inside the funds. Press one to see which holdings it comes from.</p>
        </div>
        <ul className="divide-y divide-gray-50 border-t border-gray-50 tabular-nums">
          {rows.map((row) => (
            <Bucket key={row.key} row={row} isOpen={opened.has(row.key)} onToggle={() => toggle(row.key)} money={money} hidden={hidden} />
          ))}
        </ul>
        {empty.length > 0 && <p className="border-t border-gray-50 px-5 py-3 text-xs text-gray-400">Nothing in: {empty.join(', ')}</p>}
      </Card>
    </section>
  );
}

function Bucket({ row, isOpen, onToggle, money, hidden }) {
  const amountColor = hidden ? 'text-gray-400' : 'text-gray-900';
  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className={`focus-highlight flex w-full items-center gap-2.5 px-5 py-3 text-left text-sm transition-colors ${row.isUnknown ? 'bg-amber-50/70 hover:bg-amber-50' : 'hover:bg-gray-50/80'}`}
      >
        <Swatch color={row.color} />
        <span className="min-w-0 flex-1">
          <span className={`font-semibold ${row.isUnknown ? 'text-amber-800' : 'text-gray-800'}`}>{row.title}</span>
          {row.isUnknown && <span className="block text-xs text-amber-700">Not known what it is made of</span>}
        </span>
        <span className={`font-bold ${amountColor}`}>{money(row.value)}</span>
        <span className="w-14 text-right text-gray-600">{sharePercent(row.percent)}</span>
        <Chevron isOpen={isOpen} />
      </button>
      {isOpen && (
        <div className="bg-gray-50/60 pb-3 pl-10 pr-5 pt-2 text-[13px]">
          <p className="flex justify-between gap-2.5 pb-1 pr-[26px] text-[11px] text-gray-400">
            <span>Comes from</span><span>Share of {row.title.toLowerCase()}</span>
          </p>
          <ul aria-label={`Holdings in ${row.title}`} className="divide-y divide-gray-100">
            {row.holdings.map((h) => (
              <li key={h.isin} className="flex items-baseline gap-2.5 py-1.5">
                <span className="min-w-0 flex-1 break-words text-gray-700">{h.name}</span>
                <span className={`shrink-0 font-medium ${hidden ? 'text-gray-400' : 'text-gray-900'}`}>{money(h.value)}</span>
                <span className="mr-[26px] w-14 shrink-0 text-right text-gray-500">{sharePercent(shareOf(h.value, row.value))}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

const Chevron = ({ isOpen }) => (
  <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}>
    <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
  </svg>
);
