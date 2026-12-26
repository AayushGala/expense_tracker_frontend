import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const getMessages = vi.fn();
vi.mock('../api/client', () => ({ default: { getMessages: (...args) => getMessages(...args) } }));

import { useMessages } from './useMessages';

const page = (n, ids, { pages = 3, count = 5 } = {}) => ({ count, page: n, pages, results: ids.map((id) => ({ id })) });
const ids = (result) => result.current.messages.map((m) => m.id);

describe('useMessages', () => {
  beforeEach(() => {
    getMessages.mockReset();
  });

  it('adds a page at a time and shows a message that moved only once', async () => {
    getMessages.mockResolvedValueOnce(page(1, [5, 4])).mockResolvedValueOnce(page(2, [4, 3]));
    const { result } = renderHook(() => useMessages('source=email'));
    await waitFor(() => expect(ids(result)).toEqual([5, 4]));
    expect(result.current.hasMore).toBe(true);

    await act(() => result.current.loadMore());
    expect(ids(result)).toEqual([5, 4, 3]);
    const asked = getMessages.mock.calls[1][0];
    expect(asked.get('page')).toBe('2');
    expect(asked.get('source')).toBe('email');
  });

  it('reads every page again on reload, so the list keeps its length', async () => {
    getMessages.mockImplementation((params) => Promise.resolve(
      params.get('page') === '1' ? page(1, [4, 3], { pages: 2, count: 4 }) : page(2, [2, 1], { pages: 2, count: 4 }),
    ));
    const { result } = renderHook(() => useMessages(''));
    await waitFor(() => expect(ids(result)).toEqual([4, 3]));
    await act(() => result.current.loadMore());
    expect(result.current.hasMore).toBe(false);

    await act(() => result.current.reload());
    expect(ids(result)).toEqual([4, 3, 2, 1]);
  });

  it('starts again for another query and drops an answer to the one before', async () => {
    let answerOld;
    getMessages
      .mockImplementationOnce(() => new Promise((resolve) => { answerOld = resolve; }))
      .mockResolvedValueOnce(page(1, [9], { pages: 1, count: 1 }));
    const { result, rerender } = renderHook(({ query }) => useMessages(query), { initialProps: { query: 'a=1' } });
    await waitFor(() => expect(getMessages).toHaveBeenCalledTimes(1));
    rerender({ query: 'a=2' });
    await waitFor(() => expect(ids(result)).toEqual([9]));
    await act(async () => answerOld(page(1, [1, 2])));
    expect(ids(result)).toEqual([9]);
  });

  it('keeps what is there when the next page does not load', async () => {
    getMessages.mockResolvedValueOnce(page(1, [5])).mockRejectedValueOnce(new Error('No connection'));
    const { result } = renderHook(() => useMessages(''));
    await waitFor(() => expect(ids(result)).toEqual([5]));
    await act(() => result.current.loadMore());
    expect(ids(result)).toEqual([5]);
    expect(result.current.moreError).toBe('No connection');
    expect(result.current.hasMore).toBe(true);
  });
});
