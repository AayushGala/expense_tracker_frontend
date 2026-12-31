// The household is in India, and so the server counts its days there. A date must
// not come from UTC, where it is still yesterday until 05:30, nor from the zone
// of the browser. India has one zone, without summer time.

const INDIA_MS = 330 * 60_000;

/**
 * What the clock in India shows at `moment` (a Date, a timestamp or its text), as
 * a Date whose local fields have it: getDate(), getMonth(), getHours() and so on.
 * It is for reading those, not a moment to compare or to send.
 */
export function inIndia(moment = new Date()) {
  const at = new Date(new Date(moment).getTime() + INDIA_MS);
  return new Date(
    at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate(), at.getUTCHours(), at.getUTCMinutes(), at.getUTCSeconds(),
  );
}

const pad = (n) => String(n).padStart(2, '0');

/** The local fields of a Date as "2026-12-31". */
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The date in India at `moment`. */
export const dayInIndia = (moment) => isoDay(inIndia(moment));

export const todayInIndia = () => dayInIndia(new Date());
