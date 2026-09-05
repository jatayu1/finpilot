import { existsSync } from 'node:fs';
import process from 'node:process';
import { chromium } from 'playwright-core';

const baseUrl = process.env.E2E_BASE_URL ?? 'http://localhost:5176';
const executableCandidates = [
  process.env.PLAYWRIGHT_EXECUTABLE_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
].filter(Boolean);
const executablePath = executableCandidates.find((candidate) => existsSync(candidate));

if (!executablePath) {
  throw new Error(
    'No Chromium browser found. Set PLAYWRIGHT_EXECUTABLE_PATH to a Chrome/Edge executable.',
  );
}

const roles = [
  {
    role: 'MEMBER',
    email: 'member@finpilot.local',
    password: 'Member@12345',
    landingPath: '/member',
    landingHeading: 'Overview',
    pages: [
      ['/accounts', 'Accounts'],
      ['/transactions', 'Transactions'],
      ['/budgets', 'Budgets'],
      ['/goals', 'Savings goals'],
      ['/engagements', 'My engagements'],
      ['/payments', 'Payments'],
    ],
  },
  {
    role: 'ADVISOR',
    email: 'advisor@finpilot.local',
    password: 'Advisor@12345',
    landingPath: '/advisor',
    landingHeading: 'Advisor workspace',
    pages: [
      ['/advisor/profile', 'Public profile'],
      ['/advisor/services', 'Services'],
      ['/advisor/requests', 'Hire requests'],
      ['/advisor/clients', 'Active clients'],
      ['/member', 'Overview'],
    ],
  },
  {
    role: 'ADMIN',
    email: process.env.E2E_ADMIN_EMAIL ?? 'admin@finpilot.local',
    password: process.env.E2E_ADMIN_PASSWORD ?? 'Admin@12345',
    landingPath: '/admin',
    landingHeading: 'Platform operations',
    pages: [
      ['/admin/applications', 'Advisor applications'],
      ['/admin/moderation', 'Moderation queue'],
      ['/admin/users', 'User management'],
      ['/admin/categories', 'System categories'],
      ['/admin/insights', 'Aggregate insights'],
      ['/member', 'Overview'],
    ],
  },
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function expectHeading(page, heading) {
  await page
    .getByRole('heading', { name: heading, exact: true })
    .first()
    .waitFor({ timeout: 15_000 });
}

async function openAndVerify(page, path, heading) {
  const response = await page.goto(`${baseUrl}${path}`, { waitUntil: 'domcontentloaded' });
  assert(response?.ok(), `${path} returned HTTP ${response?.status() ?? 'no response'}.`);
  await expectHeading(page, heading);
}

async function login(page, account) {
  await page.goto(`${baseUrl}/login`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('textbox', { name: 'Email' }).fill(account.email);
  await page.locator('input[autocomplete="current-password"]').fill(account.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL((url) => url.pathname === account.landingPath, { timeout: 15_000 });
  await expectHeading(page, account.landingHeading);
}

async function verifyAllWalletTypes(page) {
  await openAndVerify(page, '/accounts', 'Accounts');
  const suffix = Date.now().toString();
  const createdNames = [];

  for (const type of ['CASH', 'BANK', 'CARD', 'DIGITAL']) {
    const name = `E2E ${type} ${suffix}`;
    createdNames.push(name);
    await page.getByRole('button', { name: 'New account' }).click();
    const dialog = page.getByRole('dialog', { name: 'Create account' });
    await dialog.waitFor();
    await dialog.locator('input').nth(0).fill(name);
    await dialog.locator('select').selectOption(type);
    await dialog.locator('input').nth(1).fill('INR');
    await dialog.getByRole('button', { name: 'Save account' }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page.getByText(name, { exact: true }).waitFor();
  }

  for (const name of createdNames) {
    const accountCard = page.locator('article.card').filter({ hasText: name });
    await accountCard.getByRole('button', { name: 'Delete' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete account?' });
    await dialog.getByRole('button', { name: 'Delete account' }).click();
    await accountCard.waitFor({ state: 'detached' });
  }
}

const browser = await chromium.launch({ executablePath, headless: true });
try {
  for (const account of roles) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await login(page, account);
    if (account.role === 'MEMBER') await verifyAllWalletTypes(page);
    for (const [path, heading] of account.pages) await openAndVerify(page, path, heading);
    console.log(
      `${account.role}: login, redirect, dashboard, and planned route walkthrough passed.`,
    );
    await context.close();
  }
  console.log('Browser walkthrough passed for all three seeded roles and all four wallet types.');
} finally {
  await browser.close();
}
