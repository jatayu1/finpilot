import { ValidationError } from '../common/AppError';

/**
 * money.ts — decimal-safe money arithmetic (rule #5).
 *
 * WHY THIS EXISTS (the viva trap): JavaScript numbers are IEEE-754 floats, so
 *     0.1 + 0.2 === 0.30000000000000004   // NOT 0.3
 * Doing money math with raw `+` / `-` therefore drifts by tiny fractions and, across many
 * transactions, produces WRONG balances. So no business logic touches money as a float.
 *
 * HOW: money is passed around as a fixed 2-decimal STRING (e.g. "123.45" — which is also how
 * Postgres numeric(14,2) is returned). Internally we convert to an exact integer number of
 * PAISE using BigInt (integer math only — zero floats), compute, then format back to a string.
 */

const SCALE = 2; // numeric(_, 2) → 2 decimal places (paise)
// numeric(14,2) has at most 12 whole-number digits plus two fractional digits.
// Enforcing that boundary here turns oversized input into a normal validation error instead
// of allowing PostgreSQL to raise a numeric overflow that would surface as a 500.
const MAX_PAISE = 99_999_999_999_999n;

function assertFitsNumeric14_2(paise: bigint): void {
  if (paise > MAX_PAISE || paise < -MAX_PAISE) {
    throw new ValidationError('Money amount is outside the supported numeric(14,2) range.');
  }
}

// Parse a money string/number into exact integer paise (BigInt). Validates numeric syntax and
// scale, but deliberately does not impose a storage-column precision limit. PostgreSQL SUM can
// legitimately exceed numeric(14,2) even though every contributing row fits that column.
function parsePaise(value: string | number): bigint {
  const str = typeof value === 'number' ? value.toString() : value.trim();
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(str); // sign, whole, optional .decimals(1-2)
  if (!match) {
    throw new ValidationError(
      `Invalid money amount: "${value}" — must be a number with at most 2 decimal places.`,
    );
  }
  const [, sign, whole, frac = ''] = match;
  const paise = BigInt(whole) * 100n + BigInt(frac.padEnd(SCALE, '0'));
  return sign === '-' ? -paise : paise;
}

// Storage-bounded parser used by every pre-existing helper.
function toPaise(value: string | number): bigint {
  const signed = parsePaise(value);
  assertFitsNumeric14_2(signed);
  return signed;
}

// Format any exact integer paise value as a fixed 2-decimal string.
function formatPaise(paise: bigint): string {
  const negative = paise < 0n;
  const abs = negative ? -paise : paise;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(SCALE, '0');
  return `${negative ? '-' : ''}${whole}.${frac}`;
}

// Storage-bounded formatter used by every pre-existing helper.
function fromPaise(paise: bigint): string {
  assertFitsNumeric14_2(paise);
  return formatPaise(paise);
}

// ---- public helpers (all take/return decimal strings) ----

// Validate + normalize a client amount to a numeric(14,2) string, e.g. 5 → "5.00", "5.5" → "5.50".
export function toStored(input: string | number): string {
  return fromPaise(toPaise(input));
}

export function add(a: string, b: string): string {
  return fromPaise(toPaise(a) + toPaise(b));
}

export function subtract(a: string, b: string): string {
  return fromPaise(toPaise(a) - toPaise(b));
}

/** Multiply a stored money value by a whole-number count without passing through a JS float. */
export function multiplyByInteger(a: string, count: number): string {
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new ValidationError('Money multiplier must be a non-negative safe integer.');
  }
  return fromPaise(toPaise(a) * BigInt(count));
}

// Derived/response-only totals are not written back to numeric(14,2). They may legitimately be
// wider than one stored row, so these helpers preserve exact integer-paise arithmetic without the
// per-column magnitude cap. Do not use them for values that will be persisted in numeric(14,2).
export function toAggregate(input: string): string {
  return formatPaise(parsePaise(input));
}

export function addAggregate(a: string, b: string): string {
  return formatPaise(parsePaise(a) + parsePaise(b));
}

export function subtractAggregate(a: string, b: string): string {
  return formatPaise(parsePaise(a) - parsePaise(b));
}

/** Multiply a derived money total without applying one numeric(14,2) column's size limit. */
export function multiplyAggregateByInteger(a: string, count: number): string {
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new ValidationError('Money multiplier must be a non-negative safe integer.');
  }
  return formatPaise(parsePaise(a) * BigInt(count));
}

export function negate(a: string): string {
  return fromPaise(-toPaise(a));
}

export function isPositive(a: string): boolean {
  return toPaise(a) > 0n;
}

export function equals(a: string, b: string): boolean {
  return toPaise(a) === toPaise(b);
}

// Validate that an amount is numeric with at most 2 decimal places. Throws ValidationError
// (→ 400) if not. Exposed for DTO validation (a custom class-validator rule wraps this).
// Delegates to the same parse used everywhere, so the rule can never drift out of sync.
export function assertMax2Decimals(amount: string | number): void {
  toPaise(amount);
}
