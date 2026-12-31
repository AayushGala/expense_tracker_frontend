import Dropdown from '../common/Dropdown';
import { ownerLabel } from '../../utils/investments';

/** Whose investments are shown: everyone's (null) or those of one of `owners`; '' is what is shared. */
export default function OwnerPicker({ owners, owner, onChange }) {
  // By place in the list, as the choice for everyone needs a value that no name can have.
  const place = owners.findIndex((o) => o.owner === owner);
  return (
    <Dropdown
      value={place < 0 ? '' : String(place)}
      onChange={(picked) => onChange(picked === '' ? null : owners[Number(picked)].owner)}
      options={[{ value: '', label: 'Combined' }, ...owners.map((o, i) => ({ value: String(i), label: ownerLabel(o.owner) }))]}
      className="min-w-[130px]"
    />
  );
}
