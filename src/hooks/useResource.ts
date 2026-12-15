import { useCallback, useEffect, useEffectEvent, useState } from 'react';

export type ResourceState<T> =
  | { status: 'loading'; data: undefined; error: undefined }
  | { status: 'error'; data: undefined; error: Error }
  | { status: 'success'; data: T; error: undefined };

interface Internal<T> {
  key: string | null;
  data?: T;
  error?: Error;
}

/**
 * Minimal async resource hook: loads when `key` changes, ignores stale
 * responses via AbortController, exposes reload() and a local mutate() for
 * optimistic/after-save updates. Deliberately small — swap for TanStack Query
 * if caching across screens becomes necessary.
 */
export function useResource<T>(key: string, loader: (signal: AbortSignal) => Promise<T>) {
  const [reloadToken, setReloadToken] = useState(0);
  const [state, setState] = useState<Internal<T>>({ key: null });
  const requestKey = `${key}#${reloadToken}`;

  const load = useEffectEvent((signal: AbortSignal) => loader(signal));

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ key: requestKey, data });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setState({ key: requestKey, error: error instanceof Error ? error : new Error(String(error)) });
      },
    );
    return () => controller.abort();
  }, [requestKey]);

  const reload = useCallback(() => setReloadToken((n) => n + 1), []);
  const mutate = useCallback((data: T) => setState({ key: requestKey, data }), [requestKey]);

  let result: ResourceState<T>;
  if (state.key !== requestKey) result = { status: 'loading', data: undefined, error: undefined };
  else if (state.error) result = { status: 'error', data: undefined, error: state.error };
  else result = { status: 'success', data: state.data as T, error: undefined };

  return { ...result, reload, mutate };
}
