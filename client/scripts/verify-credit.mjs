import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import process from 'node:process';
import { chromium } from 'playwright-core';

// Run against local API/Vite and server/.env's matching development database.
// Cleanup is restricted to this run's exact generated account; no demo records are modified.
const requireServer = createRequire(new URL('../../server/package.json', import.meta.url));
requireServer('dotenv').config({
  path: new URL('../../server/.env', import.meta.url),
  quiet: true,
});
const { Client } = requireServer('pg');
const baseUrl = process.env.E2E_BASE_URL ?? 'http://localhost:5176';
const apiBaseUrl = (process.env.E2E_API_BASE_URL ?? 'http://localhost:4000/api').replace(/\/$/, '');
for (const url of [baseUrl, apiBaseUrl]) {
  assert(
    ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname),
    'Use local test servers only.',
  );
}
assert.notEqual(process.env.NODE_ENV, 'production', 'Do not run fixture tests in production.');
const executablePath = [
  process.env.PLAYWRIGHT_EXECUTABLE_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
]
  .filter(Boolean)
  .find((path) => existsSync(path));
assert(executablePath, 'Set PLAYWRIGHT_EXECUTABLE_PATH to an installed Chromium browser.');

const database = new Client({ connectionString: process.env.DATABASE_URL });
let fixture;
let browser;
const pageErrors = [];
async function api(path, { method = 'GET', body } = {}) {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method,
    headers: {
      ...(fixture ? { Authorization: `Bearer ${fixture.token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json();
  assert(response.ok, `${method} ${path}: ${payload.error?.message ?? response.status}`);
  return payload.data;
}
function responseFor(page, suffix, method) {
  return page.waitForResponse(
    (response) =>
      response.url().endsWith(`/api${suffix}`) && response.request().method() === method,
  );
}
async function select(page, id, search, option) {
  await page.locator(`#${id}`).fill(search);
  await page.getByRole('option', { name: option }).click();
}
async function expectAmount(container, amount) {
  await container.locator(`[data-money-value="${amount}"]`).first().waitFor();
}

try {
  await database.connect();
  const email = `credit-browser-${randomUUID()}@test.local`;
  const auth = await api('/auth/register', {
    method: 'POST',
    body: { email, password: 'CreditBrowser123', fullName: 'Credit browser fixture' },
  });
  fixture = { id: auth.user.id, email, token: auth.token };
  const found = await database.query('SELECT id FROM users WHERE id = $1 AND email = $2', [
    fixture.id,
    email,
  ]);
  assert.equal(found.rowCount, 1, 'API and cleanup must use the same local development database.');
  const wallet = await api('/wallets', {
    method: 'POST',
    body: { name: 'Credit test bank', type: 'BANK', currency: 'INR' },
  });
  await api(`/wallets/${wallet.id}/adjust`, { method: 'POST', body: { targetBalance: '60000' } });
  const before = await api('/portfolio/summary');

  browser = await chromium.launch({ executablePath, headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(
    (token) => localStorage.setItem('finpilot_token', token),
    fixture.token,
  );
  const page = await context.newPage();
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(`${baseUrl}/credit`);
  await page.getByRole('heading', { name: 'Credit', exact: true }).waitFor();
  await page
    .locator('.page-header')
    .getByRole('button', { name: 'Add credit facility', exact: true })
    .click();
  let dialog = page.getByRole('dialog');
  await dialog.locator('#credit-name').fill('Browser Pay Later');
  await select(page, 'credit-kind', 'pay', /Pay later/);
  const limit = dialog.locator('#credit-limit');
  await limit.focus();
  await limit.pressSequentially('100000');
  assert.equal(await limit.inputValue(), '1,00,000', 'Credit limit must group while typing.');
  assert(
    await limit.evaluate((element) => element === document.activeElement),
    'Typing must retain input focus.',
  );
  await dialog
    .getByRole('checkbox', { name: 'I already have borrowing on this credit facility' })
    .check();
  await dialog.getByLabel('Opening borrowing name').fill('Browser phone');
  await dialog.locator('#credit-usage-amount').fill('12,000');
  await dialog
    .getByRole('checkbox', { name: 'Create a monthly EMI plan for this borrowing' })
    .check();
  await dialog.locator('#credit-emi-amount').fill('2,000');
  await select(page, 'credit-emi-account', 'Credit test', /^Credit test bank/);
  const creationResponse = responseFor(page, '/credit-facilities', 'POST');
  await dialog.getByRole('button', { name: 'Add credit facility', exact: true }).click();
  const creation = await creationResponse;
  assert.equal(creation.status(), 201, await creation.text());
  const created = (await creation.json()).data;
  const submitted = creation.request().postDataJSON();
  assert.equal(submitted.creditLimit, '100000');
  assert.equal(submitted.openingUsage.amount, '12000');
  assert.equal(submitted.openingUsage.monthlyPayment, '2000');
  assert.equal(created.liabilities.length, 1);
  const liabilityId = created.liabilities[0].id;
  await dialog.waitFor({ state: 'detached' });
  const card = page.getByRole('article', { name: 'Browser Pay Later', exact: true });
  await expectAmount(card, '12000.00');
  await expectAmount(card, '88000.00');
  assert.equal((await api('/portfolio/summary')).walletBalance, before.walletBalance);
  assert.equal((await api('/portfolio/summary')).netWorth, '48000.00');

  // Existing shared EMI shows up on Monthly Plan and generic Portfolio cannot overwrite its debt.
  await page.goto(`${baseUrl}/monthly-plan?liability=${liabilityId}`);
  await page.getByRole('heading', { name: 'Monthly income & expenses', exact: true }).waitFor();
  await page.getByText('Browser phone EMI', { exact: true }).first().waitFor();
  await page.goto(`${baseUrl}/portfolio?liability=${liabilityId}`);
  const debt = page.locator(`#portfolio-liability-${liabilityId}`);
  await debt.getByRole('button', { name: 'Edit Browser phone', exact: true }).click();
  dialog = page.getByRole('dialog');
  assert(await dialog.locator('#liability-balance').evaluate((element) => element.readOnly));
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await debt.getByRole('link', { name: 'View linked credit limit and usage' }).click();
  await page.waitForURL(`**/credit?facility=${created.id}`);

  // Pay through the Credit page's shared payment modal, then reverse through the existing API.
  await card.getByRole('button', { name: 'Record payment', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.locator('#liability-payment-amount').fill('2,000');
  const paymentResponse = responseFor(
    page,
    `/portfolio/liabilities/${liabilityId}/payments`,
    'POST',
  );
  await dialog.getByRole('button', { name: 'Record payment', exact: true }).click();
  const paymentHttp = await paymentResponse;
  assert.equal(paymentHttp.status(), 201, await paymentHttp.text());
  const payment = (await paymentHttp.json()).data;
  await dialog.waitFor({ state: 'detached' });
  await expectAmount(card, '10000.00');
  await expectAmount(card, '90000.00');
  await api(`/portfolio/liabilities/${liabilityId}/payments/${payment.transaction.id}`, {
    method: 'DELETE',
  });
  await page.reload();
  await expectAmount(card, '12000.00');
  await expectAmount(card, '88000.00');

  // Reconcile a lender refund without an account transaction.
  const beforeCorrection = await api('/portfolio/summary');
  await card.getByRole('button', { name: 'Correct outstanding', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.locator('#credit-correction-balance').fill('11,000');
  const correctionResponse = responseFor(
    page,
    `/credit-facilities/${created.id}/liabilities/${liabilityId}`,
    'PATCH',
  );
  await dialog.getByRole('button', { name: 'Save correction', exact: true }).click();
  assert.equal((await correctionResponse).status(), 200);
  await dialog.waitFor({ state: 'detached' });
  await expectAmount(card, '11000.00');
  await expectAmount(card, '89000.00');
  assert.equal((await api('/portfolio/summary')).walletBalance, beforeCorrection.walletBalance);

  // Link existing debt, never copy it; use a real selector and verify the original id survives.
  const standalone = await api('/portfolio/liabilities', {
    method: 'POST',
    body: {
      name: 'Existing browser debt',
      kind: 'OTHER',
      balance: '1000',
      asOf: new Date().toISOString().slice(0, 10),
    },
  });
  const beforeLink = await api('/portfolio/summary');
  await card.getByRole('button', { name: 'Link existing liability', exact: true }).click();
  await select(page, 'credit-link-liability', 'Existing browser', /^Existing browser debt/);
  const linkResponse = responseFor(page, `/credit-facilities/${created.id}/liabilities`, 'POST');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Link liability', exact: true })
    .click();
  assert.equal((await linkResponse).status(), 200);
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  assert.equal((await api('/portfolio/summary')).netWorth, beforeLink.netWorth);
  assert.equal((await api(`/portfolio/liabilities/${standalone.id}`)).creditFacilityId, created.id);
  await expectAmount(card, '12000.00');

  // A backdated payoff without an EMI must still be reachable for undo from its archive.
  const indiaToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const [year, month] = indiaToday.split('-').map(Number);
  const previousMonth = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
  const olderPayment = await api(`/portfolio/liabilities/${standalone.id}/payments`, {
    method: 'POST',
    body: { mode: 'FULL', walletId: wallet.id, occurredAt: `${previousMonth}-15` },
  });
  assert.equal((await api(`/credit-facilities/${created.id}`)).usedCredit, '11000.00');
  await page.goto(`${baseUrl}/portfolio?liability=${standalone.id}`);
  await page
    .locator(`#portfolio-liability-${standalone.id}`)
    .getByRole('button', {
      name: 'Review or reverse recorded payments for Existing browser debt',
      exact: true,
    })
    .click();
  dialog = page.getByRole('dialog');
  await dialog.getByText('No recorded entries', { exact: true }).waitFor();
  await dialog.getByLabel('Payment month', { exact: true }).fill(previousMonth);
  await dialog.locator(`button[data-transaction-id="${olderPayment.transaction.id}"]`).click();
  const reversalResponse = responseFor(
    page,
    `/portfolio/liabilities/${standalone.id}/payments/${olderPayment.transaction.id}`,
    'DELETE',
  );
  await page.getByRole('button', { name: 'Reverse payment', exact: true }).click();
  assert.equal((await reversalResponse).status(), 200);
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  assert.equal((await api('/portfolio/summary')).walletBalance, beforeCorrection.walletBalance);
  assert.equal((await api(`/credit-facilities/${created.id}`)).usedCredit, '12000.00');
  await page.goto(`${baseUrl}/credit?facility=${created.id}`);
  await expectAmount(card, '88000.00');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await card.getByRole('heading', { name: 'Browser Pay Later', exact: true }).waitFor();
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    'Credit page must fit a phone.',
  );
  await page.emulateMedia({ colorScheme: 'light' });
  await page.reload();
  await expectAmount(card, '88000.00');
  assert.deepEqual(pageErrors, []);
  console.log(
    'Credit browser check passed: grouped/stable input, atomic opening debt+EMI, linked Portfolio/Monthly Plan, payment+undo totals, correction without account movement, existing-debt linking without duplication, backdated payoff/archive/month-selectable undo, mobile and both themes.',
  );
} finally {
  await browser?.close();
  try {
    if (fixture) {
      await database.query('DELETE FROM users WHERE id = $1 AND email = $2', [
        fixture.id,
        fixture.email,
      ]);
      console.log(
        'Removed the exact disposable credit test account and its fixture data; existing accounts were untouched.',
      );
    }
  } finally {
    await database.end();
  }
}
