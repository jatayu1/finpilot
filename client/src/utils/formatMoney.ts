const DECIMAL_MONEY = /^([+-]?)(\d+)(?:\.(\d{1,2}))?$/;

interface DecimalMoneyParts {
  negative: boolean;
  whole: bigint;
  fraction: string;
}

function parseDecimalMoney(value: string): DecimalMoneyParts | null {
  const match = DECIMAL_MONEY.exec(value.trim());
  if (!match) return null;

  const whole = BigInt(match[2]);
  const fraction = (match[3] ?? '').padEnd(2, '0');
  const negative = match[1] === '-' && (whole !== 0n || fraction !== '00');

  return { negative, whole, fraction };
}

function localizedDigit(digit: string, formatter: Intl.NumberFormat): string {
  return formatter
    .formatToParts(BigInt(digit))
    .filter((part) => part.type === 'integer')
    .map((part) => part.value)
    .join('');
}

/**
 * Formats canonical decimal money strings without passing their magnitude through a JavaScript
 * Number. Intl accepts BigInt for the whole-number portion, so grouping and currency placement
 * remain locale-aware even when a derived total is wider than Number's safe integer range.
 */
export function formatMoneyAmount(
  amount: string | number,
  currency: string,
  locale: string,
): string | null {
  let formatter: Intl.NumberFormat;
  try {
    formatter = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  } catch {
    return null;
  }

  // Number remains supported for callers that already hold one. API money uses the exact string
  // path below; importantly, decimal strings are never converted to Number.
  if (typeof amount === 'number') {
    return Number.isFinite(amount) ? formatter.format(amount) : null;
  }

  const parsed = parseDecimalMoney(amount);
  if (!parsed) return null;

  let parts = formatter.formatToParts(parsed.negative ? -parsed.whole : parsed.whole);

  // BigInt has no negative zero. Use -1 only as a locale/sign template for values such as -0.09,
  // then replace its integer digit with the locale's representation of zero.
  if (parsed.negative && parsed.whole === 0n) {
    const zero = localizedDigit('0', formatter);
    parts = formatter
      .formatToParts(-1n)
      .map((part) => (part.type === 'integer' ? { ...part, value: zero } : part));
  }

  const localizedFraction = [...parsed.fraction]
    .map((digit) => localizedDigit(digit, formatter))
    .join('');

  return parts.map((part) => (part.type === 'fraction' ? localizedFraction : part.value)).join('');
}
