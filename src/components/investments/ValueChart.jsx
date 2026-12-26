import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import Card from '../common/Card';
import { formatCompactINR } from '../reports/insightsUi';
import { isoDay } from '../../utils/orders';
import { priceDay, valueRange } from '../../utils/investments';

// With more points than this a dot on each is only noise.
const MAX_DOTS = 31;

const dayOf = (time) => priceDay(isoDay(new Date(time)));

function ValueTooltip({ active, payload, money }) {
  if (!active || !payload?.length) return null;
  const { date, value } = payload[0].payload;
  return (
    <div className="bg-white border border-gray-200 rounded-lg shadow-md px-4 py-2 text-sm">
      <p className="font-medium text-gray-700 mb-1">{priceDay(date)}</p>
      <p className="text-accent font-semibold">{money(value)}</p>
    </div>
  );
}

/** Up to five of the days, spread evenly, the first and the last among them. */
function ticksOf(points) {
  const n = Math.min(points.length, 5);
  return [...new Set(Array.from({ length: n }, (_, i) => points[Math.round((i * (points.length - 1)) / (n - 1))].time))];
}

/** The value from day to day; nothing as long as there is only one day. */
export default function ValueChart({ points, money, hidden }) {
  if (points.length < 2) return null;
  const [low, high] = valueRange(points);
  return (
    <section aria-label="Value over time">
      <Card className="p-5">
        <h2 className="mb-3 text-base font-bold text-gray-900">Value over time</h2>
        <ResponsiveContainer width="100%" height={200}>
          <AreaChart data={points} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="investments-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2cbcac" stopOpacity={0.35} />
                <stop offset="100%" stopColor="#2cbcac" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
            <XAxis
              dataKey="time"
              type="number"
              scale="time"
              domain={['dataMin', 'dataMax']}
              ticks={ticksOf(points)}
              tickFormatter={dayOf}
              interval="preserveStartEnd"
              tickMargin={8}
              tick={{ fontSize: 11, fill: '#6b7280' }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              tick={{ fontSize: 11, fill: '#6b7280' }}
              tickLine={false}
              axisLine={false}
              width={hidden ? 20 : 56}
              domain={[low, high]}
              ticks={[low, (low + high) / 2, high]}
              tickFormatter={(v) => (hidden ? '' : formatCompactINR(v))}
            />
            <Tooltip content={<ValueTooltip money={money} />} />
            <Area
              type="linear"
              dataKey="value"
              stroke="#2cbcac"
              strokeWidth={2.5}
              fill="url(#investments-fill)"
              dot={points.length <= MAX_DOTS ? { r: 3 } : false}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </Card>
    </section>
  );
}
