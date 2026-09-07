import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { transformWithOxc } from 'vite';

// Load the real TypeScript utility through Vite's installed transformer instead of relying on
// Node's newer native TypeScript stripping. This keeps the check usable on the Node 20 baseline
// documented by the project as well as on newer Node releases.
const formatterUrl = new URL('../src/utils/formatMoney.ts', import.meta.url);
const source = await readFile(formatterUrl, 'utf8');
const transformed = await transformWithOxc(source, fileURLToPath(formatterUrl));
const formatterModuleUrl = `data:text/javascript;base64,${Buffer.from(transformed.code).toString('base64')}`;
const { formatMoneyAmount } = await import(formatterModuleUrl);

const liabilityUtilityUrl = new URL('../src/utils/liabilityPayment.ts', import.meta.url);
const liabilitySource = await readFile(liabilityUtilityUrl, 'utf8');
const liabilityTransformed = await transformWithOxc(
  liabilitySource,
  fileURLToPath(liabilityUtilityUrl),
);
const liabilityModuleUrl = `data:text/javascript;base64,${Buffer.from(liabilityTransformed.code).toString('base64')}`;
const { estimateLiabilityPayoff } = await import(liabilityModuleUrl);

assert.equal(
  formatMoneyAmount('90999999999999.09', 'INR', 'en-IN'),
  '₹9,09,99,99,99,99,999.09',
  'large portfolio aggregates must retain their exact cents',
);
assert.equal(
  formatMoneyAmount('123456789012345678901234567890.05', 'USD', 'en-US'),
  '$123,456,789,012,345,678,901,234,567,890.05',
  'formatting must remain exact beyond Number-safe precision',
);
assert.equal(
  formatMoneyAmount('-0.09', 'USD', 'en-US'),
  '-$0.09',
  'negative sub-unit values must retain their sign',
);
assert.equal(formatMoneyAmount('12.5', 'USD', 'en-US'), '$12.50');
assert.equal(formatMoneyAmount('not-money', 'USD', 'en-US'), null);

const liability = (
  balance,
  monthlyPayment,
  paidThisMonthAmount = '0.00',
  paidThisMonth = false,
) => ({
  balance,
  monthlyPayment,
  paidThisMonthAmount,
  paidThisMonth,
});

assert.deepEqual(
  estimateLiabilityPayoff(liability('20000.00', '2500.00'), '2026-09-07'),
  { installmentsLeft: 8n, completionMonth: '04/27' },
  'an unpaid current EMI must count the current month and finish on the correct MM/YY',
);
assert.deepEqual(
  estimateLiabilityPayoff(liability('55.00', '20.00', '5.25'), '2026-09-07'),
  { installmentsLeft: 4n, completionMonth: '12/26' },
  'a partial current-month payment must leave one partial plus later installments',
);
assert.deepEqual(
  estimateLiabilityPayoff(liability('40.25', '20.00', '20.00', true), '2026-09-07'),
  { installmentsLeft: 3n, completionMonth: '12/26' },
  'a satisfied current month must start the remaining schedule next month',
);
assert.deepEqual(
  estimateLiabilityPayoff(liability('5.00', '20.00'), '2026-09-07'),
  { installmentsLeft: 1n, completionMonth: '09/26' },
  'a final balance below the EMI must be one current-month installment',
);
assert.deepEqual(
  estimateLiabilityPayoff(liability('0.00', '20.00', '0.00', true), '2026-09-07'),
  { installmentsLeft: 0n, completionMonth: null },
  'a cleared liability must not invent another installment',
);
assert.equal(
  estimateLiabilityPayoff(liability('20.00', null), '2026-09-07'),
  null,
  'a liability without a monthly target cannot have a payoff estimate',
);
assert.deepEqual(
  estimateLiabilityPayoff(liability('999999999999.99', '0.01'), '2026-09-07'),
  { installmentsLeft: 99_999_999_999_999n, completionMonth: null },
  'very large exact counts must not overflow or produce an invalid calendar date',
);

console.log('Exact money-format and liability-payoff verification passed.');
