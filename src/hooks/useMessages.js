import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../api/client';

const PAGE_SIZE = 50;

const EMPTY = {
  messages: [], count: 0, page: 0, pages: 0,
  isLoading: true, isLoadingMore: false, error: null, moreError: null,
};

// A message that came meanwhile moves the pages, so one can come twice.
function unique(messages) {
  return [...new Map(messages.map((m) => [m.id, m])).values()];
}

/**
 * The messages that match `query` (the API's filters as a query string), the
 * newest first, a page at a time. `reload` reads as many as are there already,
 * so that the list keeps its place.
 */
export function useMessages(query) {
  const [state, setState] = useState(EMPTY);
  // Every load gets a number; an answer to an earlier one is dropped.
  const run = useRef(0);

  const fetchPage = useCallback((page) => {
    const params = new URLSearchParams(query);
    params.set('page', String(page));
    params.set('page_size', String(PAGE_SIZE));
    return api.getMessages(params);
  }, [query]);

  const load = useCallback(async (pages) => {
    run.current += 1;
    const mine = run.current;
    setState((s) => ({ ...s, isLoading: true, isLoadingMore: false, error: null, moreError: null }));
    try {
      const answers = await Promise.all(Array.from({ length: pages }, (_, i) => fetchPage(i + 1)));
      if (mine !== run.current) return;
      const last = answers.at(-1);
      setState({
        ...EMPTY,
        messages: unique(answers.flatMap((a) => a.results ?? [])),
        count: last.count ?? 0,
        page: pages,
        pages: last.pages ?? 0,
        isLoading: false,
      });
    } catch (err) {
      if (mine === run.current) setState((s) => ({ ...s, isLoading: false, error: err.message }));
    }
  }, [fetchPage]);

  useEffect(() => {
    setState(EMPTY);
    load(1);
    return () => { run.current += 1; };
  }, [load]);

  const reload = () => load(Math.max(1, state.page));

  async function loadMore() {
    const mine = run.current;
    setState((s) => ({ ...s, isLoadingMore: true, moreError: null }));
    try {
      const answer = await fetchPage(state.page + 1);
      if (mine !== run.current) return;
      setState((s) => ({
        ...s,
        messages: unique([...s.messages, ...(answer.results ?? [])]),
        count: answer.count ?? s.count,
        page: s.page + 1,
        pages: answer.pages ?? s.pages,
        isLoadingMore: false,
      }));
    } catch (err) {
      if (mine === run.current) setState((s) => ({ ...s, isLoadingMore: false, moreError: err.message }));
    }
  }

  return { ...state, hasMore: state.page < state.pages, reload, loadMore };
}
