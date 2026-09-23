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
import type {
  CreatePortfolioKindOptionInput,
  PortfolioKindOption,
  PortfolioKindScope,
  UpdatePortfolioKindOptionInput,
} from '../types';
import styles from './CategoryCombobox.module.css';

export interface PortfolioBuiltInKind<Kind extends string> {
  value: Kind;
  label: string;
  description?: string;
  keywords?: readonly string[];
}

export interface PortfolioKindSelection<Kind extends string> {
  kind: Kind;
  kindOptionId: string;
}

export interface PortfolioKindComboboxProps<Kind extends string> {
  id?: string;
  scope: PortfolioKindScope;
  kind: Kind;
  kindOptionId: string;
  customKind: Kind;
  builtInOptions: readonly PortfolioBuiltInKind<Kind>[];
  options: PortfolioKindOption[];
  onChange: (selection: PortfolioKindSelection<Kind>) => void;
  selectedCustomName?: string;
  ariaLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void | Promise<void>;
  onCreate?: (input: CreatePortfolioKindOptionInput) => Promise<PortfolioKindOption>;
  onRename?: (id: string, input: UpdatePortfolioKindOptionInput) => Promise<PortfolioKindOption>;
  onDelete?: (id: string) => Promise<void>;
  allowManage?: boolean;
  invalid?: boolean;
  required?: boolean;
  className?: string;
}

type PickerRow<Kind extends string> =
  | { key: string; type: 'built-in'; option: PortfolioBuiltInKind<Kind> }
  | { key: string; type: 'custom'; option: PortfolioKindOption }
  | { key: 'create'; type: 'create'; name: string }
  | { key: 'manage'; type: 'manage' };

function normalize(value: string): string {
  return value.normalize('NFKC').trim().toLocaleLowerCase();
}

function normalizeBuiltInAlias(value: string): string {
  return normalize(value).replace(/[_-]+/gu, ' ').replace(/\s+/gu, ' ').trim();
}

function readableError(error: unknown, fallback: string): string {
  const candidate = error as {
    response?: { data?: { error?: { message?: string } } };
    message?: string;
  };
  return candidate.response?.data?.error?.message ?? candidate.message ?? fallback;
}

function compareNames(left: { name: string; id: string }, right: { name: string; id: string }) {
  return (
    left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }) ||
    left.id.localeCompare(right.id)
  );
}

function scopeLabel(scope: PortfolioKindScope): string {
  return scope === 'ASSET' ? 'asset type' : 'liability type';
}

function builtInSearchText<Kind extends string>(option: PortfolioBuiltInKind<Kind>): string {
  return normalizeBuiltInAlias(
    [option.label, option.description, ...(option.keywords ?? [])].filter(Boolean).join(' '),
  );
}

/**
 * A GitHub-style picker that merges protected canonical kinds with the member's reusable custom
 * portfolio classifications. A custom choice keeps the server's canonical kind at `customKind`
 * and stores its identity separately in `kindOptionId`.
 */
export function PortfolioKindCombobox<Kind extends string>({
  id,
  scope,
  kind,
  kindOptionId,
  customKind,
  builtInOptions,
  options,
  onChange,
  selectedCustomName,
  ariaLabel,
  placeholder,
  disabled = false,
  loading = false,
  error,
  onRetry,
  onCreate,
  onRename,
  onDelete,
  allowManage = false,
  invalid = false,
  required = false,
  className,
}: PortfolioKindComboboxProps<Kind>) {
  const generatedId = useId();
  const inputId = id ?? `portfolio-kind-${generatedId}`;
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

  const typeLabel = scopeLabel(scope);
  const contextualOptions = useMemo(
    () => options.filter((option) => option.scope === scope).sort(compareNames),
    [options, scope],
  );
  const selectedCustomOption = contextualOptions.find((option) => option.id === kindOptionId);
  const selectedBuiltIn = builtInOptions.find((option) => option.value === kind);
  const selectedLabel = kindOptionId
    ? (selectedCustomOption?.name ?? selectedCustomName ?? 'Custom type')
    : (selectedBuiltIn?.label ?? 'Choose a type');
  const normalizedQuery = normalize(query);
  const normalizedAliasQuery = normalizeBuiltInAlias(query);

  const filteredBuiltIns = useMemo(() => {
    const matches = builtInOptions
      .map((option, index) => ({ option, index }))
      .filter(({ option }) => builtInSearchText(option).includes(normalizedAliasQuery));
    if (!normalizedQuery) return matches;
    return matches.sort((left, right) => {
      const prefixDifference =
        Number(!normalizeBuiltInAlias(left.option.label).startsWith(normalizedAliasQuery)) -
        Number(!normalizeBuiltInAlias(right.option.label).startsWith(normalizedAliasQuery));
      return prefixDifference || left.index - right.index;
    });
  }, [builtInOptions, normalizedAliasQuery, normalizedQuery]);

  const filteredCustomOptions = useMemo(() => {
    const matches = contextualOptions.filter((option) =>
      normalize(option.name).includes(normalizedQuery),
    );
    if (!normalizedQuery) return matches;
    return matches.sort((left, right) => {
      const prefixDifference =
        Number(!normalize(left.name).startsWith(normalizedQuery)) -
        Number(!normalize(right.name).startsWith(normalizedQuery));
      return prefixDifference || compareNames(left, right);
    });
  }, [contextualOptions, normalizedQuery]);

  const trimmedQuery = query.trim();
  const exactMatch =
    builtInOptions.some(
      (option) =>
        normalizeBuiltInAlias(option.label) === normalizedAliasQuery ||
        option.keywords?.some((keyword) => normalizeBuiltInAlias(keyword) === normalizedAliasQuery),
    ) || contextualOptions.some((option) => normalize(option.name) === normalizedQuery);
  const canCreate = Boolean(
    onCreate && trimmedQuery && trimmedQuery.length <= 60 && !exactMatch && !error,
  );
  const manageEnabled = allowManage && Boolean(onRename || onDelete) && !error;
  const pickerRows = useMemo<PickerRow<Kind>[]>(() => {
    const rows: PickerRow<Kind>[] = [
      ...filteredBuiltIns.map(({ option }): PickerRow<Kind> => ({
        key: `built-in:${option.value}`,
        type: 'built-in',
        option,
      })),
      ...filteredCustomOptions.map((option): PickerRow<Kind> => ({
        key: `custom:${option.id}`,
        type: 'custom',
        option,
      })),
    ];
    if (canCreate) rows.push({ key: 'create', type: 'create', name: trimmedQuery });
    if (manageEnabled && !normalizedQuery) rows.push({ key: 'manage', type: 'manage' });
    return rows;
  }, [
    canCreate,
    filteredBuiltIns,
    filteredCustomOptions,
    manageEnabled,
    normalizedQuery,
    trimmedQuery,
  ]);
  const safeActiveIndex =
    mode === 'select' && pickerRows.length ? Math.min(activeIndex, pickerRows.length - 1) : -1;
  const activeRow = safeActiveIndex >= 0 ? pickerRows[safeActiveIndex] : undefined;
  const managerOptions = contextualOptions.filter((option) =>
    normalize(option.name).includes(normalizedQuery),
  );
  const inputDisabled = disabled || loading;
  const validationMessage =
    actionError ??
    (trimmedQuery.length > 60 ? 'Type names must use 60 characters or fewer.' : null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return;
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
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer, true);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer, true);
  }, [open]);

  function openPicker() {
    if (inputDisabled || open) return;
    setOpen(true);
    setMode('select');
    setQuery('');
    const selectedIndex = kindOptionId
      ? pickerRows.findIndex((row) => row.type === 'custom' && row.option.id === kindOptionId)
      : pickerRows.findIndex((row) => row.type === 'built-in' && row.option.value === kind);
    setActiveIndex(Math.max(0, selectedIndex));
    setActionError(null);
    setAnnouncement(`${typeLabel} options opened. Type to search.`);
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

  function selectKind(selection: PortfolioKindSelection<Kind>, label: string) {
    onChange(selection);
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
    setAnnouncement(`Custom ${typeLabel} manager opened.`);
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }

  async function createKind(name: string) {
    if (!onCreate || actionBusyRef.current) return;
    actionBusyRef.current = true;
    setActionBusy(true);
    setActionError(null);
    try {
      const created = await onCreate({ scope, name });
      if (!mountedRef.current) return;
      onChange({ kind: customKind, kindOptionId: created.id });
      setAnnouncement(`${created.name} created and selected.`);
      closePicker();
      window.requestAnimationFrame(() => inputRef.current?.select());
    } catch (caught) {
      if (mountedRef.current) {
        setActionError(readableError(caught, `Could not create this ${typeLabel}.`));
      }
    } finally {
      actionBusyRef.current = false;
      if (mountedRef.current) setActionBusy(false);
    }
  }

  function chooseRow(row: PickerRow<Kind> | undefined) {
    if (!row || actionBusyRef.current) return;
    if (row.type === 'built-in') {
      selectKind({ kind: row.option.value, kindOptionId: '' }, row.option.label);
    } else if (row.type === 'custom') {
      selectKind({ kind: customKind, kindOptionId: row.option.id }, row.option.name);
    } else if (row.type === 'create') {
      void createKind(row.name);
    } else {
      enterManageMode();
    }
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
    if (!open && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      setOpen(true);
      setMode('select');
      setQuery(event.key);
      setActiveIndex(0);
      setActionError(null);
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
      event.stopPropagation();
      chooseRow(activeRow);
    }
  }

  function beginRename(option: PortfolioKindOption) {
    setDeletingId(null);
    setEditingId(option.id);
    setRenameValue(option.name);
    setActionError(null);
    window.requestAnimationFrame(() => {
      const renameInput = rootRef.current?.querySelector<HTMLInputElement>(
        `[data-portfolio-kind-rename-id="${option.id}"]`,
      );
      renameInput?.focus();
      renameInput?.select();
    });
  }

  async function saveRename(option: PortfolioKindOption) {
    const nextName = renameValue.trim();
    if (!onRename || actionBusyRef.current) return;
    if (!nextName) {
      setActionError('Type name is required.');
      return;
    }
    if (nextName.length > 60) {
      setActionError('Use 60 characters or fewer.');
      return;
    }
    const normalizedNextAlias = normalizeBuiltInAlias(nextName);
    const duplicate =
      builtInOptions.some(
        (candidate) =>
          normalizeBuiltInAlias(candidate.label) === normalizedNextAlias ||
          candidate.keywords?.some(
            (keyword) => normalizeBuiltInAlias(keyword) === normalizedNextAlias,
          ),
      ) ||
      contextualOptions.some(
        (candidate) =>
          candidate.id !== option.id && normalize(candidate.name) === normalize(nextName),
      );
    if (duplicate) {
      setActionError(`That ${typeLabel} already exists.`);
      return;
    }
    if (nextName === option.name) {
      setEditingId(null);
      return;
    }

    actionBusyRef.current = true;
    setActionBusy(true);
    setActionError(null);
    try {
      const renamed = await onRename(option.id, { name: nextName });
      if (!mountedRef.current) return;
      setEditingId(null);
      setAnnouncement(`${option.name} renamed to ${renamed.name}.`);
    } catch (caught) {
      if (mountedRef.current) {
        setActionError(readableError(caught, `Could not rename this ${typeLabel}.`));
      }
    } finally {
      actionBusyRef.current = false;
      if (mountedRef.current) setActionBusy(false);
    }
  }

  async function deleteKind(option: PortfolioKindOption) {
    if (!onDelete || actionBusyRef.current) return;
    actionBusyRef.current = true;
    setActionBusy(true);
    setActionError(null);
    try {
      await onDelete(option.id);
      if (!mountedRef.current) return;
      if (kindOptionId === option.id) onChange({ kind: customKind, kindOptionId: '' });
      setDeletingId(null);
      setAnnouncement(`${option.name} deleted.`);
    } catch (caught) {
      if (mountedRef.current) {
        setActionError(
          readableError(caught, `Could not delete this ${typeLabel}. It may already be in use.`),
        );
      }
    } finally {
      actionBusyRef.current = false;
      if (mountedRef.current) setActionBusy(false);
    }
  }

  const resultAnnouncement =
    open && mode === 'select'
      ? `${filteredBuiltIns.length + filteredCustomOptions.length} matching ${typeLabel} options.${canCreate ? ' A create option is available.' : ''}`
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
      <div
        className={styles.control}
        data-open={open || undefined}
        data-invalid={invalid || undefined}
      >
        <Search className={styles.searchIcon} size={16} aria-hidden="true" />
        <input
          ref={inputRef}
          id={inputId}
          className={styles.input}
          type="text"
          role={mode === 'select' ? 'combobox' : 'searchbox'}
          aria-label={mode === 'manage' ? `Search custom ${typeLabel}s` : ariaLabel}
          aria-autocomplete={mode === 'select' ? 'list' : undefined}
          aria-haspopup={mode === 'select' ? 'listbox' : undefined}
          aria-expanded={mode === 'select' ? open : undefined}
          aria-controls={mode === 'select' && open ? listboxId : undefined}
          aria-activedescendant={
            mode === 'select' && open && safeActiveIndex >= 0
              ? `${listboxId}-option-${safeActiveIndex}`
              : undefined
          }
          aria-busy={loading || actionBusy || undefined}
          aria-describedby={validationMessage || error ? errorId : undefined}
          aria-invalid={invalid || undefined}
          aria-required={required || undefined}
          autoComplete="off"
          spellCheck="false"
          disabled={inputDisabled}
          readOnly={actionBusy}
          placeholder={
            loading
              ? 'Loading types…'
              : open
                ? (placeholder ?? `Search ${typeLabel}s`)
                : 'Choose a type'
          }
          value={open ? query : selectedLabel}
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
            window.requestAnimationFrame(() => inputRef.current?.focus());
          }}
        >
          {mode === 'select' ? (
            <>
              <div id={listboxId} className={styles.options} role="listbox">
                {pickerRows.map((row, index) => {
                  const selected =
                    (row.type === 'built-in' && !kindOptionId && row.option.value === kind) ||
                    (row.type === 'custom' && row.option.id === kindOptionId);
                  return (
                    <button
                      id={`${listboxId}-option-${index}`}
                      key={row.key}
                      type="button"
                      role="option"
                      aria-label={row.type === 'manage' ? `Manage custom ${typeLabel}s` : undefined}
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
                        {selected ? (
                          <Check size={15} />
                        ) : row.type === 'create' ? (
                          <Plus size={15} />
                        ) : row.type === 'manage' ? (
                          <Settings2 size={15} />
                        ) : null}
                      </span>
                      {row.type === 'built-in' ? (
                        <>
                          <span className={styles.optionName}>{row.option.label}</span>
                          <span className={styles.optionMeta}>
                            {row.option.description ?? 'Built in'}
                          </span>
                        </>
                      ) : row.type === 'custom' ? (
                        <>
                          <span className={styles.optionName}>{row.option.name}</span>
                          <span className={styles.optionMeta}>Custom</span>
                        </>
                      ) : row.type === 'create' ? (
                        <span className={`${styles.optionName} ${styles.optionWide}`}>
                          Create “{row.name}” as a new {typeLabel}
                        </span>
                      ) : (
                        <span
                          className={`${styles.optionName} ${styles.optionWide} ${styles.manageOptionName}`}
                        >
                          Manage custom types
                        </span>
                      )}
                    </button>
                  );
                })}
                {!pickerRows.length && <p className={styles.noResults}>No matching types.</p>}
              </div>
              {error && (
                <div className={styles.message} id={errorId} role="alert">
                  <p>{readableError(error, `Could not load custom ${typeLabel}s.`)}</p>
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
              )}
              {!error && validationMessage && (
                <p id={errorId} className={styles.validation} role="alert">
                  {validationMessage}
                </p>
              )}
            </>
          ) : (
            <section className={styles.manager} aria-label={`Manage custom ${typeLabel}s`}>
              <header className={styles.managerHeader}>
                <button
                  type="button"
                  className={styles.iconButton}
                  aria-label={`Back to ${typeLabel} choices`}
                  disabled={actionBusy}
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
                <strong>Manage custom types</strong>
              </header>
              <div className={styles.manageList}>
                {managerOptions.map((option) => (
                  <article className={styles.manageRow} key={option.id}>
                    {editingId === option.id ? (
                      <div
                        className={styles.renameForm}
                        role="group"
                        aria-label={`Rename ${option.name}`}
                      >
                        <label className="sr-only" htmlFor={`${inputId}-rename-${option.id}`}>
                          New name for {option.name}
                        </label>
                        <input
                          id={`${inputId}-rename-${option.id}`}
                          data-portfolio-kind-rename-id={option.id}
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
                              void saveRename(option);
                            }
                          }}
                        />
                        <button
                          type="button"
                          className={styles.smallButton}
                          disabled={actionBusy || !renameValue.trim()}
                          onClick={() => void saveRename(option)}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className={styles.iconButton}
                          aria-label={`Cancel renaming ${option.name}`}
                          disabled={actionBusy}
                          onClick={() => {
                            setEditingId(null);
                            setActionError(null);
                          }}
                        >
                          <X size={15} />
                        </button>
                      </div>
                    ) : deletingId === option.id ? (
                      <div
                        className={styles.confirmDelete}
                        role="group"
                        aria-label={`Delete ${option.name}?`}
                      >
                        <span>Delete “{option.name}”?</span>
                        <small>Types already in use cannot be deleted.</small>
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
                            onClick={() => void deleteKind(option)}
                          >
                            {actionBusy ? 'Deleting…' : 'Delete'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <span className={styles.manageName}>
                          <strong>{option.name}</strong>
                          <small>Custom {typeLabel}</small>
                        </span>
                        {onRename && (
                          <button
                            type="button"
                            className={styles.iconButton}
                            aria-label={`Rename ${option.name}`}
                            disabled={actionBusy}
                            onClick={() => beginRename(option)}
                          >
                            <Pencil size={15} />
                          </button>
                        )}
                        {onDelete && (
                          <button
                            type="button"
                            className={styles.dangerIconButton}
                            aria-label={`Delete ${option.name}`}
                            disabled={actionBusy}
                            onClick={() => {
                              setEditingId(null);
                              setDeletingId(option.id);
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
                {!managerOptions.length && (
                  <p className={styles.noResults}>
                    {contextualOptions.length
                      ? `No matching custom ${typeLabel}s.`
                      : `You have not created a custom ${typeLabel} yet.`}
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

export default PortfolioKindCombobox;
