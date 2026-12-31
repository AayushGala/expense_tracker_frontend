import { useState } from 'react';
import api from '../../api/client';
import AmountInput from '../forms/AmountInput';
import DateField from '../forms/DateField';
import { useToast } from '../../context/ToastContext';
import { errorClass, inputClass, labelClass } from '../../utils/formStyles';
import { todayInIndia } from '../../utils/investments';

/** Enters one purchase of gold. The server says what is wrong with it. */
export default function GoldForm({ onSaved }) {
  const toast = useToast();
  const [date, setDate] = useState(() => todayInIndia());
  const [grams, setGrams] = useState('');
  const [amount, setAmount] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setIsSaving(true);
    setError('');
    try {
      const saved = await api.addGoldPurchase({ date, grams, amount });
      toast.success(saved.value == null ? 'Gold added. Press “Refresh prices” to get its price now.' : 'Gold added');
      onSaved();
    } catch (err) {
      setError(err.message);
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <p className="text-sm text-gray-500">Coins or bars of 24 karat that the household owns together.</p>
      <DateField value={date} onChange={setDate} max={todayInIndia()} />
      <div>
        <label htmlFor="gold-grams" className={labelClass}>Grams</label>
        <input
          id="gold-grams"
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          placeholder="0"
          value={grams}
          onChange={(e) => setGrams(e.target.value)}
          className={inputClass}
        />
      </div>
      <AmountInput
        id="gold-amount"
        variant="compact"
        label="Amount paid"
        value={amount}
        onChange={setAmount}
        helperText="All that was paid, with GST and making charges."
      />
      {error && <p role="alert" className={errorClass}>{error}</p>}
      <button
        type="submit"
        disabled={isSaving || !date || !grams || !amount}
        className="w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-50"
      >
        {isSaving ? 'Saving…' : 'Save'}
      </button>
    </form>
  );
}
