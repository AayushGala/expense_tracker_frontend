import { useState } from 'react';
import api from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { KNOWN_BUCKETS, readComposition } from '../../utils/allocation';
import { errorClass, inputClass } from '../../utils/formStyles';

const linkClass = 'text-xs font-semibold text-gray-500 hover:text-gray-700 disabled:opacity-50';
const saveClass = 'shrink-0 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50 transition-colors';

/** Only a fund or an ETF can be at Advisorkhoj. */
const isFund = (security) => security.isin.startsWith('INF');

/** A security of which it is not known what it is made of, and the ways to say it. */
export default function CompositionFix({ security, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(''); // 'name' or 'parts'
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const name = security.name || security.isin;

  async function save(changes, message) {
    setIsSaving(true);
    setError('');
    try {
      await api.updateSecurity(security.isin, changes);
      toast.success(message);
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSaving(false);
    }
  }

  const open = (key) => { setError(''); setForm(form === key ? '' : key); };
  const choice = (key, label) => (
    <button type="button" aria-expanded={form === key} aria-label={`${label}: ${name}`} onClick={() => open(key)} className={linkClass}>{label}</button>
  );

  return (
    <div>
      <p className="break-words text-sm text-gray-800">{name}</p>
      <p className="mt-0.5 text-xs text-gray-500">{security.reason}</p>
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
        {isFund(security) && choice('name', 'Enter its Advisorkhoj name')}
        {choice('parts', 'Enter what it is made of')}
      </div>
      {form === 'name' && <NameForm name={name} isSaving={isSaving} onSave={save} />}
      {form === 'parts' && <PartsForm name={name} isSaving={isSaving} onSave={save} />}
      {error && <p className={errorClass}>{error}</p>}
    </div>
  );
}

function NameForm({ name, isSaving, onSave }) {
  const [text, setText] = useState('');
  function handleSubmit(e) {
    e.preventDefault();
    onSave({ advisorkhoj_name: text.trim() }, 'Name saved. Press “Refresh allocation” in Allocation to ask with it now.');
  }
  return (
    <form onSubmit={handleSubmit} className="mt-2.5">
      <div className="flex max-w-lg gap-2">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label={`Advisorkhoj name of ${name}`}
          autoComplete="off"
          spellCheck={false}
          className={inputClass}
        />
        <button type="submit" disabled={isSaving || !text.trim()} className={saveClass}>Save</button>
      </div>
      <p className="mt-1 text-xs text-gray-400">The name of the fund at advisorkhoj.com, or the address of its page there</p>
    </form>
  );
}

function PartsForm({ name, isSaving, onSave }) {
  const [fields, setFields] = useState({});
  const { total, error, composition } = readComposition(fields);
  function handleSubmit(e) {
    e.preventDefault();
    if (composition) onSave({ composition }, `Saved what ${name} is made of`);
  }
  return (
    <form onSubmit={handleSubmit} aria-label={`What ${name} is made of`} className="mt-2.5 max-w-lg">
      <div className="grid grid-cols-3 gap-x-3 gap-y-2.5">
        {KNOWN_BUCKETS.map((bucket) => (
          <label key={bucket.key} className="block text-xs text-gray-500">
            {bucket.title} %
            <input
              type="text"
              inputMode="decimal"
              value={fields[bucket.key] ?? ''}
              onChange={(e) => setFields({ ...fields, [bucket.key]: e.target.value })}
              placeholder="0"
              autoComplete="off"
              className={`${inputClass} mt-1 tabular-nums`}
            />
          </label>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <p role="status" className={`text-xs tabular-nums ${error ? 'text-rose-600' : 'text-gray-500'}`}>
          {error || `Adds up to ${total}%${composition ? '' : ', and must be 100%'}`}
        </p>
        <button type="submit" disabled={isSaving || !composition} className={saveClass}>Save</button>
      </div>
    </form>
  );
}
