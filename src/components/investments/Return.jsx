import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFloatingMenu } from '../../hooks/useFloatingMenu';
import { gainColor, signedPercent } from '../../utils/investments';

/** A percentage in its colour, or a dash that says why there is none. */
export default function Return({ percent, reason }) {
  if (percent == null) return <Unknown reason={reason} />;
  return <span className={gainColor(percent)}>{signedPercent(percent)}</span>;
}

/** A dash for what is not known; pointing at it or a press tells why. */
export function Unknown({ reason }) {
  const [isOpen, setIsOpen] = useState(false);
  const { triggerRef, menuRef, menuStyle } = useFloatingMenu({ open: isOpen, menuHeight: 80, minWidth: 220, margin: 12 });

  useEffect(() => {
    if (!isOpen) return undefined;
    const close = () => setIsOpen(false);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [isOpen]);

  if (!reason) return <span className="text-gray-400">–</span>;
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Not known: ${reason}`}
        onClick={(e) => { e.stopPropagation(); setIsOpen(true); }}
        onMouseEnter={() => setIsOpen(true)}
        onMouseLeave={() => setIsOpen(false)}
        className="-my-1.5 -mx-2 px-2 py-1.5 text-gray-400 hover:text-gray-600"
      >
        –
      </button>
      {isOpen && createPortal(
        <div ref={menuRef} role="tooltip" style={menuStyle} className="z-[9999] rounded-lg bg-brand px-3 py-2 text-xs font-normal text-white shadow-lg">
          {reason}
        </div>,
        document.body,
      )}
    </>
  );
}
