import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

export interface ResourceState<T> {
  data: T | null;
  loading: boolean;
  error: unknown;
  reload: () => Promise<void>;
  setData: Dispatch<SetStateAction<T | null>>;
}

export function getApiErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  const value = error as {
    response?: { data?: { error?: { message?: string } } };
    message?: string;
  };
  return value?.response?.data?.error?.message ?? value?.message ?? fallback;
}

/** Small shared fetch hook. Pages still render their loading, empty and error states explicitly. */
export function useResource<T>(
  loader: () => Promise<T>,
  deps: readonly unknown[] = [],
): ResourceState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const loaderRef = useRef(loader);
  const mountedRef = useRef(false);
  const requestSequenceRef = useRef(0);

  const dependencyKey = JSON.stringify(deps);

  useEffect(() => {
    loaderRef.current = loader;
  }, [loader]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestSequenceRef.current += 1;
    };
  }, []);

  const reload = useCallback(async () => {
    const requestSequence = ++requestSequenceRef.current;
    if (mountedRef.current) {
      setLoading(true);
      setError(null);
    }
    try {
      const value = await loaderRef.current();
      if (mountedRef.current && requestSequence === requestSequenceRef.current) {
        setData(value);
      }
    } catch (caught) {
      if (mountedRef.current && requestSequence === requestSequenceRef.current) {
        setError(caught);
      }
    } finally {
      if (mountedRef.current && requestSequence === requestSequenceRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void reload(), 0);
    return () => {
      window.clearTimeout(timer);
      requestSequenceRef.current += 1;
    };
  }, [dependencyKey, reload]);

  return { data, loading, error, reload, setData };
}
