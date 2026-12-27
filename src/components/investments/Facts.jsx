/** facts: [label, value, a small remark or nothing] */
export default function Facts({ facts }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-4 rounded-xl bg-gray-50 p-4 tabular-nums">
      {facts.map(([label, value, remark]) => (
        <div key={label}>
          <dt className="text-xs text-gray-500">{label}</dt>
          <dd className="mt-0.5 text-sm font-bold text-gray-900">{value}</dd>
          {remark && <dd className="text-[11px] text-gray-500">{remark}</dd>}
        </div>
      ))}
    </dl>
  );
}
