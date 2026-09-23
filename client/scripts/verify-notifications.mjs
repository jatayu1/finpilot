import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import process from 'node:process';
import { chromium } from 'playwright-core';

// Local integration check: API/UI must be running against server/.env's development database.
// Only disposable accounts created by this run are changed or deleted; demo users are untouched.
const requireServer = createRequire(new URL('../../server/package.json', import.meta.url));
requireServer('dotenv').config({
  path: new URL('../../server/.env', import.meta.url),
  quiet: true,
});
const { Client } = requireServer('pg');
const baseUrl = process.env.E2E_BASE_URL ?? 'http://localhost:5176';
const apiBaseUrl = (process.env.E2E_API_BASE_URL ?? 'http://localhost:4000/api').replace(/\/$/, '');
for (const address of [baseUrl, apiBaseUrl]) {
  assert(
    ['localhost', '127.0.0.1', '[::1]'].includes(new URL(address).hostname),
    'Use local test servers only.',
  );
}
assert.notEqual(process.env.NODE_ENV, 'production', 'Do not run fixture tests against production.');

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
const fixtures = [];
const browserErrors = [];
let browser;

async function api(path, { method = 'GET', token, body } = {}) {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json();
  assert(response.ok, `${method} ${path}: ${payload.error?.message ?? response.status}`);
  return payload;
}

async function createFixture(role) {
  const email = `notification-browser-${randomUUID()}@test.local`;
  const { data } = await api('/auth/register', {
    method: 'POST',
    body: { email, password: 'TestNotifications123', fullName: `Notifications ${role}` },
  });
  const fixture = { id: data.user.id, token: data.token, email };
  fixtures.push(fixture);
  const found = await database.query('SELECT id FROM users WHERE id = $1 AND email = $2', [
    fixture.id,
    email,
  ]);
  assert.equal(
    found.rowCount,
    1,
    'The browser API and test cleanup must use the same local database.',
  );
  // Test-only role grant to this exact disposable user; auth middleware reloads role from the DB.
  await database.query('UPDATE users SET role = $1 WHERE id = $2 AND email = $3', [
    role,
    fixture.id,
    email,
  ]);
  return fixture;
}

async function openSession(fixture, viewport = { width: 1366, height: 900 }) {
  const context = await browser.newContext({ viewport });
  await context.addInitScript(
    (token) => localStorage.setItem('finpilot_token', token),
    fixture.token,
  );
  const page = await context.newPage();
  page.on('pageerror', (error) => browserErrors.push(error.message));
  await page.goto(`${baseUrl}/notifications`);
  await page.getByRole('heading', { name: 'Notifications', exact: true }).waitFor();
  return { page, context };
}

async function expectCount(page, count) {
  await page.getByRole('link', { name: `Notifications (${count} unread)`, exact: true }).waitFor();
}

try {
  await database.connect();
  browser = await chromium.launch({ executablePath, headless: true });
  const member = await createFixture('MEMBER');
  const { page, context } = await openSession(member);
  await page.getByText('No notifications yet', { exact: true }).waitFor();
  await expectCount(page, 0);

  const now = new Date();
  const occurredAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15))
    .toISOString()
    .slice(0, 10);
  const { data: wallet } = await api('/wallets', {
    method: 'POST',
    token: member.token,
    body: { name: 'Notification browser account', type: 'BANK', currency: 'INR' },
  });
  await api('/budgets', {
    method: 'POST',
    token: member.token,
    body: { month: `${occurredAt.slice(0, 7)}-01`, amountLimit: '100' },
  });
  await api('/transactions', {
    method: 'POST',
    token: member.token,
    body: {
      type: 'EXPENSE',
      amount: '101',
      title: 'Browser budget crossing',
      walletId: wallet.id,
      occurredAt,
    },
  });
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await page.getByRole('article', { name: 'Budget limit exceeded' }).waitFor();
  await expectCount(page, 1);
  await page
    .getByRole('button', { name: 'Mark as read: Budget limit exceeded', exact: true })
    .click();
  await expectCount(page, 0);
  await page
    .getByRole('button', { name: 'Mark as unread: Budget limit exceeded', exact: true })
    .click();
  await expectCount(page, 1);

  // Check failed mutation feedback without actually changing server-side read state.
  const notificationPatch = /\/api\/notifications\/[0-9a-f-]+$/;
  await page.route(notificationPatch, (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({
        success: false,
        error: { code: 'INTERNAL', message: 'Temporary notification failure' },
      }),
    }),
  );
  await page
    .getByRole('button', { name: 'Mark as read: Budget limit exceeded', exact: true })
    .click();
  await page.getByRole('alert').filter({ hasText: 'Temporary notification failure' }).waitFor();
  await expectCount(page, 1);
  await page.unroute(notificationPatch);
  await page.getByRole('link', { name: 'Budget limit exceeded', exact: true }).click();
  await page.waitForURL('**/budgets');
  await expectCount(page, 0);
  await page.getByRole('link', { name: 'Notifications (0 unread)', exact: true }).click();
  await page
    .getByRole('button', { name: 'Mark as unread: Budget limit exceeded', exact: true })
    .waitFor();

  // Extra test-only events exercise pagination/escaping; production has no public create API.
  for (let index = 1; index <= 22; index += 1) {
    await database.query(
      'INSERT INTO notifications ("userId", kind, title, body, link) VALUES ($1, $2, $3, $4, $5)',
      [
        member.id,
        'REPORT',
        `Browser update ${index}`,
        '<script>not executable</script> A saved test update.',
        '/notifications',
      ],
    );
  }
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expectCount(page, 22);
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await page.waitForURL('**/notifications?page=2');
  await page.getByRole('article', { name: 'Budget limit exceeded' }).waitFor();
  await page
    .getByRole('group', { name: 'Filter notifications' })
    .getByRole('button', { name: /^Unread/ })
    .click();
  await page.waitForURL('**/notifications?filter=unread');
  await page.getByRole('article', { name: 'Budget limit exceeded' }).waitFor({ state: 'detached' });
  await page.getByRole('article').first().waitFor();
  assert.equal(await page.getByRole('article', { name: 'Budget limit exceeded' }).count(), 0);
  await page.getByRole('button', { name: 'Mark all as read', exact: true }).click();
  await page.getByText('You’re all caught up', { exact: true }).waitFor();
  await expectCount(page, 0);
  await page.reload();
  await page.getByText('You’re all caught up', { exact: true }).waitFor();
  await expectCount(page, 0);
  await page.getByRole('button', { name: 'View all notifications' }).click();
  await page.getByRole('article').first().waitFor();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  const bell = page.getByRole('link', { name: 'Notifications (0 unread)', exact: true });
  await bell.waitFor();
  await bell.focus();
  assert(await bell.evaluate((element) => element === document.activeElement));
  await bell.press('Enter');
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    'Inbox must fit a phone viewport.',
  );
  await page.emulateMedia({ colorScheme: 'light' });
  assert(await page.getByRole('button', { name: 'Refresh', exact: true }).isVisible());
  await context.close();

  for (const role of ['ADVISOR', 'ADMIN']) {
    const user = await createFixture(role);
    const session = await openSession(user);
    await expectCount(session.page, 0);
    await session.page.getByText('No notifications yet', { exact: true }).waitFor();
    assert.equal(
      await session.page.getByRole('article').count(),
      0,
      `${role} must not see member notifications.`,
    );
    await session.context.close();
  }
  assert.deepEqual(browserErrors, []);
  console.log(
    'Notifications browser check passed: real budget event, bell, read/unread, failure/retry, links, pagination, read-all persistence, private role inboxes, keyboard, mobile and both themes.',
  );
} finally {
  await browser?.close();
  try {
    for (const fixture of fixtures) {
      await database.query('DELETE FROM users WHERE id = $1 AND email = $2', [
        fixture.id,
        fixture.email,
      ]);
    }
    if (fixtures.length)
      console.log(
        `Removed ${fixtures.length} disposable notification test accounts and their fixture data; existing users were untouched.`,
      );
  } finally {
    await database.end();
  }
}
