import { useState } from 'react';
import { RETURN_MODES } from '../utils/investments';

// Whether the investment pages say returns as XIRR or in percent of what was
// paid. Kept on the device; without storage it starts with XIRR again.
const KEY = 'investmentReturn';

function readMode() {
  try {
    const saved = localStorage.getItem(KEY);
    return RETURN_MODES.some((m) => m.key === saved) ? saved : 'xirr';
  } catch {
    return 'xirr';
  }
}

export function useReturnMode() {
  const [mode, setMode] = useState(readMode);
  const save = (next) => {
    setMode(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Not kept; the switch still works for this page view.
    }
  };
  return [mode, save];
}
