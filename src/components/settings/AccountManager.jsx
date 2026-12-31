import { useEffect, useMemo, useState } from 'react';
import Card from '../common/Card';
import Dropdown from '../common/Dropdown';
import Toggle from '../common/Toggle';
import { useData } from '../../context/DataContext';
import { useAccounts } from '../../hooks/useAccounts';
import { useOwners } from '../../hooks/useOwners';
import { errorClass } from '../../utils/formStyles';

const inputClass =
  'text-sm border border-gray-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent hover:border-gray-300 transition-colors';

/** What is wrong with a change that was refused, in words. */
const errorText = (err) => err.fields?.valued_by_investments ?? err.message;

function InvestmentsSwitch({ checked, onChange, owner, disabled }) {
  return (
    <div className="mt-3 flex items-start justify-between gap-4">
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-medium text-gray-700">Value from Investments</p>
        <p className="text-xs text-gray-400 mt-0.5">
          {owner
            ? `Net worth counts this account at what ${owner}’s investments are worth today, not at the money put in.`
            : 'Without an owner, net worth counts this account at the value of the shared gold, not at the money put in.'}
        </p>
      </div>
      <Toggle checked={checked} onClick={() => onChange(!checked)} disabled={disabled} label="Value from Investments" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Account Row
// ---------------------------------------------------------------------------

// Last digits of the account/card number ("4916" or "0260,4916"). The SMS
// parser uses these to match "Card ending 4916" to the right account, so a
// wrong-account parse is usually fixed by filling this in.
function SuffixInput({ account, onUpdate }) {
  const [value, setValue] = useState(account.number_suffix || '');
  const [saving, setSaving] = useState(false);

  async function save() {
    const trimmed = value.trim();
    if (trimmed === (account.number_suffix || '')) return;
    setSaving(true);
    await onUpdate(account.id, { number_suffix: trimmed });
    setSaving(false);
  }

  return (
    <input
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }}
      placeholder="№ ending"
      title="Last digits of the account/card number — used to match SMS to this account (comma-separate multiple)"
      disabled={saving}
      className="w-20 text-[11px] border border-gray-200 rounded-lg px-1.5 py-1 text-gray-500 placeholder-gray-300 focus:outline-none focus:ring-1 focus:ring-accent/30 shrink-0 disabled:opacity-50"
    />
  );
}

function AccountRow({ account, hasEntries, onUpdate, onDelete, owners }) {
  const [editing, setEditing]     = useState(false);
  const [name, setName]           = useState(account.name);
  const [saving, setSaving]       = useState(false);
  const [toggling, setToggling]   = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isValued, setIsValued]   = useState(false);
  const [error, setError]         = useState('');

  // Whether the change was accepted; if not, the row says why.
  async function update(id, changes) {
    setError('');
    try {
      await onUpdate(id, changes);
      return true;
    } catch (err) {
      setError(errorText(err));
      return false;
    }
  }

  function startEditing() {
    setName(account.name);
    setIsValued(Boolean(account.valued_by_investments));
    setError('');
    setEditing(true);
  }

  function cancelEditing() {
    setError('');
    setEditing(false);
  }

  async function handleSave() {
    const trimmed = name.trim();
    const changes = {};
    if (trimmed && trimmed !== account.name) changes.name = trimmed;
    if (isValued !== Boolean(account.valued_by_investments)) changes.valued_by_investments = isValued;
    if (Object.keys(changes).length > 0) {
      setSaving(true);
      const isSaved = await update(account.id, changes);
      setSaving(false);
      if (!isSaved) return;
    }
    cancelEditing();
  }

  async function handleToggleActive() {
    setToggling(true);
    await update(account.id, { is_active: !account.is_active });
    setToggling(false);
  }

  const isInactive = account.is_active === false;

  return (
    <div className={`py-2.5 group ${isInactive ? 'opacity-40' : ''}`}>
      <div className="flex items-center gap-2.5">
        {editing ? (
          <>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSave();
                if (e.key === 'Escape') cancelEditing();
              }}
              className={`flex-1 min-w-0 ${inputClass} !border-accent`}
            />
            <button
              onClick={handleSave}
              disabled={saving}
              className="text-xs px-3 py-1.5 bg-brand text-white rounded-lg font-semibold hover:bg-brand-hover disabled:opacity-50 transition-colors"
            >
              {saving ? '...' : 'Save'}
            </button>
            <button
              onClick={cancelEditing}
              className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg text-gray-500 hover:bg-gray-50 font-medium transition-colors"
            >
              Cancel
            </button>
          </>
        ) : (
          <>
            <span className="flex-1 text-[13px] text-gray-700 truncate">
              {account.name}
            </span>
            {account.sub_type_label && (
              <span className="text-[11px] text-gray-400 shrink-0">{account.sub_type_label}</span>
            )}
            <SuffixInput account={account} onUpdate={update} />
            {owners.length > 0 && (
              <select
                value={account.owner || ''}
                onChange={async (e) => {
                  await update(account.id, { owner: e.target.value });
                }}
                className="text-[11px] border border-gray-200 rounded-lg px-1.5 py-1 text-gray-500 focus:outline-none focus:ring-1 focus:ring-accent/30 shrink-0"
              >
                <option value="">No owner</option>
                {owners.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            )}
            <div className="flex items-center gap-1 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
              <button
                onClick={startEditing}
                className="text-xs text-gray-400 hover:text-accent px-2 py-1 rounded-lg hover:bg-accent-light/30 font-medium transition-colors shrink-0"
              >
                Edit
              </button>
              <button
                onClick={handleToggleActive}
                disabled={toggling}
                className={`text-xs px-2.5 py-1 rounded-lg font-medium shrink-0 disabled:opacity-40 transition-colors text-gray-400 ${
                  isInactive
                    ? 'hover:text-emerald-600 hover:bg-emerald-50'
                    : 'hover:text-amber-600 hover:bg-amber-50'
                }`}
              >
                {toggling ? '...' : isInactive ? 'Activate' : 'Deactivate'}
              </button>
              {confirmDelete ? (
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => { onDelete(account.id); setConfirmDelete(false); }}
                    className="text-xs px-2.5 py-1 bg-brand text-white rounded-lg font-semibold hover:bg-brand-hover transition-colors"
                  >
                    Confirm
                  </button>
                  <button
                    onClick={() => setConfirmDelete(false)}
                    className="text-xs px-2.5 py-1 border border-gray-200 rounded-lg text-gray-500 hover:bg-gray-50 font-medium transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmDelete(true)}
                  disabled={hasEntries}
                  title={hasEntries ? 'Cannot delete accounts with transactions' : ''}
                  className="text-xs text-gray-400 hover:text-brand px-2 py-1 rounded-lg hover:bg-brand/10 font-medium transition-colors shrink-0 disabled:opacity-30 disabled:hover:text-gray-400 disabled:hover:bg-transparent"
                >
                  Delete
                </button>
              )}
            </div>
          </>
        )}
      </div>
      {editing && account.type === 'asset' && (
        <InvestmentsSwitch checked={isValued} onChange={setIsValued} owner={account.owner} disabled={saving} />
      )}
      {error && <p className={errorClass}>{error}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Account Group Card (one per account type)
// ---------------------------------------------------------------------------

function AccountGroupCard({ typeLabel, accounts, accountsWithEntries, onUpdate, onDelete, owners }) {
  const sorted = useMemo(
    () => [...accounts].sort((a, b) => a.name.localeCompare(b.name)),
    [accounts]
  );

  return (
    <Card className="p-5">
      <div className="pb-3 border-b border-gray-100">
        <h3 className="text-base font-bold text-gray-800">{typeLabel}</h3>
        <p className="text-[11px] text-gray-400 mt-0.5">
          {sorted.length} {sorted.length === 1 ? 'account' : 'accounts'}
        </p>
      </div>
      <div className="mt-2">
        {sorted.length === 0 ? (
          <p className="text-sm text-gray-400 py-3">No accounts yet.</p>
        ) : (
          <div className="divide-y divide-gray-50">
            {sorted.map((account) => (
              <AccountRow
                key={account.id}
                account={account}
                hasEntries={accountsWithEntries.has(account.id)}
                onUpdate={onUpdate}
                onDelete={onDelete}
                owners={owners}
              />
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

export default function AccountManager() {
  const { accounts, accountTypes, addAccount, updateAccount, deleteAccount } = useData();
  const { accountsWithEntries } = useAccounts();
  const { owners } = useOwners();

  const [newName, setNewName]       = useState('');
  const [newTypeId, setNewTypeId]   = useState('');
  const [newSubTypeId, setNewSubTypeId] = useState('');
  const [newOwner, setNewOwner]     = useState('');
  const [newIsValued, setNewIsValued] = useState(false);
  const [adding, setAdding]         = useState(false);
  const [error, setError]           = useState('');

  // Set defaults once account types are loaded
  useEffect(() => {
    if (accountTypes.length > 0 && !newTypeId) {
      const first = accountTypes[0];
      setNewTypeId(String(first.id));
      const subs = first.sub_types ?? [];
      if (subs.length > 0) setNewSubTypeId(String(subs[0].id));
    }
  }, [accountTypes, newTypeId]);

  const selectedAccountType = accountTypes.find((t) => String(t.id) === newTypeId);
  const isNewAsset = selectedAccountType?.name === 'asset';
  const subTypeOptions = selectedAccountType?.sub_types ?? [];

  // Group accounts by type label
  const groupedByType = useMemo(() => {
    const groups = new Map();
    for (const at of accountTypes) {
      groups.set(at.label, []);
    }
    for (const account of accounts) {
      const typeLabel = account.type;
      // Find the matching account type label (type is normalized to type_name string)
      const atObj = accountTypes.find((t) => t.name === typeLabel || t.label === typeLabel);
      const label = atObj?.label ?? typeLabel;
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(account);
    }
    return groups;
  }, [accounts, accountTypes]);

  async function handleAdd() {
    const trimmed = newName.trim();
    if (!trimmed) { setError('Name is required.'); return; }
    setError('');
    setAdding(true);
    const payload = {
      name: trimmed,
      type_id: Number(newTypeId),
      currency: 'INR',
      is_active: true,
    };
    if (newSubTypeId) payload.sub_type_id = Number(newSubTypeId);
    if (newOwner) payload.owner = newOwner;
    if (isNewAsset && newIsValued) payload.valued_by_investments = true;
    try {
      await addAccount(payload);
      setNewName('');
      setNewIsValued(false);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Add account */}
      <Card className="p-5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-3">Add Account</p>
        <div className="flex flex-wrap gap-2">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
            placeholder="Account name"
            className={`flex-1 min-w-0 ${inputClass}`}
          />
          <Dropdown
            value={newTypeId}
            onChange={(val) => {
              setNewTypeId(val);
              const subs = accountTypes.find((t) => String(t.id) === val)?.sub_types ?? [];
              setNewSubTypeId(subs.length > 0 ? String(subs[0].id) : '');
            }}
            options={accountTypes.map((t) => ({ value: String(t.id), label: t.label }))}
            className="min-w-[130px]"
          />
          {subTypeOptions.length > 0 && (
            <Dropdown
              value={newSubTypeId}
              onChange={setNewSubTypeId}
              options={subTypeOptions.map((s) => ({ value: String(s.id), label: s.label }))}
              className="min-w-[130px]"
            />
          )}
          {owners.length > 0 && (
            <Dropdown
              value={newOwner}
              onChange={setNewOwner}
              options={[{ value: '', label: 'No owner' }, ...owners.map((o) => ({ value: o, label: o }))]}
              className="min-w-[130px]"
            />
          )}
          <button
            onClick={handleAdd}
            disabled={adding}
            className="text-sm px-5 py-2 bg-brand text-white rounded-xl font-bold hover:bg-brand-hover disabled:opacity-50 transition-colors"
          >
            {adding ? 'Adding...' : 'Add'}
          </button>
        </div>
        {isNewAsset && (
          <InvestmentsSwitch checked={newIsValued} onChange={setNewIsValued} owner={newOwner} disabled={adding} />
        )}
        {error && <p className={errorClass}>{error}</p>}
      </Card>

      {/* Grouped account cards */}
      {[...groupedByType.entries()].map(([typeLabel, typeAccounts]) => (
        <AccountGroupCard
          key={typeLabel}
          typeLabel={typeLabel}
          accounts={typeAccounts}
          accountsWithEntries={accountsWithEntries}
          onUpdate={updateAccount}
          onDelete={deleteAccount}
          owners={owners}
        />
      ))}
    </div>
  );
}
