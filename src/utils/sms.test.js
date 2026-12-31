import { describe, it, expect } from 'vitest';
import { messageDays, statusLabel, timeLabel } from './sms';

describe('statusLabel', () => {
  it('uses the words of the phone app', () => {
    expect(statusLabel('parsed')).toBe('In Review');
    expect(statusLabel('confirmed')).toBe('Added');
    expect(statusLabel('failed')).toBe('Could not be read');
  });

  it('tells what the model put aside from what a person ignored', () => {
    expect(statusLabel('ignored', { parse_note: '' })).toBe('Ignored');
    expect(statusLabel('ignored', { parse_note: 'Not a transaction: an offer' })).toBe('Not a transaction');
  });
});

describe('messageDays', () => {
  it('puts messages under the day they came and keeps their order', () => {
    const at = (id, received_at) => ({ id, received_at });
    const days = messageDays([
      at(4, '2026-12-22T12:42:00+05:30'), at(3, '2026-12-22T08:00:00+05:30'), at(2, '2026-12-21T23:59:00+05:30'), at(1, null),
    ], new Date('2026-12-22T15:00:00'));
    expect(days.map((d) => [d.label, d.messages.map((m) => m.id)])).toEqual([
      ['Today, 22 Dec', [4, 3]], ['Yesterday, 21 Dec', [2]], ['No date', [1]],
    ]);
  });
});

describe('timeLabel', () => {
  it('is the time in India, and empty without one', () => {
    expect(timeLabel('2026-12-22T12:42:00+05:30')).toBe('12:42');
    expect(timeLabel('')).toBe('');
  });
});
