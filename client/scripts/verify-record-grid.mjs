import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import process from 'node:process';
import { chromium } from 'playwright-core';

// Browser-only fixtures: every API request is intercepted; no database or account is modified.
const baseUrl = process.env.E2E_BASE_URL ?? 'http://localhost:5176';
const localHosts = ['localhost', '127.0.0.1', '[::1]'];
assert(localHosts.includes(new URL(baseUrl).hostname), 'Use a local Vite server only.');
const executablePath = [
  process.env.PLAYWRIGHT_EXECUTABLE_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
]
  .filter(Boolean)
  .find((path) => existsSync(path));
assert(executablePath, 'Set PLAYWRIGHT_EXECUTABLE_PATH to an installed Chromium browser.');
const month = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
})
  .format(new Date())
  .slice(0, 7);
const common = { createdAt: `${month}-01T00:00:00Z`, updatedAt: `${month}-01T00:00:00Z` };
const amount = '2500.00';
const rows = (count, make) => Array.from({ length: count }, (_, index) => make(index));
let recordCount = 1;

function fixture(path, requestedMonth = month) {
  const wallets = rows(recordCount, (index) => ({
    ...common,
    id: `wallet-${index}`,
    name: `Household account ${index + 1}`,
    type: 'BANK',
    balance: '100000.00',
    currency: 'INR',
  }));
  const liabilities = rows(recordCount + 1, (index) => ({
    ...common,
    id: `loan-${index}`,
    name: index === recordCount ? 'Completed household loan' : `Household loan ${index + 1}`,
    kind: 'LOAN',
    kindOptionId: null,
    kindOption: null,
    creditFacilityId: null,
    balance: index === recordCount ? '0.00' : '25000.00',
    monthlyPayment: amount,
    monthlyPaymentDueDay: 10,
    paidThisMonth: false,
    paidThisMonthAmount: '0.00',
    asOf: `${month}-01`,
    note: null,
  }));
  const makePlan = (index, type, completed = false) => ({
    ...common,
    id: `${type.toLowerCase()}-${completed ? 'completed' : index}`,
    title: completed
      ? 'Completed household loan EMI'
      : `${type === 'INCOME' ? 'Monthly salary' : 'Household loan EMI'} ${index + 1}`,
    type,
    kind: type === 'INCOME' ? 'SALARY' : 'EMI',
    amount,
    dueDay: 10,
    startMonth: month,
    endMonth: null,
    isActive: !completed,
    defaultWalletId: wallets[0].id,
    defaultWallet: wallets[0],
    categoryId: null,
    liabilityId: type === 'INCOME' ? null : liabilities[index].id,
    liability: type === 'INCOME' ? null : liabilities[index],
    note: null,
    monthState: {
      month: requestedMonth,
      dueOn: `${requestedMonth}-10`,
      status: completed ? 'COMPLETED' : 'DUE',
      recordedAmount: '0.00',
      remainingAmount: completed ? '0.00' : amount,
      recordedThisMonth: false,
      isFinalInstallment: false,
    },
  });
  const payloads = {
    '/auth/me': {
      id: 'layout-only',
      email: 'layout@test.local',
      fullName: 'Layout fixture',
      role: 'MEMBER',
      status: 'ACTIVE',
      baseCurrency: 'INR',
      themePreference: 'LIGHT',
      numberGrouping: 'INDIAN',
      avatarUrl: null,
    },
    '/notifications/unread-count': { unreadCount: 0 },
    '/categories': [],
    '/portfolio/kinds': [],
    '/wallets': wallets,
    '/portfolio/liabilities': liabilities,
    '/credit-facilities': {
      summary: {
        currency: 'INR',
        totalLimit: '100000.00',
        totalUsed: '0.00',
        totalAvailable: '100000.00',
        totalOverLimit: '0.00',
        facilityCount: recordCount + 1,
        activeCount: recordCount,
      },
      facilities: rows(recordCount + 1, (index) => ({
        ...common,
        id: `credit-${index}`,
        name:
          index === recordCount
            ? 'Closed credit facility'
            : `Household credit facility ${index + 1}`,
        provider: 'Example lender',
        kind: 'CREDIT_CARD',
        creditLimit: '100000.00',
        status: index === recordCount ? 'CLOSED' : 'ACTIVE',
        statementDay: 5,
        paymentDueDay: 25,
        note:
          index === 0
            ? 'This facility has a longer note to check natural card heights. '.repeat(6)
            : null,
        usedCredit: '0.00',
        availableCredit: '100000.00',
        overLimit: '0.00',
        utilizationPercent: '0',
        liabilities: [],
      })),
    },
    '/portfolio': {
      summary: {
        currency: 'INR',
        walletBalance: '100000.00',
        assetValue: '50000.00',
        liabilityBalance: '25000.00',
        netWorth: '125000.00',
        assetCount: recordCount,
        liabilityCount: recordCount + 1,
        excludedWalletCount: 0,
      },
      assets: rows(recordCount, (index) => ({
        ...common,
        id: `asset-${index}`,
        name: `Household investment ${index + 1}`,
        kind: 'INVESTMENT',
        kindOptionId: null,
        kindOption: null,
        value: '50000.00',
        asOf: `${month}-01`,
        note: null,
      })),
      liabilities,
    },
    '/monthly-plans': {
      month: requestedMonth,
      currency: 'INR',
      summary: {
        expectedIncome: '100000.00',
        expectedExpense: '25000.00',
        remainingExpense: '25000.00',
        expectedRemainder: '75000.00',
        activeCount: recordCount * 2,
        dueCount: recordCount * 2,
        recordedCount: 0,
      },
      plans: [
        ...rows(recordCount, (index) => makePlan(index, 'INCOME')),
        ...rows(recordCount, (index) => makePlan(index, 'EXPENSE')),
        makePlan(recordCount, 'EXPENSE', true),
      ],
    },
    '/budgets': rows(recordCount, (index) => ({
      ...common,
      id: `budget-${index}`,
      categoryId: null,
      category: null,
      month: `${month}-01`,
      amountLimit: '10000.00',
      spent: amount,
      remaining: '7500.00',
      status: 'OK',
    })),
    '/goals': ['ACTIVE', 'ACHIEVED', 'ARCHIVED'].flatMap((status) =>
      rows(status === 'ACTIVE' ? recordCount : 1, (index) => ({
        ...common,
        id: `${status}-${index}`,
        name: `${status.toLowerCase()} household goal ${index + 1}`,
        status,
        targetAmount: '10000.00',
        savedAmount: status === 'ACHIEVED' ? '10000.00' : amount,
        targetDate: null,
      })),
    ),
  };
  assert(Object.hasOwn(payloads, path), `Unexpected fixture API path: ${path}`);
  return payloads[path];
}

const browser = await chromium.launch({ executablePath, headless: true });
const errors = [];
const baselineWidths = new Map();
let checkedPages = 0;
try {
  const context = await browser.newContext({ timezoneId: 'Asia/Kolkata', serviceWorkers: 'block' });
  await context.addInitScript(() => localStorage.setItem('finpilot_token', 'layout-fixture-only'));
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    try {
      assert(localHosts.includes(url.hostname), `Unexpected external request: ${url.origin}`);
      assert.equal(
        request.method(),
        'GET',
        `Unexpected mutation: ${request.method()} ${url.pathname}`,
      );
      if (url.pathname.startsWith('/api/')) {
        const data = fixture(url.pathname.slice(4), url.searchParams.get('month') ?? month);
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, data }),
        });
      } else {
        assert.equal(url.origin, new URL(baseUrl).origin, 'Only Vite assets may reach a server.');
        await route.continue();
      }
    } catch (error) {
      errors.push(error.message);
      await route.abort();
    }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', (error) => errors.push(error.message));
  const routes = ['credit', 'portfolio', 'monthly-plan', 'accounts', 'budgets', 'goals'];
  for (const width of [1920, 1440, 1280, 1181, 1180, 900, 641, 640, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    const counts = [1920, 1440, 900, 390].includes(width) ? [1, 3, 4] : [3];
    for (const count of counts) {
      recordCount = count;
      const expected = {
        credit: [count, 1],
        portfolio: [count + 1, count + 1, 1],
        'monthly-plan': [count + 1, count + 1, count, 1],
        accounts: [count + 1],
        budgets: [count + 1],
        goals: [count, 1, 1],
      };
      for (const path of routes) {
        const label = `${path}, ${count} records, ${width}px`;
        await page.goto(`${baseUrl}/${path}`);
        await page.locator('.record-grid > article').first().waitFor();
        if (path === 'credit')
          await page
            .locator('summary')
            .filter({ hasText: 'Show closed credit facilities' })
            .click();
        if (path === 'portfolio')
          await page.getByRole('button', { name: /^Show paid-off liabilities/ }).click();
        if (path === 'monthly-plan') {
          await page.getByRole('button', { name: /^Show completed loan plans/ }).click();
          await page.locator('[data-plan-preview="true"]').first().waitFor();
        }
        await page.evaluate(() => document.fonts.ready);
        const layout = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
          loanHeadings: [...document.querySelectorAll('.liability-card-identity h3')].map(
            (heading) => {
              const context = document.createElement('canvas').getContext('2d');
              const style = getComputedStyle(heading);
              context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
              const text = heading.textContent?.trim() ?? '';
              return {
                text,
                width: heading.getBoundingClientRect().width,
                longestWordWidth: Math.max(
                  ...text.split(/\s+/).map((word) => context.measureText(word).width),
                ),
              };
            },
          ),
          grids: [...document.querySelectorAll('.record-grid')]
            .filter((grid) => grid.getClientRects().length)
            .map((grid) => ({
              width: grid.getBoundingClientRect().width,
              children: [...grid.children].map((card) => {
                const bounds = card.getBoundingClientRect();
                return {
                  width: bounds.width,
                  height: bounds.height,
                  x: bounds.x,
                  y: bounds.y,
                  overflow: card.scrollWidth > card.clientWidth + 1,
                };
              }),
            })),
        }));
        const overflowDetails =
          layout.overflow ||
          layout.grids.some((grid) => grid.children.some((card) => card.overflow))
            ? await page.evaluate(() =>
                [...document.querySelectorAll('main *')]
                  .filter(
                    (element) =>
                      element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 1,
                  )
                  .map((element) => ({
                    tag: element.tagName,
                    className: element.className,
                    text: element.textContent?.trim().slice(0, 90),
                    width: element.clientWidth,
                    scrollWidth: element.scrollWidth,
                  })),
              )
            : [];
        assert.equal(
          layout.overflow,
          false,
          `${label}: page must not overflow horizontally: ${JSON.stringify(overflowDetails)}`,
        );
        assert.deepEqual(
          layout.grids.map((grid) => grid.children.length),
          expected[path],
          `${label}: all intended sections and add cards must render`,
        );
        for (const heading of layout.loanHeadings) {
          assert(
            heading.width + 1 >= heading.longestWordWidth,
            `${label}: loan heading "${heading.text}" has only ${heading.width}px; its longest word needs ${heading.longestWordWidth}px`,
          );
        }
        const containerWidth = layout.grids[0].width;
        for (const [index, grid] of layout.grids.entries()) {
          assert(
            Math.abs(grid.width - containerWidth) < 1,
            `${label}: section ${index} must use the same container width`,
          );
          const columns = width > 1180 ? 3 : width > 640 ? 2 : 1;
          const cardWidth = (grid.width - (columns - 1) * 18) / columns;
          for (const [cardIndex, card] of grid.children.entries()) {
            assert(
              Math.abs(card.width - cardWidth) < 1,
              `${label}: card ${cardIndex} in section ${index} is ${card.width}px, expected ${cardWidth}px`,
            );
            assert.equal(
              card.overflow,
              false,
              `${label}: card ${cardIndex} in section ${index} must contain its content: ${JSON.stringify(overflowDetails)}`,
            );
            const columnIndex = cardIndex % columns;
            assert(
              Math.abs(card.x - grid.children[0].x - columnIndex * (cardWidth + 18)) < 1,
              `${label}: incomplete rows must retain their column positions`,
            );
          }
          const key = `${width}:${Math.round(grid.width)}`;
          if (baselineWidths.has(key))
            assert(
              Math.abs(grid.children[0].width - baselineWidths.get(key)) < 1,
              `${label}: card widths must match other pages and record counts`,
            );
          else baselineWidths.set(key, grid.children[0].width);
        }
        if (path === 'credit' && count > 1)
          assert(
            layout.grids[0].children[0].height > layout.grids[0].children[1].height + 10,
            `${label}: content must determine card height`,
          );
        if (
          process.env.RECORD_GRID_SCREENSHOT &&
          path === 'credit' &&
          width === 1920 &&
          count === 3
        ) {
          await page.screenshot({ path: process.env.RECORD_GRID_SCREENSHOT, fullPage: true });
        }
        assert.deepEqual(errors, [], `${label}: no unexpected requests or browser errors`);
        checkedPages += 1;
      }
    }
    console.log(
      `Record grid: ${width}px passed for all six pages with ${counts.join(', ')} records.`,
    );
  }
  console.log(
    `Record-grid browser check passed (${checkedPages} page layouts): matching widths, incomplete rows, archives, preview, natural heights, and no horizontal overflow. All API responses were mocked; no account or database writes.`,
  );
} finally {
  await browser.close();
}
