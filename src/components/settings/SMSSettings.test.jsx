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

  it('shows the status block with never for empty times', async () => {
    mockApi.getStatus.mockResolvedValue({
      gmail: { last_ok: '', status: 'gmail is not connected' },
      backup: { last_ok: '', status: '' },
      messages: { pending: 2, failed: 1, to_review: 3, held: 5 },
      problems: [],
    });
    renderSMSSettings();

    expect(await screen.findByText('Email last read')).toBeInTheDocument();
    expect(screen.getAllByText('never')).toHaveLength(2);
    expect(screen.getByText('gmail is not connected')).toBeInTheDocument();
    expect(screen.getByText('2 pending · 1 failed · 5 held')).toBeInTheDocument();
  });
});
