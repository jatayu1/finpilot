import { useCallback, useRef, useState } from 'react';
import { useResource } from './useResource';
import { categoriesApi } from '../services';
import type {
  Category,
  CollectionResult,
  CreateCategoryInput,
  UpdateCategoryInput,
} from '../types';

function sortCategories(categories: Category[]): Category[] {
  return [...categories].sort(
    (left, right) =>
      left.kind.localeCompare(right.kind) ||
      left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }) ||
      left.id.localeCompare(right.id),
  );
}

function replaceCollection(
  collection: CollectionResult<Category> | null,
  transform: (categories: Category[]) => Category[],
): CollectionResult<Category> | null {
  if (!collection) return collection;
  const data = sortCategories(transform(collection.data));
  return { ...collection, data, total: data.length, pageSize: data.length };
}

export interface UseCategoryOptionsResult {
  collection: CollectionResult<Category> | null;
  categories: Category[];
  loading: boolean;
  error: unknown;
  reload: () => Promise<void>;
  createCategory: (input: CreateCategoryInput) => Promise<Category>;
  renameCategory: (id: string, input: UpdateCategoryInput) => Promise<Category>;
  deleteCategory: (id: string) => Promise<void>;
  mutationBusy: boolean;
  mutationError: unknown;
  clearMutationError: () => void;
}

/**
 * Owns the shared system + custom category option list and keeps it current after inline CRUD.
 * A synchronous ref guards rapid double clicks/Enter presses before React can disable controls.
 */
export function useCategoryOptions(): UseCategoryOptionsResult {
  const resource = useResource(() => categoriesApi.listCategories(), []);
  const { setData } = resource;
  const mutationInFlight = useRef(false);
  const [mutationBusy, setMutationBusy] = useState(false);
  const [mutationError, setMutationError] = useState<unknown>(null);

  const runMutation = useCallback(async <T>(operation: () => Promise<T>): Promise<T> => {
    if (mutationInFlight.current) {
      throw new Error('A category change is already in progress.');
    }

    mutationInFlight.current = true;
    setMutationBusy(true);
    setMutationError(null);
    try {
      return await operation();
    } catch (caught) {
      setMutationError(caught);
      throw caught;
    } finally {
      mutationInFlight.current = false;
      setMutationBusy(false);
    }
  }, []);

  const createCategory = useCallback(
    (input: CreateCategoryInput) =>
      runMutation(async () => {
        const created = await categoriesApi.createCategory(input);
        setData((current) =>
          replaceCollection(current, (categories) => [
            ...categories.filter((category) => category.id !== created.id),
            created,
          ]),
        );
        return created;
      }),
    [runMutation, setData],
  );

  const renameCategory = useCallback(
    (id: string, input: UpdateCategoryInput) =>
      runMutation(async () => {
        const renamed = await categoriesApi.updateCategory(id, input);
        setData((current) =>
          replaceCollection(current, (categories) =>
            categories.map((category) => (category.id === renamed.id ? renamed : category)),
          ),
        );
        return renamed;
      }),
    [runMutation, setData],
  );

  const deleteCategory = useCallback(
    (id: string) =>
      runMutation(async () => {
        await categoriesApi.deleteCategory(id);
        setData((current) =>
          replaceCollection(current, (categories) =>
            categories.filter((category) => category.id !== id),
          ),
        );
      }),
    [runMutation, setData],
  );

  return {
    collection: resource.data,
    categories: resource.data?.data ?? [],
    loading: resource.loading,
    error: resource.error,
    reload: resource.reload,
    createCategory,
    renameCategory,
    deleteCategory,
    mutationBusy,
    mutationError,
    clearMutationError: useCallback(() => setMutationError(null), []),
  };
}

export default useCategoryOptions;
