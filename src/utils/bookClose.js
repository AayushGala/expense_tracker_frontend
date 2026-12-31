import { inIndia, isoDay } from './today';

// ISO date strings compare correctly as strings, so no Date parsing needed.
export function isDateClosed(date, closedThrough) {
  return Boolean(closedThrough && date && date <= closedThrough);
}

// Default close date suggestion: the last day of the previous month.
export function lastMonthEnd(today = inIndia()) {
  return isoDay(new Date(today.getFullYear(), today.getMonth(), 0));
}
