import { useState } from 'react';
import api from '../../api/client';
import { useToast } from '../../context/ToastContext';

const linkClass = 'font-semibold text-gray-600 hover:text-gray-900 disabled:opacity-50';

/** How old the figures are, the button that asks for new ones, and what a person entered. */
export default function AllocationSources({ sources, isRefreshing, onRefresh, onChanged }) {
  const days = [
    sources.portfolios && `Fund portfolios of ${sources.portfolios}`,
    sources.sizes && `Stock sizes of ${sources.sizes}`,
  ].filter(Boolean).join(' · ');
  return (
    <div className="space-y-1.5 border-t border-gray-100 bg-gray-50/50 px-5 py-3 text-xs text-gray-500">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
        <p>{isRefreshing ? 'Asking what each fund holds. This can take half a minute.' : days}</p>
        <button type="button" onClick={onRefresh} disabled={isRefreshing} className={linkClass}>
          {isRefreshing ? 'Refreshing…' : 'Refresh allocation'}
        </button>
      </div>
      {sources.manual.map((s) => <Entered key={s.isin} security={s} onChanged={onChanged} />)}
    </div>
  );
}

function Entered({ security, onChanged }) {
  const toast = useToast();
  const [isSaving, setIsSaving] = useState(false);

  async function takeBack() {
    setIsSaving(true);
    try {
      await api.updateSecurity(security.isin, { composition: {} });
      toast.success(`What you entered for ${security.name} is gone`);
      onChanged();
    } catch (err) {
      toast.error(err.message);
      setIsSaving(false);
    }
  }

  return (
    <p>
      {security.name}: entered by hand{' '}
      <button type="button" onClick={takeBack} disabled={isSaving} aria-label={`Take back what was entered for ${security.name}`} className={`ml-1 ${linkClass}`}>
        Take back
      </button>
    </p>
  );
}
