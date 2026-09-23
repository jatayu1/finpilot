import { useCallback, useRef, useState } from 'react';
import { portfolioApi } from '../services';
import type {
  CollectionResult,
  CreatePortfolioKindOptionInput,
  PortfolioKindOption,
  PortfolioKindScope,
  UpdatePortfolioKindOptionInput,
} from '../types';
import { useResource } from './useResource';

function sortOptions(options: PortfolioKindOption[]): PortfolioKindOption[] {
  return [...options].sort(
    (left, right) =>
      left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }) ||
      left.id.localeCompare(right.id),
  );
}

function replaceCollection(
  collection: CollectionResult<PortfolioKindOption> | null,
  transform: (options: PortfolioKindOption[]) => PortfolioKindOption[],
): CollectionResult<PortfolioKindOption> | null {
  if (!collection) return collection;
  const data = sortOptions(transform(collection.data));
  return { ...collection, data, total: data.length, pageSize: data.length };
}

export interface UsePortfolioKindOptionsResult {
  options: PortfolioKindOption[];
  loading: boolean;
  error: unknown;
  reload: () => Promise<void>;
  createKind: (input: CreatePortfolioKindOptionInput) => Promise<PortfolioKindOption>;
  renameKind: (id: string, input: UpdatePortfolioKindOptionInput) => Promise<PortfolioKindOption>;
  deleteKind: (id: string) => Promise<void>;
  mutationBusy: boolean;
}

/** Keeps one owner-scoped asset/liability classification list current after inline CRUD. */
export function usePortfolioKindOptions(scope: PortfolioKindScope): UsePortfolioKindOptionsResult {
  const resource = useResource(() => portfolioApi.listPortfolioKinds(scope), [scope]);
  const { setData } = resource;
  const mutationInFlight = useRef(false);
  const [mutationBusy, setMutationBusy] = useState(false);

  const runMutation = useCallback(async <T>(operation: () => Promise<T>): Promise<T> => {
    if (mutationInFlight.current) {
      throw new Error('A portfolio type change is already in progress.');
    }

    mutationInFlight.current = true;
    setMutationBusy(true);
    try {
      return await operation();
    } finally {
      mutationInFlight.current = false;
      setMutationBusy(false);
    }
  }, []);

  const createKind = useCallback(
    (input: CreatePortfolioKindOptionInput) =>
      runMutation(async () => {
        const created = await portfolioApi.createPortfolioKind(input);
        setData((current) =>
          replaceCollection(current, (options) => [
            ...options.filter((option) => option.id !== created.id),
            created,
          ]),
        );
        return created;
      }),
    [runMutation, setData],
  );

  const renameKind = useCallback(
    (id: string, input: UpdatePortfolioKindOptionInput) =>
      runMutation(async () => {
        const renamed = await portfolioApi.updatePortfolioKind(id, input);
        setData((current) =>
          replaceCollection(current, (options) =>
            options.map((option) => (option.id === renamed.id ? renamed : option)),
          ),
        );
        return renamed;
      }),
    [runMutation, setData],
  );

  const deleteKind = useCallback(
    (id: string) =>
      runMutation(async () => {
        await portfolioApi.deletePortfolioKind(id);
        setData((current) =>
          replaceCollection(current, (options) => options.filter((option) => option.id !== id)),
        );
      }),
    [runMutation, setData],
  );

  return {
    options: resource.data?.data ?? [],
    loading: resource.loading,
    error: resource.error,
    reload: resource.reload,
    createKind,
    renameKind,
    deleteKind,
    mutationBusy,
  };
}

export default usePortfolioKindOptions;
