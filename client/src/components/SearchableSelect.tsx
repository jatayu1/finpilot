import { Check, ChevronDown, LoaderCircle, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import styles from './SearchableSelect.module.css';

export interface SearchableSelectOption<Value extends string = string> {
  value: Value;
  label: string;
  description?: string;
  keywords?: readonly string[];
  disabled?: boolean;
}

export interface SearchableSelectProps<Value extends string = string> {
  id?: string;
  name?: string;
  value: Value;
  onChange: (value: Value) => void;
  onBlur?: () => void;
  options: readonly SearchableSelectOption<Value>[];
  ariaLabel?: string;
  ariaDescribedBy?: string;
  emptyLabel?: string;
  placeholder?: string;
  noResultsLabel?: string;
  disabled?: boolean;
  loading?: boolean;
  required?: boolean;
  invalid?: boolean;
  className?: string;
}

function normalize(value: string): string {
  return value.normalize('NFKC').trim().toLocaleLowerCase();
}

function optionSearchText(option: SearchableSelectOption): string {
  return [option.label, option.description, ...(option.keywords ?? [])]
    .filter(Boolean)
    .join(' ')
    .normalize('NFKC')
    .toLocaleLowerCase();
}

/**
 * A controlled, searchable picker for a finite set of values.
 *
 * Unlike CategoryCombobox, this component deliberately has no Create action. It is used when a
 * choice must point at an already complete record (for example an account) or a fixed API value.
 */
export function SearchableSelect<Value extends string = string>({
  id,
  name,
  value,
  onChange,
  onBlur,
  options,
  ariaLabel,
  ariaDescribedBy,
  emptyLabel = 'Choose an option',
  placeholder = 'Search options',
  noResultsLabel = 'No matching options.',
  disabled = false,
  loading = false,
  required = false,
  invalid = false,
  className,
}: SearchableSelectProps<Value>) {
  const generatedId = useId();
  const inputId = id ?? `searchable-select-${generatedId}`;
  const listboxId = `${inputId}-options`;
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [announcement, setAnnouncement] = useState('');

  const selectedOption = options.find((option) => option.value === value);
  const normalizedQuery = normalize(query);
  const filteredOptions = useMemo(() => {
    const matches = options
      .map((option, sourceIndex) => ({ option, sourceIndex }))
      .filter(({ option }) => optionSearchText(option).includes(normalizedQuery));

    if (!normalizedQuery) return matches;

    return matches.sort((left, right) => {
      const leftLabel = normalize(left.option.label);
      const rightLabel = normalize(right.option.label);
      const prefixDifference =
        Number(!leftLabel.startsWith(normalizedQuery)) -
        Number(!rightLabel.startsWith(normalizedQuery));
      return prefixDifference || left.sourceIndex - right.sourceIndex;
    });
  }, [normalizedQuery, options]);
  const safeActiveIndex = filteredOptions.length
    ? Math.min(activeIndex, filteredOptions.length - 1)
    : -1;
  const inputDisabled = disabled || loading;

  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer, true);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer, true);
  }, [open]);

  useEffect(() => {
    if (!inputDisabled) return;
    const frame = window.requestAnimationFrame(() => {
      setOpen(false);
      setQuery('');
    });
    return () => window.cancelAnimationFrame(frame);
  }, [inputDisabled]);

  function initialActiveIndex(): number {
    const selectedIndex = options.findIndex((option) => option.value === value && !option.disabled);
    return selectedIndex >= 0
      ? selectedIndex
      : Math.max(
          0,
          options.findIndex((option) => !option.disabled),
        );
  }

  function openPicker() {
    if (inputDisabled || open) return;
    setOpen(true);
    setQuery('');
    setActiveIndex(initialActiveIndex());
    setAnnouncement(`${options.length} options available. Type to search.`);
  }

  function closePicker() {
    setOpen(false);
    setQuery('');
  }

  function keepInputFocused(event: ReactPointerEvent<HTMLElement>) {
    event.preventDefault();
  }

  function scrollActiveOptionIntoView(index: number) {
    window.requestAnimationFrame(() => {
      document.getElementById(`${listboxId}-option-${index}`)?.scrollIntoView({ block: 'nearest' });
    });
  }

  function nextEnabledIndex(start: number, direction: 1 | -1): number {
    if (!filteredOptions.length) return -1;
    for (let offset = 1; offset <= filteredOptions.length; offset += 1) {
      const index = (start + direction * offset + filteredOptions.length) % filteredOptions.length;
      if (!filteredOptions[index]?.option.disabled) return index;
    }
    return -1;
  }

  function moveActive(direction: 1 | -1) {
    const next = nextEnabledIndex(safeActiveIndex, direction);
    if (next < 0) return;
    setActiveIndex(next);
    scrollActiveOptionIntoView(next);
  }

  function chooseOption(option: SearchableSelectOption<Value> | undefined) {
    if (!option || option.disabled) return;
    onChange(option.value);
    setAnnouncement(`${option.label} selected.`);
    closePicker();
    window.requestAnimationFrame(() => inputRef.current?.select());
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      closePicker();
      window.requestAnimationFrame(() => inputRef.current?.select());
      return;
    }
    if (event.key === 'Tab' && open) {
      closePicker();
      return;
    }
    if (!open && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      setOpen(true);
      setQuery(event.key);
      setActiveIndex(0);
      setAnnouncement('Options opened.');
      return;
    }
    if (!open && ['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) {
      event.preventDefault();
      openPicker();
      return;
    }
    if (!open) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveActive(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveActive(-1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      const first = filteredOptions.findIndex(({ option }) => !option.disabled);
      if (first >= 0) {
        setActiveIndex(first);
        scrollActiveOptionIntoView(first);
      }
    } else if (event.key === 'End') {
      event.preventDefault();
      const last = filteredOptions.findLastIndex(({ option }) => !option.disabled);
      if (last >= 0) {
        setActiveIndex(last);
        scrollActiveOptionIntoView(last);
      }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      chooseOption(filteredOptions[safeActiveIndex]?.option);
    }
  }

  const resultAnnouncement = open
    ? `${filteredOptions.length} ${filteredOptions.length === 1 ? 'option' : 'options'} found.`
    : announcement;

  return (
    <div
      ref={rootRef}
      className={[styles.root, className].filter(Boolean).join(' ')}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          if (open) closePicker();
          onBlur?.();
        }
      }}
    >
      {name && <input type="hidden" name={name} value={value} />}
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
          role="combobox"
          aria-label={ariaLabel}
          aria-autocomplete="list"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          aria-activedescendant={
            open && safeActiveIndex >= 0 ? `${listboxId}-option-${safeActiveIndex}` : undefined
          }
          aria-describedby={ariaDescribedBy}
          aria-invalid={invalid || undefined}
          aria-required={required || undefined}
          aria-busy={loading || undefined}
          autoComplete="off"
          spellCheck="false"
          disabled={inputDisabled}
          placeholder={loading ? 'Loading options…' : open ? placeholder : emptyLabel}
          value={open ? query : (selectedOption?.label ?? '')}
          onFocus={openPicker}
          onClick={openPicker}
          onChange={(event) => {
            if (!open) setOpen(true);
            setQuery(event.target.value);
            setActiveIndex(0);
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
        <div className={styles.popup}>
          <div id={listboxId} className={styles.options} role="listbox">
            {filteredOptions.map(({ option }, index) => {
              const selected = option.value === value;
              return (
                <button
                  id={`${listboxId}-option-${index}`}
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  aria-disabled={option.disabled || undefined}
                  tabIndex={-1}
                  className={styles.option}
                  data-active={index === safeActiveIndex || undefined}
                  data-disabled={option.disabled || undefined}
                  onPointerDown={keepInputFocused}
                  onPointerMove={() => {
                    if (!option.disabled) setActiveIndex(index);
                  }}
                  onClick={() => chooseOption(option)}
                >
                  <span className={styles.check} aria-hidden="true">
                    {selected && <Check size={15} />}
                  </span>
                  <span className={styles.optionCopy}>
                    <span className={styles.optionName}>{option.label}</span>
                    {option.description && (
                      <span className={styles.optionDescription}>{option.description}</span>
                    )}
                  </span>
                </button>
              );
            })}
            {!filteredOptions.length && <p className={styles.noResults}>{noResultsLabel}</p>}
          </div>
        </div>
      )}

      <span className={styles.liveRegion} aria-live="polite" aria-atomic="true">
        {resultAnnouncement}
      </span>
    </div>
  );
}

export default SearchableSelect;
