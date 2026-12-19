import { useEffect, useState } from 'react';
import api from '../api/client';

// How often the app asks the server whether anything is wrong.
export const STATUS_POLL_MS = 5 * 60 * 1000;

/**
 * GET /api/status, refreshed every 5 minutes and whenever the tab becomes
 * visible again. Returns null until the first answer, and after any failure
 * (an older backend without the endpoint answers 404): a failed check shows
 * nothing rather than a false alarm.
 */
export function useSystemStatus() {
  const [status, setStatus] = useState(null);

  useEffect(() => {
    let cancelled = false;

    function load() {
      Promise.resolve().then(() => api.getStatus())
        .then((data) => { if (!cancelled) setStatus(data ?? null); })
        .catch(() => { if (!cancelled) setStatus(null); });
    }

    function onVisible() {
      if (document.visibilityState === 'visible') load();
    }

    load();
    const id = setInterval(load, STATUS_POLL_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return status;
}
