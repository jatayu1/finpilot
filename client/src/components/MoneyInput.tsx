import {
  forwardRef,
  useImperativeHandle,
  useRef,
  type FocusEventHandler,
  type InputHTMLAttributes,
} from 'react';
import { usePreferences } from '../context/PreferencesContext';
import {
  editableMoneyCaretOffset,
  formatEditableMoney,
  parseEditableMoney,
} from '../utils/editableMoney';

export interface MoneyInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'defaultValue' | 'inputMode' | 'onBlur' | 'onChange' | 'type' | 'value'
> {
  value?: string;
  onChange: (canonicalValue: string) => void;
  onBlur?: FocusEventHandler<HTMLInputElement>;
  allowNegative?: boolean;
  maxWholeDigits?: number;
}

/**
 * A grouped text input whose external value always remains a comma-free decimal string.
 * This makes the field pleasant to read without changing the exact payload sent to the API.
 */
export const MoneyInput = forwardRef<HTMLInputElement, MoneyInputProps>(function MoneyInput(
  {
    value = '',
    onChange,
    onBlur,
    allowNegative = false,
    maxWholeDigits = 12,
    className = 'input',
    ...inputProps
  },
  forwardedRef,
) {
  const { numberGrouping } = usePreferences();
  const inputRef = useRef<HTMLInputElement>(null);
  const displayValue = formatEditableMoney(value, numberGrouping);

  useImperativeHandle(forwardedRef, () => inputRef.current as HTMLInputElement);

  function restoreSelection(start: number, end: number) {
    window.requestAnimationFrame(() => {
      const input = inputRef.current;
      if (!input || document.activeElement !== input) return;
      input.setSelectionRange(start, end);
    });
  }

  return (
    <input
      {...inputProps}
      ref={inputRef}
      className={className}
      type="text"
      inputMode="decimal"
      value={displayValue}
      onChange={(event) => {
        const rawValue = event.currentTarget.value;
        const rawStart = event.currentTarget.selectionStart ?? rawValue.length;
        const rawEnd = event.currentTarget.selectionEnd ?? rawStart;
        const canonical = parseEditableMoney(rawValue, { allowNegative, maxWholeDigits });

        if (canonical === null) {
          event.currentTarget.value = displayValue;
          restoreSelection(
            editableMoneyCaretOffset(rawValue, rawStart, value, displayValue),
            editableMoneyCaretOffset(rawValue, rawEnd, value, displayValue),
          );
          return;
        }

        const nextDisplayValue = formatEditableMoney(canonical, numberGrouping);
        event.currentTarget.value = nextDisplayValue;
        onChange(canonical);
        restoreSelection(
          editableMoneyCaretOffset(rawValue, rawStart, canonical, nextDisplayValue),
          editableMoneyCaretOffset(rawValue, rawEnd, canonical, nextDisplayValue),
        );
      }}
      onBlur={(event) => {
        if (value.endsWith('.')) onChange(value.slice(0, -1));
        onBlur?.(event);
      }}
    />
  );
});

export default MoneyInput;
