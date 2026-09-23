import {
  ArrowLeft,
  Check,
  ChevronDown,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import type { Category, CategoryKind, CreateCategoryInput, UpdateCategoryInput } from '../types';
import styles from './CategoryCombobox.module.css';

export interface CategoryComboboxProps {
  id?: string;
  name?: string;
  value: string;
  onChange: (categoryId: string) => void;
  categories: Category[];
  kind?: CategoryKind;
  emptyLabel?: string;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void | Promise<void>;
  onCreate?: (input: CreateCategoryInput) => Promise<Category>;
  onRename?: (id: string, input: UpdateCategoryInput) => Promise<Category>;
  onDelete?: (id: string) => Promise<void>;
  allowManage?: boolean;
  className?: string;
}

type PickerRow =
  | { key: 'empty'; type: 'empty' }
  | { key: string; type: 'category'; category: Category }
  | { key: 'create'; type: 'create'; name: string }
  | { key: 'manage'; type: 'manage' };

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase();
}

function isCustomCategory(category: Category): boolean {
  return category.isSystem === false || category.userId != null;
}

function categoryLabel(category: Category, showKind: boolean): string {
  const ownership = isCustomCategory(category) ? 'Custom' : 'System';
  if (!showKind) return ownership;
  return `${category.kind === 'INCOME' ? 'Income' : 'Expense'} · ${ownership}`;
}

function readableError(error: unknown, fallback: string): string {
  const candidate = error as {
    response?: { data?: { error?: { message?: string } } };
    message?: string;
  };
  return candidate.response?.data?.error?.message ?? candidate.message ?? fallback;
}

function compareCategoryNames(left: Category, right: Category): number {
  return (
    left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }) ||
    left.kind.localeCompare(right.kind) ||
    left.id.localeCompare(right.id)
  );
}

/**
 * A controlled category-id field. Text entered while the popup is open only searches the option
 * list; the form value changes after an explicit option/Create choice, like GitHub's branch picker.
 */
export function CategoryCombobox({
  id,
  name,
  value,
  onChange,
  categories,
  kind,
  emptyLabel = 'No category',
  placeholder = 'Search categories',
  ariaLabel,
  disabled = false,
  loading = false,
  error,
  onRetry,
  onCreate,
  onRename,
  onDelete,
  allowManage = false,
  className,
}: CategoryComboboxProps) {
  const generatedId = useId();
  const inputId = id ?? `category-combobox-${generatedId}`;
  const listboxId = `${inputId}-options`;
  const errorId = `${inputId}-error`;
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const actionBusyRef = useRef(false);
  const mountedRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'select' | 'manage'>('select');
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const selectedCategory = categories.find((category) => category.id === value);
  const contextualCategories = useMemo(
    () => categories.filter((category) => !kind || category.kind === kind),
    [categories, kind],
  );
  const normalizedQuery = normalize(query);
  const filteredCategories = useMemo(() => {
    const matches = contextualCategories.filter((category) =>
      normalize(category.name).includes(normalizedQuery),
    );
    return matches.sort((left, right) => {
      if (normalizedQuery) {
        const prefixDifference =
          Number(!normalize(left.name).startsWith(normalizedQuery)) -
          Number(!normalize(right.name).startsWith(normalizedQuery));
        if (prefixDifference) return prefixDifference;
      }
      return compareCategoryNames(left, right);
    });
  }, [contextualCategories, normalizedQuery]);

  const trimmedQuery = query.trim();
  const exactMatch = contextualCategories.some(
    (category) => normalize(category.name) === normalizedQuery,
  );
  const canCreate = Boolean(
    onCreate && kind && trimmedQuery && trimmedQuery.length <= 60 && !exactMatch && !error,
  );
  const manageEnabled = allowManage && Boolean(onRename || onDelete);
  const pickerRows = useMemo<PickerRow[]>(() => {
    const rows: PickerRow[] = [];
    if (!normalizedQuery) rows.push({ key: 'empty', type: 'empty' });
    rows.push(
      ...filteredCategories.map((category): PickerRow => ({
        key: category.id,
        type: 'category',
        category,
      })),
    );
    if (canCreate) rows.push({ key: 'create', type: 'create', name: trimmedQuery });
    if (manageEnabled && !normalizedQuery) rows.push({ key: 'manage', type: 'manage' });
    return rows;
  }, [canCreate, filteredCategories, manageEnabled, normalizedQuery, trimmedQuery]);
  const optionNavigationEnabled = mode === 'select' && !error;
  const safeActiveIndex =
    optionNavigationEnabled && pickerRows.length
      ? Math.min(activeIndex, pickerRows.length - 1)
      : -1;
  const activeRow = safeActiveIndex >= 0 ? pickerRows[safeActiveIndex] : undefined;
  const customCategories = useMemo(
    () => categories.filter(isCustomCategory).sort(compareCategoryNames),
    [categories],
  );
  const filteredCustomCategories = customCategories.filter((category) =>
    normalize(category.name).includes(normalizedQuery),
  );
  const inputDisabled = disabled || loading;
  const validationMessage =
    actionError ??
    (trimmedQuery.length > 60 ? 'Category names must use 60 characters or fewer.' : null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        if (actionBusyRef.current) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        setOpen(false);
        setMode('select');
        setQuery('');
        setEditingId(null);
        setDeletingId(null);
        setActionError(null);
      }
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer, true);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer, true);
  }, [open]);

  function openPicker() {
    if (inputDisabled || open) return;
    setOpen(true);
    setMode('select');
    setQuery('');
    setActiveIndex(0);
    setActionError(null);
    setAnnouncement('Category options opened. Type to search.');
  }

  function closePicker() {
    setOpen(false);
    setMode('select');
    setQuery('');
    setEditingId(null);
    setDeletingId(null);
    setActionError(null);
  }

  function keepInputFocused(event: ReactPointerEvent<HTMLElement>) {
    event.preventDefault();
  }

  function scrollActiveRowIntoView(index: number) {
    window.requestAnimationFrame(() => {
      document.getElementById(`${listboxId}-option-${index}`)?.scrollIntoView({ block: 'nearest' });
    });
  }

  function moveActive(direction: 1 | -1) {
    if (!pickerRows.length) return;
    const next =
      safeActiveIndex < 0
        ? 0
        : (safeActiveIndex + direction + pickerRows.length) % pickerRows.length;
    setActiveIndex(next);
    scrollActiveRowIntoView(next);
  }

  function selectCategory(categoryId: string, label: string) {
    onChange(categoryId);
    setAnnouncement(`${label} selected.`);
    closePicker();
    window.requestAnimationFrame(() => inputRef.current?.select());
  }

  function enterManageMode() {
    setMode('manage');
    setQuery('');
    setEditingId(null);
    setDeletingId(null);
    setActionError(null);
    setAnnouncement('Custom category manager opened.');
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }

  async function createCategory(nameToCreate: string) {
    if (!onCreate || !kind || actionBusyRef.current) return;
    actionBusyRef.current = true;
    setActionBusy(true);
    setActionError(null);
    try {
      const created = await onCreate({ name: nameToCreate, kind });
      if (!mountedRef.current) return;
      onChange(created.id);
      setAnnouncement(`${created.name} created and selected.`);
      closePicker();
      window.requestAnimationFrame(() => {
        if (document.activeElement === inputRef.current) inputRef.current?.select();
      });
    } catch (caught) {
      if (mountedRef.current) {
        setActionError(readableError(caught, 'Could not create this category.'));
      }
    } finally {
      actionBusyRef.current = false;
      if (mountedRef.current) setActionBusy(false);
    }
  }

  function chooseRow(row: PickerRow | undefined) {
    if (!row || actionBusyRef.current) return;
    if (row.type === 'empty') selectCategory('', emptyLabel);
    else if (row.type === 'category') selectCategory(row.category.id, row.category.name);
    else if (row.type === 'create') void createCategory(row.name);
    else enterManageMode();
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (actionBusyRef.current && ['Escape', 'Tab'].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      closePicker();
      window.requestAnimationFrame(() => inputRef.current?.select());
      return;
    }
    if (event.key === 'Tab' && open && mode === 'select') {
      closePicker();
      return;
    }
    if (mode === 'manage' && event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (mode === 'select' && error) {
      if (event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        if (onRetry) {
          setAnnouncement('Retrying category options.');
          void onRetry();
        }
      }
      return;
    }
    if (
      !open &&
      mode === 'select' &&
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      event.preventDefault();
      setOpen(true);
      setQuery(event.key);
      setActiveIndex(0);
      setActionError(null);
      setAnnouncement('Category options opened.');
      return;
    }
    if (!open && ['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) {
      event.preventDefault();
      openPicker();
      return;
    }
    if (!open || mode !== 'select') return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveActive(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveActive(-1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
      scrollActiveRowIntoView(0);
    } else if (event.key === 'End' && pickerRows.length) {
      event.preventDefault();
      const last = pickerRows.length - 1;
      setActiveIndex(last);
      scrollActiveRowIntoView(last);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      chooseRow(activeRow);
    }
  }

  function beginRename(category: Category) {
    setDeletingId(null);
    setEditingId(category.id);
    setRenameValue(category.name);
    setActionError(null);
    window.requestAnimationFrame(() => {
      const renameInput = rootRef.current?.querySelector<HTMLInputElement>(
        `[data-category-rename-id="${category.id}"]`,
      );
      renameInput?.focus();
      renameInput?.select();
    });
  }

  async function saveRename(category: Category) {
    const nextName = renameValue.trim();
    if (!onRename || actionBusyRef.current) return;
    if (!nextName) {
      setActionError('Category name is required.');
      return;
    }
    if (nextName.length > 60) {
      setActionError('Use 60 characters or fewer.');
      return;
    }
    const duplicate = categories.some(
      (candidate) =>
        candidate.id !== category.id &&
        candidate.kind === category.kind &&
        normalize(candidate.name) === normalize(nextName),
    );
    if (duplicate) {
      setActionError(`That ${category.kind.toLowerCase()} category already exists.`);
      return;
    }
    if (nextName === category.name) {
      setEditingId(null);
      return;
    }

    actionBusyRef.current = true;
    setActionBusy(true);
    setActionError(null);
    try {
      const renamed = await onRename(category.id, { name: nextName });
      if (!mountedRef.current) return;
      setEditingId(null);
      setAnnouncement(`${category.name} renamed to ${renamed.name}.`);
    } catch (caught) {
      if (mountedRef.current) {
        setActionError(readableError(caught, 'Could not rename this category.'));
      }
    } finally {
      actionBusyRef.current = false;
      if (mountedRef.current) setActionBusy(false);
    }
  }

  async function deleteCategory(category: Category) {
    if (!onDelete || actionBusyRef.current) return;
    actionBusyRef.current = true;
    setActionBusy(true);
    setActionError(null);
    try {
      await onDelete(category.id);
      if (!mountedRef.current) return;
      if (value === category.id) onChange('');
      setDeletingId(null);
      setAnnouncement(`${category.name} deleted.`);
    } catch (caught) {
      if (mountedRef.current) {
        setActionError(
          readableError(caught, 'Could not delete this category. It may already be in use.'),
        );
      }
    } finally {
      actionBusyRef.current = false;
      if (mountedRef.current) setActionBusy(false);
    }
  }

  const resultAnnouncement =
    open && mode === 'select' && error
      ? `Category options are unavailable.${onRetry ? ' Press Enter to retry.' : ''}`
      : open && mode === 'select'
        ? `${filteredCategories.length} ${filteredCategories.length === 1 ? 'category' : 'categories'} found.${canCreate ? ' A create option is available.' : ''}`
        : announcement;

  return (
    <div
      ref={rootRef}
      className={[styles.root, className].filter(Boolean).join(' ')}
      onBlur={(event) => {
        if (open && !actionBusyRef.current && !event.currentTarget.contains(event.relatedTarget)) {
          closePicker();
        }
      }}
    >
      {name && <input type="hidden" name={name} value={value} />}
      <div className={styles.control} data-open={open || undefined}>
        <Search className={styles.searchIcon} size={16} aria-hidden="true" />
        <input
          ref={inputRef}
          id={inputId}
          className={styles.input}
          type="text"
          role={mode === 'select' ? 'combobox' : 'searchbox'}
          aria-label={mode === 'manage' ? 'Search custom categories' : ariaLabel}
          aria-autocomplete={mode === 'select' ? 'list' : undefined}
          aria-haspopup={mode === 'select' ? 'listbox' : undefined}
          aria-expanded={mode === 'select' ? open && !error : undefined}
          aria-controls={mode === 'select' && open && !error ? listboxId : undefined}
          aria-activedescendant={
            mode === 'select' && open && !error && safeActiveIndex >= 0
              ? `${listboxId}-option-${safeActiveIndex}`
              : undefined
          }
          aria-busy={loading || actionBusy || undefined}
          aria-describedby={validationMessage || error ? errorId : undefined}
          autoComplete="off"
          spellCheck="false"
          disabled={inputDisabled}
          readOnly={actionBusy}
          placeholder={loading ? 'Loading categories…' : open ? placeholder : emptyLabel}
          value={open ? query : (selectedCategory?.name ?? '')}
          onFocus={openPicker}
          onClick={openPicker}
          onChange={(event) => {
            if (!open) {
              setOpen(true);
              setMode('select');
            }
            setQuery(event.target.value);
            setActiveIndex(0);
            setActionError(null);
          }}
          onKeyDown={handleInputKeyDown}
        />
        {loading ? (
          <LoaderCircle className={styles.spinner} size={17} aria-hidden="true" />
        ) : (
          <ChevronDown className={styles.chevron} size={17} aria-hidden="true" />
        )}
      </div>

      {open && !inputDisabled && (
        <div
          className={styles.popup}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            if (actionBusyRef.current) return;
            closePicker();
            window.requestAnimationFrame(() => {
              inputRef.current?.focus();
              inputRef.current?.select();
            });
          }}
        >
          {mode === 'select' ? (
            <>
              {error ? (
                <div className={styles.message}>
                  <p id={errorId} role="alert">
                    {readableError(error, 'Could not load categories.')}
                  </p>
                  {onRetry && (
                    <button
                      type="button"
                      className={styles.textButton}
                      onClick={() => void onRetry()}
                    >
                      Try again
                    </button>
                  )}
                </div>
              ) : (
                <div id={listboxId} className={styles.options} role="listbox">
                  {pickerRows.map((row, index) => {
                    const selected =
                      (row.type === 'empty' && !value) ||
                      (row.type === 'category' && row.category.id === value);
                    return (
                      <button
                        id={`${listboxId}-option-${index}`}
                        key={row.key}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        tabIndex={-1}
                        className={styles.option}
                        data-active={index === safeActiveIndex || undefined}
                        disabled={actionBusy}
                        onPointerDown={keepInputFocused}
                        onPointerMove={() => setActiveIndex(index)}
                        onClick={() => chooseRow(row)}
                      >
                        <span className={styles.check} aria-hidden="true">
                          {selected && <Check size={15} />}
                        </span>
                        {row.type === 'empty' ? (
                          <span className={styles.optionName}>{emptyLabel}</span>
                        ) : row.type === 'category' ? (
                          <>
                            <span className={styles.optionName}>{row.category.name}</span>
                            <span className={styles.optionMeta}>
                              {categoryLabel(row.category, !kind)}
                            </span>
                          </>
                        ) : row.type === 'create' ? (
                          <>
                            <Plus size={15} aria-hidden="true" />
                            <span className={styles.optionName}>
                              Create “{row.name}” as a new {kind?.toLowerCase()} category
                            </span>
                          </>
                        ) : (
                          <>
                            <Settings2 size={15} aria-hidden="true" />
                            <span className={styles.optionName}>Manage custom categories</span>
                          </>
                        )}
                      </button>
                    );
                  })}
                  {!pickerRows.length && (
                    <p className={styles.noResults}>No matching categories.</p>
                  )}
                </div>
              )}
              {!error && validationMessage && (
                <p id={errorId} className={styles.validation} role="alert">
                  {validationMessage}
                </p>
              )}
            </>
          ) : (
            <section className={styles.manager} aria-label="Manage custom categories">
              <header className={styles.managerHeader}>
                <button
                  type="button"
                  className={styles.iconButton}
                  aria-label="Back to category choices"
                  onClick={() => {
                    setMode('select');
                    setQuery('');
                    setEditingId(null);
                    setDeletingId(null);
                    setActionError(null);
                    window.requestAnimationFrame(() => inputRef.current?.focus());
                  }}
                >
                  <ArrowLeft size={16} />
                </button>
                <strong>Manage custom categories</strong>
              </header>
              <div className={styles.manageList}>
                {filteredCustomCategories.map((category) => (
                  <article className={styles.manageRow} key={category.id}>
                    {editingId === category.id ? (
                      <div
                        className={styles.renameForm}
                        role="group"
                        aria-label={`Rename ${category.name}`}
                      >
                        <label className="sr-only" htmlFor={`${inputId}-rename-${category.id}`}>
                          New name for {category.name}
                        </label>
                        <input
                          id={`${inputId}-rename-${category.id}`}
                          data-category-rename-id={category.id}
                          className={styles.renameInput}
                          maxLength={60}
                          value={renameValue}
                          disabled={actionBusy}
                          onChange={(event) => {
                            setRenameValue(event.target.value);
                            setActionError(null);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === 'Escape') {
                              event.preventDefault();
                              event.stopPropagation();
                              setEditingId(null);
                              setActionError(null);
                              inputRef.current?.focus();
                            } else if (event.key === 'Enter') {
                              event.preventDefault();
                              event.stopPropagation();
                              void saveRename(category);
                            }
                          }}
                        />
                        <button
                          type="button"
                          className={styles.smallButton}
                          disabled={actionBusy || !renameValue.trim()}
                          onClick={() => void saveRename(category)}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className={styles.iconButton}
                          aria-label={`Cancel renaming ${category.name}`}
                          disabled={actionBusy}
                          onClick={() => {
                            setEditingId(null);
                            setActionError(null);
                          }}
                        >
                          <X size={15} />
                        </button>
                      </div>
                    ) : deletingId === category.id ? (
                      <div
                        className={styles.confirmDelete}
                        role="group"
                        aria-label={`Delete ${category.name}?`}
                      >
                        <span>Delete “{category.name}”?</span>
                        <small>Categories already in use cannot be deleted.</small>
                        <div className={styles.confirmActions}>
                          <button
                            type="button"
                            className={styles.smallButton}
                            disabled={actionBusy}
                            onClick={() => {
                              setDeletingId(null);
                              setActionError(null);
                            }}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className={styles.dangerButton}
                            disabled={actionBusy}
                            onClick={() => void deleteCategory(category)}
                          >
                            {actionBusy ? 'Deleting…' : 'Delete'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <span className={styles.manageName}>
                          <strong>{category.name}</strong>
                          <small>{category.kind === 'INCOME' ? 'Income' : 'Expense'}</small>
                        </span>
                        {onRename && (
                          <button
                            type="button"
                            className={styles.iconButton}
                            aria-label={`Rename ${category.name}`}
                            disabled={actionBusy}
                            onClick={() => beginRename(category)}
                          >
                            <Pencil size={15} />
                          </button>
                        )}
                        {onDelete && (
                          <button
                            type="button"
                            className={styles.dangerIconButton}
                            aria-label={`Delete ${category.name}`}
                            disabled={actionBusy}
                            onClick={() => {
                              setEditingId(null);
                              setDeletingId(category.id);
                              setActionError(null);
                            }}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </>
                    )}
                  </article>
                ))}
                {!filteredCustomCategories.length && (
                  <p className={styles.noResults}>
                    {customCategories.length
                      ? 'No matching custom categories.'
                      : 'You have not created a custom category yet.'}
                  </p>
                )}
              </div>
              {actionError && (
                <p id={errorId} className={styles.validation} role="alert">
                  {actionError}
                </p>
              )}
            </section>
          )}
        </div>
      )}

      <span className={styles.liveRegion} aria-live="polite" aria-atomic="true">
        {resultAnnouncement}
      </span>
    </div>
  );
}

export default CategoryCombobox;
