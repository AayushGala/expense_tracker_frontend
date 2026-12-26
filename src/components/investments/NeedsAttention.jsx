import { useState } from 'react';
import api from '../../api/client';
import Card from '../common/Card';
import { useToast } from '../../context/ToastContext';
import { errorClass, inputClass } from '../../utils/formStyles';
import { formatUnits, mailKind, priceDay } from '../../utils/investments';
import { isoDay } from '../../utils/orders';

/** What `attention` found; a person can only do something about the symbols. */
export default function NeedsAttention({ found, showOwner, hidden, onSaved }) {
  if (found.isEmpty) return null;
  const { differences, mails, symbols, failures } = found;
  const units = (n) => (hidden ? '••••' : formatUnits(n));
  const whose = (owner) => (showOwner && owner ? `${owner} · ` : '');

  return (
    <section aria-label="Needs attention">
      <Card className="overflow-hidden">
        <h2 className="flex items-center gap-2 px-5 pt-4 pb-1 text-base font-bold text-gray-900">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-amber-500" />
          Needs attention
        </h2>
        <div className="divide-y divide-gray-100">
          {symbols.length > 0 && (
            <Part title="No price found" text="Enter the symbol that Yahoo Finance has for it, and its price is asked there.">
              {symbols.map((s) => <SymbolForm key={`${s.isin}:${s.tried}`} security={s} onSaved={onSaved} />)}
            </Part>
          )}
          {differences.length > 0 && (
            <Part title="The monthly statement says something else" text="A mail about a purchase or a sale may be missing.">
              {differences.map((d) => (
                <Line key={`${d.owner}:${d.isin}`} title={d.name || d.isin}>
                  {whose(d.owner)}{units(d.tracker_units)} units here, {units(d.statement_units)} in the statement of {priceDay(d.date)}
                </Line>
              ))}
            </Part>
          )}
          {mails.length > 0 && (
            <Part title="Mails that are not read" text="What they say is missing on this page.">
              {mails.map((m) => (
                <Line key={m.message_id} title={m.subject || mailKind(m.kind)}>
                  {whose(m.owner)}{mailKind(m.kind)} of {priceDay(isoDay(new Date(m.received_at)))}
                  {m.state === 'waiting' ? ' · waiting, tried again by itself' : ' · could not be read'}
                  {m.reason && <span className="block break-words text-gray-400">{m.reason}</span>}
                </Line>
              ))}
            </Part>
          )}
          {failures.length > 0 && (
            <Part title="The last price refresh did not get everything" text="The last known prices stay until the next one.">
              {failures.map((f) => <p key={f} className="break-words text-xs text-gray-400">{f}</p>)}
            </Part>
          )}
        </div>
      </Card>
    </section>
  );
}

function Part({ title, text, children }) {
  return (
    <div className="px-5 py-3.5">
      <h3 className="text-sm font-semibold text-gray-700">{title}</h3>
      <p className="text-xs text-gray-400">{text}</p>
      <div className="mt-2.5 space-y-3">{children}</div>
    </div>
  );
}

function Line({ title, children }) {
  return (
    <div>
      <p className="text-sm text-gray-800 break-words">{title}</p>
      <p className="mt-0.5 text-xs text-gray-500">{children}</p>
    </div>
  );
}

function SymbolForm({ security, onSaved }) {
  const toast = useToast();
  const [symbol, setSymbol] = useState(security.tried);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const name = security.name || security.isin;
  const helpId = `symbol-help-${security.isin}`;

  async function handleSubmit(e) {
    e.preventDefault();
    setIsSaving(true);
    setError('');
    try {
      await api.setYahooSymbol(security.isin, symbol.trim().toUpperCase());
      toast.success('Symbol saved. Press “Refresh prices” to get the price now.');
      onSaved();
    } catch (err) {
      setError(err.message);
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <p className="text-sm text-gray-800 break-words">{name}</p>
      <div className="mt-1.5 flex max-w-sm gap-2">
        <input
          type="text"
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
          aria-label={`Yahoo symbol of ${name}`}
          aria-describedby={helpId}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          className={inputClass}
        />
        <button
          type="submit"
          disabled={isSaving || !symbol.trim()}
          className="shrink-0 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50 transition-colors"
        >
          Save
        </button>
      </div>
      <p id={helpId} className="mt-1 text-xs text-gray-400">
        {security.tried ? `Nothing came for ${security.tried}. ` : ''}e.g. ICICIBANK.NS
      </p>
      {error && <p className={errorClass}>{error}</p>}
    </form>
  );
}
