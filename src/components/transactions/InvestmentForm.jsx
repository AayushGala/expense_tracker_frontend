import { useData } from '../../context/DataContext';
import AmountInput from '../forms/AmountInput';
import AccountPicker from '../forms/AccountPicker';
import DateField from '../forms/DateField';
import GramsField from '../forms/GramsField';
import { takesGrams } from '../../utils/accounts';
import { inputClass, labelClass } from '../../utils/formStyles';
import {
  validateAmount,
  validateDate,
  validateRequired,
  validateDifferentAccounts,
  collectErrors,
} from '../../utils/formValidators';
import { D, round2 } from '../../utils/money';

export default function InvestmentForm({ values, errors, dispatch, onSubmit, isEditing }) {
  const { accounts } = useData();

  // Both ends can be assets or liabilities — buying gold on a credit card,
  // or brokerage held on margin. Same-account guard runs in validate().
  const eligibleAccounts = accounts.filter(
    (a) => (a.type === 'asset' || a.type === 'liability') && a.is_active !== false,
  );

  const isForGold = takesGrams({ type: 'investment', to_account_id: values.to_account_id }, accounts);

  function setField(name, value) {
    dispatch({ type: 'SET_FIELD', name, value });
  }

  function validate() {
    return collectErrors({
      amount: validateAmount(values.amount),
      date: validateDate(values.date),
      from_account_id: validateRequired(values.from_account_id, { message: 'Select the source account.' }),
      to_account_id:
        validateRequired(values.to_account_id, { message: 'Select the investment account.' }) ??
        validateDifferentAccounts(values.from_account_id, values.to_account_id),
    });
  }

  function handleSubmit(e) {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) {
      dispatch({ type: 'SET_ERRORS', errors: errs });
      return;
    }

    onSubmit({
      type: 'investment',
      amount: round2(D(values.amount)).toString(),
      date: values.date,
      from_account_id: parseInt(values.from_account_id),
      to_account_id: parseInt(values.to_account_id),
      platform: (values.platform ?? '').trim(),
      notes: (values.notes ?? '').trim(),
      // Empty takes the grams away; into another account they are not sent.
      ...(isForGold && { gold_grams: values.gold_grams.trim() || null }),
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <AmountInput
        value={values.amount}
        onChange={(v) => setField('amount', v)}
        error={errors.amount}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <DateField value={values.date} onChange={(v) => setField('date', v)} error={errors.date} />
        <AccountPicker
          value={values.from_account_id}
          accounts={eligibleAccounts}
          label="From"
          placeholder="Select source account"
          error={errors.from_account_id}
          onChange={(accountId, owner) => {
            setField('from_account_id', accountId);
            setField('owner', owner);
          }}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <AccountPicker
          value={values.to_account_id}
          accounts={eligibleAccounts}
          label="Into (Investment / Brokerage Account)"
          placeholder="Select investment account"
          error={errors.to_account_id}
          onChange={(accountId) => setField('to_account_id', accountId)}
        />
        {isForGold && <GramsField value={values.gold_grams} onChange={(v) => setField('gold_grams', v)} error={errors.gold_grams} />}
      </div>

      <div>
        <label htmlFor="txn-platform" className={labelClass}>Platform</label>
        <input
          id="txn-platform"
          type="text"
          placeholder="e.g. Swiggy, Amazon, Flipkart"
          value={values.platform}
          onChange={(e) => setField('platform', e.target.value)}
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="txn-notes" className={labelClass}>Notes</label>
        <textarea
          id="txn-notes"
          rows={3}
          placeholder="Optional notes"
          value={values.notes}
          onChange={(e) => setField('notes', e.target.value)}
          className={`${inputClass} resize-none`}
        />
      </div>

      {errors.submit && (
        <p className="text-sm text-red-500 text-center">{errors.submit}</p>
      )}

      <button
        type="submit"
        className="w-full rounded-xl bg-brand px-4 py-3 text-sm font-bold
                   text-white shadow-sm hover:bg-brand-hover focus:outline-none
                   focus:ring-2 focus:ring-accent/30 transition-colors"
      >
        {isEditing ? 'Update Investment' : 'Save Investment'}
      </button>
    </form>
  );
}
