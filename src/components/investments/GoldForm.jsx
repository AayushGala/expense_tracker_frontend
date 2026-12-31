import { useState } from 'react';
import api from '../../api/client';
import AmountInput from '../forms/AmountInput';
import DateField from '../forms/DateField';
import GramsField from '../forms/GramsField';
import { useToast } from '../../context/ToastContext';
import { errorClass } from '../../utils/formStyles';
import { todayInIndia } from '../../utils/investments';

/** Enters one purchase of gold that has no payment. The server says what is wrong with it. */
export default function GoldForm({ onSaved }) {
  const toast = useToast();
  const [date, setDate] = useState(() => todayInIndia());
  const [grams, setGrams] = useState('');
  const [amount, setAmount] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (!/^\d+(\.\d+)?$/.test(grams.trim())) {
      setError('Enter the grams as a number, like 2.5.');
      return;
    }
    setIsSaving(true);
    setError('');
    try {
      const saved = await api.addGoldPurchase({ date, grams: grams.trim(), amount });
      toast.success(saved.value == null ? 'Gold added. Press “Refresh prices” to get its price now.' : 'Gold added');
      onSaved();
    } catch (err) {
      setError(err.message);
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <p className="text-sm text-gray-500">
        Only for gold of 24 karat without a payment in the tracker. With one, enter the grams at the payment.
      </p>
      <DateField value={date} onChange={setDate} max={todayInIndia()} />
      <GramsField value={grams} onChange={setGrams} placeholder="0" helperText="" />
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
        disabled={isSaving || !date || !grams.trim() || !amount}
        className="w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-50"
      >
        {isSaving ? 'Saving…' : 'Save'}
      </button>
    </form>
  );
}
