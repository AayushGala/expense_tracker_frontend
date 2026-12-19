import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import ProblemsBanner from './ProblemsBanner';
import { ApiError } from '../../api/client';

let mockApi;

vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal()),
  default: new Proxy({}, { get(_, prop) { return mockApi[prop]; } }),
}));

describe('ProblemsBanner', () => {
  beforeEach(() => {
    mockApi = { getStatus: vi.fn() };
  });

  it('lists each problem sentence', async () => {
    mockApi.getStatus.mockResolvedValue({
      problems: [
        'Email has not been read since 14 Dec 17:19: gmail is not connected',
        'The last backup failed: rclone not found',
      ],
    });
    render(<ProblemsBanner />);

    const banner = await screen.findByRole('alert');
    expect(banner).toHaveTextContent('Email has not been read since 14 Dec 17:19');
    expect(banner).toHaveTextContent('The last backup failed: rclone not found');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('shows nothing when there are no problems', async () => {
    mockApi.getStatus.mockResolvedValue({ problems: [] });
    render(<ProblemsBanner />);

    await waitFor(() => expect(mockApi.getStatus).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows nothing when the status check fails', async () => {
    mockApi.getStatus.mockRejectedValue(new ApiError('Request failed (404)', 404));
    render(<ProblemsBanner />);

    await waitFor(() => expect(mockApi.getStatus).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('checks again when the tab becomes visible', async () => {
    mockApi.getStatus.mockResolvedValue({ problems: [] });
    render(<ProblemsBanner />);
    await waitFor(() => expect(mockApi.getStatus).toHaveBeenCalledTimes(1));

    mockApi.getStatus.mockResolvedValue({ problems: ['Parser is down'] });
    document.dispatchEvent(new Event('visibilitychange'));

    expect(await screen.findByRole('alert')).toHaveTextContent('Parser is down');
  });
});
