import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SMSSettings from './SMSSettings';
import { MOCK_BOOTSTRAP, createMockApi } from '../../test/helpers';

let mockApi;

vi.mock('../../api/client', () => ({
  default: new Proxy({}, { get(_, prop) { return mockApi[prop]; } }),
}));

import { DataProvider } from '../../context/DataContext';

function renderSMSSettings() {
  return render(
    <DataProvider>
      <SMSSettings />
    </DataProvider>
  );
}

function withSettings(settings) {
  return createMockApi({
    getBootstrapData: vi.fn().mockResolvedValue({ ...MOCK_BOOTSTRAP, settings }),
  });
}

describe('SMSSettings', () => {
  beforeEach(() => {
    mockApi = createMockApi();
  });

  it('shows Use SMS on when the setting is unset', async () => {
    renderSMSSettings();

    const toggle = await screen.findByRole('switch', { name: 'Use SMS' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
  });

  it('turning Use SMS off saves sms_intake_enabled = false', async () => {
    const user = userEvent.setup();
    renderSMSSettings();

    await user.click(await screen.findByRole('switch', { name: 'Use SMS' }));

    await waitFor(() => {
      expect(mockApi.updateSetting).toHaveBeenCalledWith('sms_intake_enabled', 'false');
    });
  });

  it('turning Use SMS back on saves sms_intake_enabled = true', async () => {
    mockApi = withSettings({ sms_intake_enabled: 'false' });
    const user = userEvent.setup();
    renderSMSSettings();

    const toggle = await screen.findByRole('switch', { name: 'Use SMS' });
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'));
    await user.click(toggle);

    await waitFor(() => {
      expect(mockApi.updateSetting).toHaveBeenCalledWith('sms_intake_enabled', 'true');
    });
  });

  const jobs = { gmail: { enabled: true, last_ok: '', status: '' }, backup: { enabled: true, last_ok: '', status: '' } };
  const row = (label) => screen.getAllByText(label).at(-1).parentElement;

  it('shows the tracker status in the words of the phone', async () => {
    mockApi.getStatus.mockResolvedValue({
      gmail: { enabled: true, last_ok: '', status: 'gmail is not connected' },
      backup: { enabled: false, last_ok: '2026-12-01T10:00:00Z', status: '' },
      messages: { pending: 2, failed: 1, to_review: 7, held: 5, orders_waiting: 4, orders_to_review: 3 },
      problems: [],
    });
    renderSMSSettings();

    expect(await screen.findByText('Tracker status')).toBeInTheDocument();
    expect(row('Mail last read')).toHaveTextContent('Nevergmail is not connected');
    expect(row('Last backup')).toHaveTextContent('Off');
    expect(row('Waiting for the parser')).toHaveTextContent('2');
    expect(row('Could not be read')).toHaveTextContent('1');
    // to_review counts the orders too.
    expect(row('Payments in review')).toHaveTextContent('4');
    expect(row('Orders without a payment')).toHaveTextContent('74 waiting for the payment · 3 to review');
    expect(screen.queryByText('Mail model last trained')).not.toBeInTheDocument();
  });

  it('shows when the mail model was last trained and what became of it', async () => {
    mockApi.getStatus.mockResolvedValue({
      ...jobs, messages: {}, problems: [],
      training: { last_run: '2025-12-20T20:30:00+05:30', result: 'rejected', message: '29 of 32 right, was 31' },
    });
    renderSMSSettings();

    await screen.findByText('Tracker status');
    expect(row('Mail model last trained')).toHaveTextContent(
      '20 Dec 20:30The new model was not better, so the old one stays29 of 32 right, was 31',
    );
    expect(screen.queryByText('Orders without a payment')).not.toBeInTheDocument();
  });

  it('says so when the model was never trained', async () => {
    mockApi.getStatus.mockResolvedValue({ ...jobs, messages: {}, problems: [], training: { last_run: '', result: '', message: '' } });
    renderSMSSettings();

    await screen.findByText('Tracker status');
    expect(row('Mail model last trained')).toHaveTextContent('Never');
  });
});
