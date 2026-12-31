import { errorClass, inputClass, labelClass } from '../../utils/formStyles';

/**
 * How many grams of gold were bought. Plain text, not a number field: that one
 * gives nothing at all for a typing error, which would read as no grams.
 */
export default function GramsField({
  value, onChange, error, id = 'gold-grams', label = 'Grams', helperText = 'The gold purchase is made from this payment.', placeholder = 'Optional',
}) {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>{label}</label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={inputClass}
      />
      {helperText && <p className="text-[11px] text-gray-400 mt-1">{helperText}</p>}
      {error && <p role="alert" className={errorClass}>{error}</p>}
    </div>
  );
}
