import { useState } from 'react';
import api from '../../api/client';
import Card from '../common/Card';
import CompositionFix from './CompositionFix';
import { useToast } from '../../context/ToastContext';
import { errorClass, inputClass } from '../../utils/formStyles';
import { formatUnits, mailKind, priceDay } from '../../utils/investments';
import { isoDay } from '../../utils/orders';
import { readMailAgain } from '../../utils/readMailAgain';

/** What `attention` found, and what a person can do about it. */
export default function NeedsAttention({ found, showOwner, hidden, onChanged }) {
  if (found.isEmpty) return null;
  const { differences, mails, symbols, failures, compositions, contentFailures } = found;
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
            <Part title="No price found" text="Enter its symbol, and its price is asked with it: for a gold bond the one at the National Stock Exchange (NSE), for everything else the one at Yahoo Finance. Some securities have no price anywhere.">
              {symbols.map((s) => <SymbolForm key={`${s.isin}:${s.tried}`} security={s} onSaved={onChanged} />)}
            </Part>
          )}
          {compositions.length > 0 && (
            <Part title="Not known what it is made of" text="It counts as unclassified in the allocation.">
              {compositions.map((s) => <CompositionFix key={s.isin} security={s} onSaved={onChanged} />)}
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
                  {m.state === 'unreadable' && <TryAgain mail={m} onDone={onChanged} />}
                </Line>
              ))}
            </Part>
          )}
          {failures.length > 0 && (
            <Part title="The last price refresh did not get everything" text="The last known prices stay until the next one.">
              <Failures failures={failures} />
            </Part>
          )}
          {contentFailures.length > 0 && (
            <Part title="The last refresh of the allocation did not get everything" text="What was known of the funds and stocks before stays until the next one.">
              <Failures failures={contentFailures} />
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

const Failures = ({ failures }) => failures.map(({ error, names }) => (
  <p key={error} className="break-words text-xs text-gray-500">{[error, names.join(', ')].filter(Boolean).join(': ')}</p>
));

function Line({ title, children }) {
  return (
    <div>
      <p className="text-sm text-gray-800 break-words">{title}</p>
      <div className="mt-0.5 text-xs text-gray-500">{children}</div>
    </div>
  );
}

const linkClass = 'text-xs font-semibold text-gray-500 hover:text-gray-700 disabled:opacity-50';

/** Has the server read the mail again, and says what came of it. */
function TryAgain({ mail, onDone }) {
  const toast = useToast();
  const [isTrying, setIsTrying] = useState(false);

  async function handleClick() {
    setIsTrying(true);
    try {
      const outcome = await readMailAgain(mail.message_id);
      if (outcome.state === 'read') toast.success('The mail was read');
      else if (outcome.state === 'waiting') toast.info(`The mail has to wait. ${outcome.reason}.`);
      else if (outcome.state === 'unreadable') toast.error(`The mail could not be read again. ${outcome.reason}.`);
      else toast.info('The server has not got to the mail yet. Look again in a few minutes.');
      onDone();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsTrying(false);
    }
  }

  return (
    <button type="button" onClick={handleClick} disabled={isTrying} className={`mt-1.5 block ${linkClass}`}>
      {isTrying ? 'Trying…' : 'Try again'}
    </button>
  );
}

const SOURCES = {
  yahoo: { field: 'yahoo_symbol', label: 'Yahoo symbol', example: 'ICICIBANK.NS' },
  nse: { field: 'nse_symbol', label: 'NSE symbol', example: 'SGBDE31III' },
};

function SymbolForm({ security, onSaved }) {
  const toast = useToast();
  const [symbol, setSymbol] = useState(security.tried);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const name = security.name || security.isin;
  const { field, label, example } = SOURCES[security.source];
  const helpId = `symbol-help-${security.isin}`;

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

  function handleSubmit(e) {
    e.preventDefault();
    save({ [field]: symbol.trim().toUpperCase() }, 'Symbol saved. Press “Refresh prices” to get the price now.');
  }

  return (
    <form onSubmit={handleSubmit}>
      <p className="text-sm text-gray-800 break-words">{name}</p>
      <div className="mt-1.5 flex max-w-sm gap-2">
        <input
          type="text"
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
          aria-label={`${label} of ${name}`}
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
        {security.tried ? `Nothing came for ${security.tried}. ${security.error}. ` : ''}{label}, e.g. {example}
      </p>
      {error && <p className={errorClass}>{error}</p>}
      <button
        type="button"
        onClick={() => save({ no_price_expected: true }, `${name} stays in the list without a price`)}
        disabled={isSaving}
        aria-label={`Do not ask again for a price of ${name}`}
        className={`mt-1.5 ${linkClass}`}
      >
        Do not ask again
      </button>
    </form>
  );
}
