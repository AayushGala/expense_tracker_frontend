import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import CalendarPicker from './CalendarPicker';

afterEach(() => { vi.useRealTimers(); });

it.each([
  ['00:30', '2027-01-01T00:30:00+05:30', 'January 2027', '2027-01-01'],
  ['23:30', '2026-12-31T23:30:00+05:30', 'December 2026', '2026-12-31'],
])('opens at the month in India at %s, and picks today there', (_, moment, month, day) => {
  vi.useFakeTimers({ now: new Date(moment) });
  const onChange = vi.fn();
  render(<CalendarPicker value="" onChange={onChange} />);
  fireEvent.click(screen.getByRole('button', { name: 'Select date' }));
  expect(screen.getByText(month)).toBeInTheDocument();
  // Also when another month is open.
  fireEvent.click(screen.getByText(month).previousSibling);
  fireEvent.click(screen.getByRole('button', { name: 'Today' }));
  expect(onChange).toHaveBeenCalledWith(day);
});
