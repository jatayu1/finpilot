import type { NumberGrouping } from '../types';

export interface ParseEditableMoneyOptions {
  allowNegative?: boolean;
  maxWholeDigits?: number;
}

function stripMoneyPresentation(value: string): string {
  return value.replace(/[\s,]/g, '').replaceAll('\u2212', '-');
}

function displayOffset(value: string, semanticPosition: number): number {
  if (semanticPosition <= 0) return 0;

  let seen = 0;
  for (let index = 0; index < value.length; index += 1) {
    if (!/[\s,]/.test(value[index])) seen += 1;
    if (seen === semanticPosition) return index + 1;
  }
  return value.length;
}

/**
 * Map a selection offset from the raw browser value to its position in the regrouped display.
 * Leading decimal shorthand inserts a canonical zero, so positions after that decimal move once.
 */
export function editableMoneyCaretOffset(
  rawValue: string,
  rawPosition: number,
  canonicalValue: string,
  displayValue: string,
): number {
  const position = Math.max(0, Math.min(rawPosition, rawValue.length));
  const rawCanonical = stripMoneyPresentation(rawValue);
  let canonicalPosition = stripMoneyPresentation(rawValue.slice(0, position)).length;

  if (rawCanonical.startsWith('.') && canonicalValue === `0${rawCanonical}`) {
    if (canonicalPosition > 0) canonicalPosition += 1;
  } else if (rawCanonical.startsWith('-.') && canonicalValue === `-0${rawCanonical.slice(1)}`) {
    if (canonicalPosition > 1) canonicalPosition += 1;
  } else if (canonicalValue !== rawCanonical) {
    // The edit was rejected. Anchor the caret by the unchanged suffix so an invalid character or
    // an over-limit digit does not push it forward in the restored value.
    const semanticSuffixLength = stripMoneyPresentation(rawValue.slice(position)).length;
    canonicalPosition = Math.max(0, canonicalValue.length - semanticSuffixLength);
  }

  return displayOffset(displayValue, canonicalPosition);
}

/**
 * Convert what the person typed into the canonical decimal string used by forms and APIs.
 * Group separators are presentation only, so commas and grouping spaces are accepted but removed.
 */
export function parseEditableMoney(
  rawValue: string,
  { allowNegative = false, maxWholeDigits = 12 }: ParseEditableMoneyOptions = {},
): string | null {
  let canonical = stripMoneyPresentation(rawValue);

  if (canonical.startsWith('.')) canonical = `0${canonical}`;
  if (allowNegative && canonical.startsWith('-.')) canonical = canonical.replace('-.', '-0.');

  const pattern = allowNegative ? /^-?\d*(?:\.\d{0,2})?$/ : /^\d*(?:\.\d{0,2})?$/;
  if (!pattern.test(canonical)) return null;
  if (canonical !== '' && canonical !== '-' && !/\d/.test(canonical)) return null;

  const unsigned = canonical.startsWith('-') ? canonical.slice(1) : canonical;
  const whole = unsigned.split('.')[0] ?? '';
  if (whole.length > maxWholeDigits) return null;

  return canonical;
}

function groupInternational(whole: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function groupIndian(whole: string): string {
  if (whole.length <= 3) return whole;

  const finalThree = whole.slice(-3);
  const leading = whole.slice(0, -3);
  const groupedLeading = leading.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${groupedLeading},${finalThree}`;
}

/** Format a canonical, possibly unfinished decimal for display without converting it to Number. */
export function formatEditableMoney(value: string, grouping: NumberGrouping): string {
  if (value === '' || value === '-') return value;

  const negative = value.startsWith('-');
  const unsigned = negative ? value.slice(1) : value;
  const decimalIndex = unsigned.indexOf('.');
  const whole = decimalIndex === -1 ? unsigned : unsigned.slice(0, decimalIndex);
  const decimal = decimalIndex === -1 ? null : unsigned.slice(decimalIndex + 1);
  const groupedWhole =
    grouping === 'INDIAN' ? groupIndian(whole || '0') : groupInternational(whole || '0');

  return `${negative ? '-' : ''}${groupedWhole}${decimal === null ? '' : `.${decimal}`}`;
}
