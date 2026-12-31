import { useState } from 'react';
import api from '../../api/client';
import GramsField from '../forms/GramsField';
import { useToast } from '../../context/ToastContext';
import { fullDay } from '../../utils/investments';

/** Payments into the gold account that do not say what they bought, each with a way to say it. */
export default function PaymentsWithoutGrams({ payments, money, onChanged }) {
  return (
    <section aria-label="Payments without grams">
      <h3 className="text-sm font-bold text-gray-900">
        Payments without grams <span className="ml-0.5 text-xs font-medium text-gray-400">{payments.length}</span>
      </h3>
      <p className="mb-1 text-xs text-gray-400">Their gold is not counted until you say how many grams it was.</p>
      <ul className="divide-y divide-gray-100 tabular-nums">
        {payments.map((p) => <Payment key={p.transaction_id} payment={p} money={money} onChanged={onChanged} />)}
      </ul>
    </section>
  );
}

function Payment({ payment: p, money, onChanged }) {
  const toast = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [grams, setGrams] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setIsSaving(true);
    setError('');
    try {
      await api.setGoldGrams(p.transaction_id, grams.trim());
      toast.success('Grams added');
      onChanged();
    } catch (err) {
      setError(err.fields?.gold_grams ?? err.message);
      setIsSaving(false);
    }
  }

  return (
    <li className="py-2.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <p className="text-gray-700">{fullDay(p.date)} · Paid {money(p.amount)}</p>
        {!isOpen && (
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            aria-label={`Add grams to the payment of ${fullDay(p.date)}`}
            className="-my-1.5 shrink-0 py-1.5 font-semibold text-accent hover:underline"
          >
            Add grams
          </button>
        )}
      </div>
      {isOpen && (
        <form onSubmit={handleSubmit} className="mt-2 flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <GramsField
              id={`grams-${p.transaction_id}`}
              label={`Grams bought on ${fullDay(p.date)}`}
              value={grams}
              onChange={setGrams}
              placeholder="0"
              helperText=""
              error={error}
            />
          </div>
          <button
            type="submit"
            disabled={isSaving || !grams.trim()}
            className="mt-[22px] shrink-0 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-50"
          >
            Save
          </button>
        </form>
      )}
    </li>
  );
}
