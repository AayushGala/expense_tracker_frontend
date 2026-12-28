import { Link } from 'react-router-dom';
import { formatWholeINR, MASKED_AMOUNT } from '../../utils/formatters';
import { gainColor, signedMoney, signedPercent } from '../../utils/investments';

/** What stands under the amount of an account valued by investments; `valuation` is from `valuationOf`. */
export default function ValuationNote({ valuation, owner, hidden, className = '' }) {
  const { putIn, value, gain, percent, isIncomplete } = valuation;
  const note = value == null ? 'Investments value not known yet' : isIncomplete && 'Some holdings have no price';
  return (
    <div className={`space-y-1 text-[11px] text-gray-400 ${className}`}>
      {value != null && (
        <p className="tabular-nums">
          Put in {hidden ? MASKED_AMOUNT : formatWholeINR(putIn)} · gain{' '}
          {hidden ? MASKED_AMOUNT : (
            <span className={`font-semibold ${gainColor(gain)}`}>
              {signedMoney(gain, formatWholeINR)}{percent != null && ` (${signedPercent(percent)})`}
            </span>
          )}
        </p>
      )}
      <p>
        {note && <><span>{note}</span> · </>}
        <Link
          to={{ pathname: '/investments', search: `?owner=${encodeURIComponent(owner)}` }}
          onClick={(e) => e.stopPropagation()}
          className="font-semibold text-accent hover:underline"
        >
          Investments
        </Link>
      </p>
    </div>
  );
}
