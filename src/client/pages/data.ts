import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../lib/api';

/** Load-on-mount with reload, loading and error states. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const reload = useCallback(async () => {
    try {
      setState({ data: await load() });
    } catch (e) {
      setState((s) => ({ data: s.data, error: errorMessage(e) }));
    }
  }, deps);
  useEffect(() => void reload(), [reload]);
  return { ...state, loading: state.data === undefined && !state.error, reload };
}

export const when = (time: number | null | undefined) =>
  time ? new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Never';
