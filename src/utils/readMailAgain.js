import api from '../api/client';

const EVERY_MS = 1000;
const TRIES = 30;
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * Has an investment mail read again and answers what came of it: { state:
 * 'read' }, or 'waiting' or 'unreadable' with the reason. The server puts it in
 * a queue; until it is its turn the message has no note. { state: 'queued' }:
 * that took too long to wait for.
 */
export async function readMailAgain(id) {
  let message = await api.reparseMessage(id);
  for (let i = 0; !message.parse_note && i < TRIES; i += 1) {
    await wait(EVERY_MS);
    message = await api.getMessage(id);
  }
  if (!message.parse_note) return { state: 'queued' };
  const { mails } = await api.getInvestmentChecks();
  return mails.find((m) => m.message_id === id) ?? { state: 'read' };
}
