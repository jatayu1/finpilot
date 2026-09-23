import { existsSync } from 'node:fs';
import process from 'node:process';
import { chromium } from 'playwright-core';

const baseUrl = process.env.E2E_BASE_URL ?? 'http://localhost:5176';
const apiBaseUrl = (process.env.E2E_API_BASE_URL ?? 'http://localhost:4000/api').replace(/\/$/, '');
const executableCandidates = [
  process.env.PLAYWRIGHT_EXECUTABLE_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
].filter(Boolean);
const executablePath = executableCandidates.find((candidate) => existsSync(candidate));
const uploadFixture = {
  name: 'finpilot-e2e.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAHklEQVQ4jWMI37HiPyWYYdSA/6NhsGI0DHYMizAAABKfth9xeBRFAAAAAElFTkSuQmCC',
    'base64',
  ),
};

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
      ['/profile', 'Profile'],
      ['/settings', 'Settings'],
      ['/accounts', 'Accounts'],
      ['/portfolio', 'Portfolio'],
      ['/transactions', 'Transactions'],
      ['/monthly-plan', 'Monthly income & expenses'],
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
      ['/profile', 'Profile'],
      ['/settings', 'Settings'],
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
      ['/profile', 'Profile'],
      ['/settings', 'Settings'],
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

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function optionStartingWith(label) {
  return new RegExp(`^${escapeRegExp(label)}(?:\\s|$)`, 'i');
}

async function chooseSearchableOption(container, combobox, query, optionName) {
  await combobox.fill(query);
  const option = container.getByRole('option', { name: optionName }).first();
  await option.waitFor();
  await option.click();
  await option.waitFor({ state: 'detached' });
}

async function waitForInputValue(input, expected, message) {
  const deadline = Date.now() + 10_000;
  await input.waitFor({ state: 'visible' });
  while (Date.now() < deadline) {
    if ((await input.inputValue()) === expected) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(message);
}

async function verifyMonthlyAmountTyping(page) {
  await openAndVerify(page, '/monthly-plan', 'Monthly income & expenses');
  await page.getByRole('button', { name: /Add monthly income/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Add monthly item', exact: true });
  const amountInput = dialog.locator('#monthly-plan-amount');
  await amountInput.click();
  await page.keyboard.type('48000');
  assert(
    (await amountInput.inputValue()) === '48,000',
    'The watched monthly amount field lost focus while typing multiple digits.',
  );
  assert(
    (await page.evaluate(() => document.activeElement?.id)) === 'monthly-plan-amount',
    'The monthly amount field did not retain focus after typing.',
  );
  await dialog.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
}

async function verifyInlineCategoryWorkflow(page) {
  let categoryName = `E2E groceries ${Date.now()}`;
  let categoryId = null;

  try {
    await openAndVerify(page, '/transactions', 'Transactions');
    assert(
      (await page.getByRole('link', { name: 'Categories', exact: true }).count()) === 0,
      'The member sidebar still exposes the removed standalone Categories page.',
    );

    await page.goto(`${baseUrl}/categories`, { waitUntil: 'domcontentloaded' });
    await page.waitForURL((url) => url.pathname === '/transactions', { timeout: 15_000 });
    await expectHeading(page, 'Transactions');

    await page.getByRole('button', { name: 'Add transaction', exact: true }).first().click();
    const transactionDialog = page.getByRole('dialog', { name: 'Add transaction', exact: true });
    const transactionCategory = transactionDialog.getByRole('combobox', {
      name: 'Category',
      exact: true,
    });
    await transactionCategory.fill(categoryName);
    const createCategoryOption = transactionDialog.getByRole('option', {
      name: new RegExp(`Create .*${categoryName}.*expense category`, 'i'),
    });
    await createCategoryOption.click();
    await createCategoryOption.waitFor({ state: 'detached' });
    assert(
      (await transactionCategory.inputValue()) === categoryName,
      'A newly created transaction category was not selected in the form.',
    );

    const categories = await fetchApiData(page, '/categories', 'Category list after inline create');
    const created = categories.find(
      (category) => category.kind === 'EXPENSE' && category.name === categoryName,
    );
    assert(created, 'The inline Create option did not persist the new expense category.');
    categoryId = created.id;

    await transactionDialog.locator('#transaction-type').selectOption('INCOME');
    const incomeCategory = transactionDialog.getByRole('combobox', {
      name: 'Category',
      exact: true,
    });
    assert(
      (await incomeCategory.inputValue()) === '',
      'Changing transaction direction did not clear the incompatible expense category.',
    );
    await transactionDialog.locator('#transaction-type').selectOption('EXPENSE');
    await transactionDialog
      .getByRole('combobox', { name: 'Category', exact: true })
      .fill(categoryName);
    const transactionCategoryOption = transactionDialog.getByRole('option', {
      name: new RegExp(categoryName, 'i'),
    });
    await transactionCategoryOption.click();
    await transactionCategoryOption.waitFor({ state: 'detached' });
    await transactionDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await transactionDialog.waitFor({ state: 'hidden' });

    const filterCategory = page.getByRole('combobox', { name: 'Category', exact: true });
    await filterCategory.fill(categoryName);
    assert(
      (await page.getByRole('option', { name: new RegExp(categoryName, 'i') }).count()) === 1,
      'The transaction filter could not search the newly created category.',
    );
    await filterCategory.fill(`Not a category ${Date.now()}`);
    assert(
      (await page.getByRole('option', { name: /Create .* category/i }).count()) === 0,
      'The read-only transaction filter exposed a category creation action.',
    );
    await page.keyboard.press('Escape');

    await openAndVerify(page, '/monthly-plan', 'Monthly income & expenses');
    await page
      .getByRole('button', { name: /Add monthly expense/ })
      .first()
      .click();
    const planDialog = page.getByRole('dialog', { name: 'Add monthly item', exact: true });
    const planCategory = planDialog.getByRole('combobox', {
      name: 'Monthly item category',
      exact: true,
    });
    await planCategory.fill(categoryName);
    const planCategoryOption = planDialog.getByRole('option', {
      name: new RegExp(categoryName, 'i'),
    });
    await planCategoryOption.click();
    await planCategoryOption.waitFor({ state: 'detached' });
    assert(
      (await planCategory.inputValue()) === categoryName,
      'The Monthly Plan picker could not select the inline-created category.',
    );
    await planDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await planDialog.waitFor({ state: 'hidden' });

    await openAndVerify(page, '/budgets', 'Budgets');
    await page.getByRole('button', { name: 'New budget', exact: true }).click();
    const budgetDialog = page.getByRole('dialog', { name: 'Create monthly budget', exact: true });
    const budgetCategory = budgetDialog.getByRole('combobox', {
      name: 'Budget scope',
      exact: true,
    });
    await budgetCategory.fill(categoryName);
    const budgetCategoryOption = budgetDialog.getByRole('option', {
      name: new RegExp(categoryName, 'i'),
    });
    await budgetCategoryOption.click();
    await budgetCategoryOption.waitFor({ state: 'detached' });
    assert(
      (await budgetCategory.inputValue()) === categoryName,
      'The Budget picker could not select the inline-created category.',
    );

    await budgetCategory.press('z');
    assert(
      (await budgetCategory.inputValue()) === 'z',
      'Typing while the selected picker remained focused did not start a fresh search.',
    );
    await page.keyboard.press('Escape');
    await budgetCategory.press('ArrowDown');
    await budgetDialog.getByRole('option', { name: 'Manage custom categories' }).click();
    const managerSearch = budgetDialog.getByRole('searchbox', {
      name: 'Search custom categories',
      exact: true,
    });
    await managerSearch.press('Enter');
    assert(
      (await budgetDialog.getByText('Limit is required.', { exact: true }).count()) === 0,
      'Pressing Enter in category-manager search submitted the surrounding Budget form.',
    );

    await budgetDialog.getByRole('button', { name: `Rename ${categoryName}`, exact: true }).click();
    const renamedCategoryName = `${categoryName} renamed`;
    await budgetDialog
      .getByRole('textbox', { name: `New name for ${categoryName}`, exact: true })
      .fill(renamedCategoryName);
    await budgetDialog
      .getByRole('group', { name: `Rename ${categoryName}`, exact: true })
      .getByRole('button', { name: 'Save', exact: true })
      .click();

    const deleteCategoryButton = budgetDialog.getByRole('button', {
      name: `Delete ${renamedCategoryName}`,
      exact: true,
    });
    await deleteCategoryButton.waitFor();
    categoryName = renamedCategoryName;
    const categoriesAfterRename = await fetchApiData(
      page,
      '/categories',
      'Category list after inline rename',
    );
    assert(
      categoriesAfterRename.some(
        (category) => category.id === categoryId && category.name === categoryName,
      ),
      'The inline category manager did not persist the renamed category.',
    );

    await deleteCategoryButton.click();
    const deleteConfirmation = budgetDialog.getByRole('group', {
      name: `Delete ${categoryName}?`,
      exact: true,
    });
    await deleteConfirmation.getByRole('button', { name: 'Delete', exact: true }).click();
    await deleteConfirmation.waitFor({ state: 'detached' });
    const categoriesAfterDelete = await fetchApiData(
      page,
      '/categories',
      'Category list after inline delete',
    );
    assert(
      !categoriesAfterDelete.some((category) => category.id === categoryId),
      'The inline category manager did not delete the unused custom category.',
    );
    categoryId = null;
    await budgetDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await budgetDialog.waitFor({ state: 'hidden' });
  } finally {
    if (categoryId) {
      try {
        await mutateApiData(
          page,
          `/categories/${categoryId}`,
          'DELETE',
          undefined,
          'Disposable category cleanup',
        );
      } catch {
        // Preserve the original walkthrough failure if the best-effort cleanup also fails.
      }
    }
  }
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

function moneyToMinorUnits(value) {
  const match = /^([+-]?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(value).trim());
  assert(match, `Expected a scale-2 money string, received "${value}".`);
  const [, sign, whole, fraction = ''] = match;
  const minorUnits = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  return sign === '-' ? -minorUnits : minorUnits;
}

function moneyFromMinorUnits(value) {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  return `${negative ? '-' : ''}${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}`;
}

function addMoney(...values) {
  return moneyFromMinorUnits(values.reduce((total, value) => total + moneyToMinorUnits(value), 0n));
}

function subtractMoney(value, deduction) {
  return moneyFromMinorUnits(moneyToMinorUnits(value) - moneyToMinorUnits(deduction));
}

function isApiResponse(response, method, path) {
  return response.request().method() === method && new URL(response.url()).pathname === path;
}

async function responseData(response, description) {
  assert(response.ok(), `${description} returned HTTP ${response.status()}.`);
  const envelope = await response.json();
  assert(envelope?.success === true, `${description} did not return a success envelope.`);
  return envelope.data;
}

async function fetchApiData(page, path, description) {
  const result = await page.evaluate(
    async ({ apiRoot, requestPath }) => {
      const token = localStorage.getItem('finpilot_token');
      const response = await fetch(`${apiRoot}${requestPath}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      return { ok: response.ok, status: response.status, envelope: await response.json() };
    },
    { apiRoot: apiBaseUrl, requestPath: path },
  );
  assert(result.ok, `${description} returned HTTP ${result.status}.`);
  assert(result.envelope?.success === true, `${description} did not return a success envelope.`);
  return result.envelope.data;
}

async function verifyOverviewSummarySemantics(page) {
  const portfolioSummary = await fetchApiData(
    page,
    '/portfolio/summary',
    'Overview account-balance source',
  );

  await openAndVerify(page, '/member', 'Overview');
  await page.getByText('Income this month', { exact: true }).waitFor();
  await page.getByText('Expenses this month', { exact: true }).waitFor();
  await page.getByText('Net worth', { exact: true }).waitFor();

  const accountBalanceCard = page
    .getByText('Money in accounts', { exact: true })
    .locator('xpath=ancestor::section[1]');
  const displayedAccountBalance = await accountBalanceCard
    .locator('[data-money-value]')
    .getAttribute('data-money-value');
  assert(
    displayedAccountBalance === portfolioSummary.walletBalance,
    'Overview did not render the server-calculated current account total.',
  );
  assert(
    (await page.getByText('Net this month', { exact: true }).count()) === 0,
    'Overview still displayed period net cash flow instead of the account total.',
  );

  await openAndVerify(page, '/transactions', 'Transactions');
  await page.getByText('Net in range', { exact: true }).waitFor();
}

async function mutateApiData(page, path, method, body, description) {
  const result = await page.evaluate(
    async ({ apiRoot, requestPath, requestMethod, requestBody }) => {
      const token = localStorage.getItem('finpilot_token');
      const headers = {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(requestBody === undefined ? {} : { 'Content-Type': 'application/json' }),
      };
      const response = await fetch(`${apiRoot}${requestPath}`, {
        method: requestMethod,
        headers,
        body: requestBody === undefined ? undefined : JSON.stringify(requestBody),
      });
      const envelope = await response.json();
      return { ok: response.ok, status: response.status, envelope };
    },
    {
      apiRoot: apiBaseUrl,
      requestPath: path,
      requestMethod: method,
      requestBody: body,
    },
  );
  assert(result.ok, `${description} returned HTTP ${result.status}.`);
  assert(result.envelope?.success === true, `${description} did not return a success envelope.`);
  return result.envelope.data;
}

async function saveSettings(page, expectedTheme, expectedGrouping) {
  const responsePromise = page.waitForResponse((response) =>
    isApiResponse(response, 'PATCH', '/api/users/me/preferences'),
  );
  await page.getByRole('button', { name: 'Save settings', exact: true }).click();
  const updated = await responseData(await responsePromise, 'Save application settings');
  assert(
    updated.themePreference === expectedTheme && updated.numberGrouping === expectedGrouping,
    'The settings response did not contain the selected preferences.',
  );
  await page.getByText('Settings saved.', { exact: true }).waitFor();
}

async function verifyApplicationSettings(page) {
  const original = await fetchApiData(page, '/auth/me', 'Original application preferences');
  const previewTheme = original.themePreference === 'DARK' ? 'LIGHT' : 'DARK';
  const previewThemeLabel = previewTheme === 'DARK' ? 'Dark' : 'Light';
  let transactionRouteInstalled = false;
  let submittedAmount = null;

  const rejectTestTransaction = async (route) => {
    const request = route.request();
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/transactions') {
      submittedAmount = request.postDataJSON()?.amount ?? null;
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          error: { code: 'E2E_CAPTURE', message: 'E2E request captured without saving.' },
        }),
      });
      return;
    }
    await route.continue();
  };

  try {
    await openAndVerify(page, '/settings', 'Settings');
    await page.getByRole('tab', { name: 'Appearance', exact: true }).waitFor();
    await page.getByRole('tab', { name: 'Numbers', exact: true }).waitFor();
    await page.getByRole('link', { name: 'Profile', exact: true }).waitFor();

    await page.getByRole('radio', { name: new RegExp(`^${previewThemeLabel}`) }).check();
    await page.waitForFunction(
      (theme) => document.documentElement.dataset.theme === theme,
      previewTheme.toLowerCase(),
    );
    await page.getByRole('tab', { name: 'Numbers', exact: true }).click();
    await page.getByRole('radio', { name: /^International/ }).check();
    await page
      .getByText(/12,345,678\.90/)
      .first()
      .waitFor();
    await saveSettings(page, previewTheme, 'INTERNATIONAL');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expectHeading(page, 'Settings');
    await page.getByRole('tab', { name: 'Numbers', exact: true }).click();
    assert(
      await page.getByRole('radio', { name: /^International/ }).isChecked(),
      'International number grouping did not persist after reload.',
    );
    assert(
      (await page.evaluate(() => document.documentElement.dataset.theme)) ===
        previewTheme.toLowerCase(),
      'The saved appearance preference did not persist after reload.',
    );

    const internationalWalletsPromise = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', '/api/wallets'),
    );
    await openAndVerify(page, '/transactions', 'Transactions');
    const internationalWallets = await responseData(
      await internationalWalletsPromise,
      'Accounts for international grouped-input check',
    );
    assert(internationalWallets.length > 0, 'The grouped-input walkthrough needs one account.');
    await page.getByRole('button', { name: 'Add transaction', exact: true }).first().click();
    let dialog = page.getByRole('dialog', { name: 'Add transaction', exact: true });
    let amountInput = dialog.locator('input[name="amount"]');
    await amountInput.click();
    await page.keyboard.type('1234567.89');
    assert(
      (await amountInput.inputValue()) === '1,234,567.89',
      'International grouping was not applied while typing a money amount.',
    );
    assert(
      (await page.evaluate(() => document.activeElement?.getAttribute('name'))) === 'amount',
      'The grouped money input lost focus while separators were inserted.',
    );
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });

    await openAndVerify(page, '/settings', 'Settings');
    await page.getByRole('tab', { name: 'Numbers', exact: true }).click();
    await page.getByRole('radio', { name: /^Indian/ }).check();
    await saveSettings(page, previewTheme, 'INDIAN');

    const indianWalletsPromise = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', '/api/wallets'),
    );
    await openAndVerify(page, '/transactions', 'Transactions');
    const indianWallets = await responseData(
      await indianWalletsPromise,
      'Accounts for Indian grouped-input check',
    );
    assert(indianWallets.length > 0, 'The grouped-input walkthrough needs one account.');
    await page.route('**/api/transactions', rejectTestTransaction);
    transactionRouteInstalled = true;
    await page.getByRole('button', { name: 'Add transaction', exact: true }).first().click();
    dialog = page.getByRole('dialog', { name: 'Add transaction', exact: true });
    amountInput = dialog.locator('input[name="amount"]');
    await amountInput.fill('1,234,567.89');
    assert(
      (await amountInput.inputValue()) === '12,34,567.89',
      'Indian grouping did not accept and reformat a manually grouped amount.',
    );
    await dialog.locator('input[name="title"]').fill('E2E canonical amount capture');
    await dialog.getByRole('button', { name: 'Add transaction', exact: true }).click();
    await dialog.getByText('E2E request captured without saving.', { exact: true }).waitFor();
    assert(
      submittedAmount === '1234567.89',
      `The transaction API received a grouped amount instead of the canonical decimal: ${submittedAmount}`,
    );
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
  } finally {
    if (transactionRouteInstalled) {
      await page.unroute('**/api/transactions', rejectTestTransaction);
    }
    await mutateApiData(
      page,
      '/users/me/preferences',
      'PATCH',
      {
        themePreference: original.themePreference,
        numberGrouping: original.numberGrouping,
      },
      'Restore original application preferences',
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
  }
}

function comparablePortfolioSnapshot(snapshot) {
  return {
    summary: snapshot.summary,
    assets: [...snapshot.assets].sort((left, right) => left.id.localeCompare(right.id)),
    liabilities: [...snapshot.liabilities].sort((left, right) => left.id.localeCompare(right.id)),
  };
}

function comparableWallets(wallets) {
  return wallets
    .map(({ id, name, type, balance, currency }) => ({ id, name, type, balance, currency }))
    .sort((left, right) => left.id.localeCompare(right.id));
}

function comparableMonthlyPlanSnapshot(snapshot) {
  return {
    month: snapshot.month,
    currency: snapshot.currency,
    summary: snapshot.summary,
    plans: [...snapshot.plans].sort((left, right) => left.id.localeCompare(right.id)),
  };
}

function adjacentMonth(month, offset) {
  const [year, monthNumber] = month.split('-').map(Number);
  const absoluteMonth = year * 12 + monthNumber - 1 + offset;
  const nextYear = Math.floor(absoluteMonth / 12);
  const nextMonth = (absoluteMonth % 12) + 1;
  return `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}`;
}

function monthlyPlanMonthLabel(month) {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(
    new Date(year, monthNumber - 1, 1),
  );
}

function compareMonthlyPlansByDueDate(left, right) {
  return (
    left.monthState.dueOn.localeCompare(right.monthState.dueOn) ||
    left.createdAt.localeCompare(right.createdAt) ||
    left.id.localeCompare(right.id)
  );
}

function isArchivedLoanPlan(plan) {
  if (plan.kind !== 'EMI' || !plan.liability) return false;
  return moneyToMinorUnits(plan.liability.balance) === 0n;
}

function monthlyPlanCoversMonth(plan, month) {
  return month >= plan.startMonth && (!plan.endMonth || month <= plan.endMonth);
}

function primaryExpensePlans(snapshot, month) {
  return snapshot.plans
    .filter(
      (plan) =>
        plan.type === 'EXPENSE' &&
        !isArchivedLoanPlan(plan) &&
        plan.monthState.status !== 'COMPLETED' &&
        monthlyPlanCoversMonth(plan, month),
    )
    .sort(compareMonthlyPlansByDueDate);
}

function previewExpensePlans(snapshot, month) {
  return snapshot.plans
    .filter(
      (plan) =>
        plan.type === 'EXPENSE' &&
        !isArchivedLoanPlan(plan) &&
        plan.isActive &&
        monthlyPlanCoversMonth(plan, month) &&
        !['PAUSED', 'ENDED', 'COMPLETED'].includes(plan.monthState.status),
    )
    .sort(compareMonthlyPlansByDueDate);
}

function todayInIndia() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(new Date())
      .filter(({ type }) => type !== 'literal')
      .map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

async function cleanupMonthlyPlans(page, planIds, planNames, month) {
  const outcomes = await page.evaluate(
    async ({ apiRoot, knownPlanIds, names, scheduleMonth }) => {
      const token = localStorage.getItem('finpilot_token');
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const ids = new Set(knownPlanIds.filter(Boolean));
      const listResponse = await fetch(
        `${apiRoot}/monthly-plans?${new URLSearchParams({ month: scheduleMonth })}`,
        { headers },
      );
      if (!listResponse.ok) return [{ operation: 'list', ok: false, status: listResponse.status }];
      const listEnvelope = await listResponse.json();
      for (const plan of listEnvelope?.data?.plans ?? []) {
        if (names.includes(plan.title)) ids.add(plan.id);
      }

      const results = [];
      for (const planId of ids) {
        const recordResponse = await fetch(
          `${apiRoot}/monthly-plans/${planId}/records?${new URLSearchParams({ month: scheduleMonth })}`,
          { headers },
        );
        let recordsReversed = recordResponse.status === 404;
        if (recordResponse.ok) {
          const recordEnvelope = await recordResponse.json();
          recordsReversed = true;
          for (const record of recordEnvelope?.data ?? []) {
            const reverseResponse = await fetch(
              `${apiRoot}/monthly-plans/${planId}/records/${record.id}`,
              { method: 'DELETE', headers },
            );
            const ok = reverseResponse.ok || reverseResponse.status === 404;
            results.push({ operation: 'reverse', ok, status: reverseResponse.status });
            recordsReversed &&= ok;
          }
        } else if (recordResponse.status !== 404) {
          results.push({ operation: 'records', ok: false, status: recordResponse.status });
        }

        if (recordsReversed) {
          const deleteResponse = await fetch(`${apiRoot}/monthly-plans/${planId}`, {
            method: 'DELETE',
            headers,
          });
          results.push({
            operation: 'delete',
            ok: deleteResponse.ok || deleteResponse.status === 404,
            status: deleteResponse.status,
          });
        }
      }
      return results;
    },
    {
      apiRoot: apiBaseUrl,
      knownPlanIds: planIds,
      names: planNames,
      scheduleMonth: month,
    },
  );
  assert(
    outcomes.every(({ ok }) => ok),
    'Could not reverse and remove every temporary monthly-plan record.',
  );
}

async function verifyMonthlyPlanWorkflow(page) {
  const initialSnapshot = await fetchApiData(
    page,
    '/monthly-plans',
    'Initial monthly-plan snapshot',
  );
  const initialWallets = await fetchApiData(
    page,
    '/wallets',
    'Initial monthly-plan account snapshot',
  );
  const today = todayInIndia();
  const currentMonth = initialSnapshot.month;
  const previousMonth = adjacentMonth(currentMonth, -1);
  const nextMonth = adjacentMonth(currentMonth, 1);
  assert(
    today.slice(0, 7) === currentMonth,
    'The browser test and monthly-plan API disagree about the current Asia/Kolkata month.',
  );

  async function assertPlanView(month, filter) {
    await page.waitForURL((url) => {
      return url.pathname === '/monthly-plan' && url.searchParams.get('month') === month;
    });
    await page.waitForFunction(
      ({ expectedMonth, expectedFilter }) => {
        const monthInput = document.querySelector('#monthly-plan-month');
        const activeFilter = [...document.querySelectorAll('button[aria-pressed="true"]')].find(
          (button) => button.textContent?.trim().toLowerCase().startsWith(expectedFilter),
        );
        return monthInput?.value === expectedMonth && Boolean(activeFilter);
      },
      { expectedMonth: month, expectedFilter: filter },
    );
    const url = new URL(page.url());
    assert(
      url.searchParams.get('filter') === filter,
      `Monthly-plan filter did not remain ${filter}.`,
    );
    assert(
      (await page.locator('#monthly-plan-month').inputValue()) === month,
      `Monthly-plan month input did not show ${month}.`,
    );
    assert(
      (await page
        .getByRole('button', { name: new RegExp(`^${filter}`, 'i') })
        .getAttribute('aria-pressed')) === 'true',
      `Monthly-plan ${filter} filter was not restored from the URL.`,
    );
    await page.locator('section[aria-label="Monthly plan filters and actions"]').waitFor();
  }

  async function assertPlanMembership(visibleTitles, hiddenTitles = [], scope = page) {
    for (const title of visibleTitles) {
      await scope.getByRole('heading', { name: title, exact: true }).first().waitFor();
    }
    for (const title of hiddenTitles) {
      assert(
        (await scope.getByRole('heading', { name: title, exact: true }).count()) === 0,
        `${title} appeared in a Monthly Plan filter where it does not belong.`,
      );
    }
  }

  async function assertMonthlyPlanSummary(visible) {
    const summary = page.locator('section[aria-label="Monthly plan summary"]');
    if (visible) await summary.waitFor();
    assert(
      (await summary.count()) === (visible ? 1 : 0),
      `The Monthly Plan summary was ${visible ? 'missing from' : 'shown outside'} the current month.`,
    );
  }

  async function assertNextMonthPreviewHidden() {
    assert(
      (await page.locator('section[aria-label="Next month expenses"]').count()) === 0 &&
        (await page.locator('article.monthly-plan-card[data-plan-preview="true"]').count()) === 0,
      'The next-month expense preview appeared outside the current-month All view.',
    );
  }

  async function assertExpenseSectionContract({ label, month, expectedPlans, preview }) {
    const section = page.locator(`section[aria-label="${label}"][data-plan-month="${month}"]`);
    await section.waitFor();
    if (expectedPlans.length > 0) {
      await section
        .locator(`article.monthly-plan-card[data-plan-id="${expectedPlans.at(-1).id}"]`)
        .waitFor();
    }

    const cards = await section.locator('article.monthly-plan-card').evaluateAll((elements) =>
      elements.map((element) => ({
        id: element.id,
        planId: element.getAttribute('data-plan-id'),
        month: element.getAttribute('data-plan-month'),
        preview: element.getAttribute('data-plan-preview'),
        buttonCount: element.querySelectorAll('button').length,
      })),
    );
    const expectedIds = expectedPlans.map(({ id }) => id);
    assert(
      JSON.stringify(cards.map(({ planId }) => planId)) === JSON.stringify(expectedIds),
      `${label} was not ordered by API dueOn, createdAt, and id.`,
    );
    for (const card of cards) {
      assert(
        card.month === month,
        `${label} contained a card for ${card.month} instead of ${month}.`,
      );
      assert(
        card.preview === String(preview),
        `${label} did not mark card ${card.planId} as preview=${preview}.`,
      );
      assert(
        card.id === `monthly-plan-${card.planId}${preview ? `-${month}` : ''}`,
        `${label} gave card ${card.planId} a non-contract DOM id.`,
      );
      if (preview) {
        assert(card.buttonCount === 0, `Next-month preview card ${card.planId} exposed actions.`);
      }
    }
    return section;
  }

  async function assertUniqueMonthlyPlanCardIds() {
    const ids = await page
      .locator('article.monthly-plan-card')
      .evaluateAll((elements) => elements.map(({ id }) => id));
    assert(
      new Set(ids).size === ids.length,
      'Current and next-month Monthly Plan cards reused a DOM id.',
    );
  }

  await openAndVerify(
    page,
    `/monthly-plan?month=${currentMonth}&filter=paused`,
    'Monthly income & expenses',
  );
  await assertPlanView(currentMonth, 'paused');
  await assertMonthlyPlanSummary(true);
  await assertNextMonthPreviewHidden();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expectHeading(page, 'Monthly income & expenses');
  await assertPlanView(currentMonth, 'paused');
  await assertMonthlyPlanSummary(true);
  await assertNextMonthPreviewHidden();

  await page.getByRole('button', { name: 'View previous month', exact: true }).click();
  await assertPlanView(previousMonth, 'paused');
  await assertMonthlyPlanSummary(false);
  await assertNextMonthPreviewHidden();
  await page.getByRole('button', { name: 'Current month', exact: true }).click();
  await assertPlanView(currentMonth, 'paused');
  await assertMonthlyPlanSummary(true);
  await assertNextMonthPreviewHidden();
  await page.getByRole('button', { name: 'View next month', exact: true }).click();
  await assertPlanView(nextMonth, 'paused');
  await assertMonthlyPlanSummary(false);
  await assertNextMonthPreviewHidden();
  await page.getByRole('button', { name: 'Current month', exact: true }).click();
  await assertPlanView(currentMonth, 'paused');
  await assertMonthlyPlanSummary(true);
  await assertNextMonthPreviewHidden();

  const incomeAmount = '13.21';
  const expenseAmount = '4.56';
  const revisedExpenseAmount = '5.67';
  const pausedAmount = '2.34';
  const paymentWallet = initialWallets.find(
    (wallet) =>
      wallet.currency === initialSnapshot.currency &&
      moneyToMinorUnits(wallet.balance) >= moneyToMinorUnits(revisedExpenseAmount),
  );
  assert(paymentWallet, 'No funded base-currency account is available for monthly batch E2E.');

  const suffix = Date.now().toString();
  const incomeTitle = `E2E batch income ${suffix}`;
  const expenseTitle = `E2E batch bill ${suffix}`;
  const pausedTitle = `E2E paused bill ${suffix}`;
  const nextLateTitle = `E2E next late bill ${suffix}`;
  const nextEarlyTitle = `E2E next early bill ${suffix}`;
  const recordablePlanNames = [incomeTitle, expenseTitle];
  const nextPlanNames = [nextLateTitle, nextEarlyTitle];
  const planNames = [...recordablePlanNames, pausedTitle, ...nextPlanNames];
  const planIds = [];
  let batchRequestCount = 0;
  let individualRecordRequestCount = 0;
  const countRecordRequests = (request) => {
    if (request.method() !== 'POST') return;
    const path = new URL(request.url()).pathname;
    if (path === '/api/monthly-plans/records/batch') batchRequestCount += 1;
    else if (/^\/api\/monthly-plans\/[^/]+\/records$/.test(path)) {
      individualRecordRequestCount += 1;
    }
  };

  page.on('request', countRecordRequests);
  try {
    const commonPlan = {
      dueDay: Number(today.slice(8, 10)),
      startMonth: previousMonth,
      endMonth: currentMonth,
      isActive: true,
      defaultWalletId: paymentWallet.id,
      categoryId: null,
      note: `Temporary reviewed-batch browser record ${suffix}`,
    };
    const incomePlan = await mutateApiData(
      page,
      '/monthly-plans',
      'POST',
      {
        ...commonPlan,
        type: 'INCOME',
        kind: 'SALARY',
        title: incomeTitle,
        amount: incomeAmount,
      },
      'Disposable due income plan create',
    );
    planIds.push(incomePlan.id);
    const expensePlan = await mutateApiData(
      page,
      '/monthly-plans',
      'POST',
      {
        ...commonPlan,
        type: 'EXPENSE',
        kind: 'BILL',
        title: expenseTitle,
        amount: expenseAmount,
      },
      'Disposable due expense plan create',
    );
    planIds.push(expensePlan.id);
    const pausedPlan = await mutateApiData(
      page,
      '/monthly-plans',
      'POST',
      {
        ...commonPlan,
        type: 'EXPENSE',
        kind: 'BILL',
        title: pausedTitle,
        amount: pausedAmount,
        isActive: false,
      },
      'Disposable paused expense plan create',
    );
    planIds.push(pausedPlan.id);
    const nextLatePlan = await mutateApiData(
      page,
      '/monthly-plans',
      'POST',
      {
        ...commonPlan,
        type: 'EXPENSE',
        kind: 'BILL',
        title: nextLateTitle,
        amount: '1.23',
        dueDay: 21,
        startMonth: nextMonth,
        endMonth: nextMonth,
      },
      'Disposable late next-month expense plan create',
    );
    planIds.push(nextLatePlan.id);
    const nextEarlyPlan = await mutateApiData(
      page,
      '/monthly-plans',
      'POST',
      {
        ...commonPlan,
        type: 'EXPENSE',
        kind: 'BILL',
        title: nextEarlyTitle,
        amount: '1.12',
        dueDay: 3,
        startMonth: nextMonth,
        endMonth: nextMonth,
      },
      'Disposable early next-month expense plan create',
    );
    planIds.push(nextEarlyPlan.id);
    assert(
      incomePlan.monthState.status === 'DUE' &&
        expensePlan.monthState.status === 'DUE' &&
        pausedPlan.monthState.status === 'PAUSED',
      'Disposable monthly plans did not receive their expected current-month states.',
    );
    const currentDisplaySnapshot = await fetchApiData(
      page,
      `/monthly-plans?${new URLSearchParams({ month: currentMonth })}`,
      'Current-month plan display snapshot',
    );
    const nextDisplaySnapshot = await fetchApiData(
      page,
      `/monthly-plans?${new URLSearchParams({ month: nextMonth })}`,
      'Next-month plan display snapshot',
    );

    await openAndVerify(
      page,
      `/monthly-plan?month=${currentMonth}&filter=all`,
      'Monthly income & expenses',
    );
    await assertPlanView(currentMonth, 'all');
    await assertMonthlyPlanSummary(true);
    const currentExpensesSection = await assertExpenseSectionContract({
      label: 'Current month expenses',
      month: currentMonth,
      expectedPlans: primaryExpensePlans(currentDisplaySnapshot, currentMonth),
      preview: false,
    });
    const nextExpensesSection = await assertExpenseSectionContract({
      label: 'Next month expenses',
      month: nextMonth,
      expectedPlans: previewExpensePlans(nextDisplaySnapshot, nextMonth),
      preview: true,
    });
    await assertPlanMembership([expenseTitle, pausedTitle], nextPlanNames, currentExpensesSection);
    await assertPlanMembership(nextPlanNames, [expenseTitle, pausedTitle], nextExpensesSection);
    await assertPlanMembership([incomeTitle]);
    await assertUniqueMonthlyPlanCardIds();
    const manageNextMonth = nextExpensesSection.getByRole('button', {
      name: `View and manage ${monthlyPlanMonthLabel(nextMonth)}`,
      exact: true,
    });
    await manageNextMonth.waitFor();
    await manageNextMonth.click();
    await assertPlanView(nextMonth, 'all');
    await assertMonthlyPlanSummary(false);
    await assertNextMonthPreviewHidden();
    const selectedNextExpensesSection = await assertExpenseSectionContract({
      label: 'Selected month expenses',
      month: nextMonth,
      expectedPlans: primaryExpensePlans(nextDisplaySnapshot, nextMonth),
      preview: false,
    });
    await assertPlanMembership(nextPlanNames, [], selectedNextExpensesSection);

    await page.getByRole('button', { name: 'Current month', exact: true }).click();
    await assertPlanView(currentMonth, 'all');
    await assertMonthlyPlanSummary(true);

    await page.getByRole('button', { name: /^Due/i }).click();
    await assertPlanView(currentMonth, 'due');
    await assertMonthlyPlanSummary(true);
    await assertNextMonthPreviewHidden();
    await assertPlanMembership(recordablePlanNames, [pausedTitle, ...nextPlanNames]);

    await page.getByRole('button', { name: /^Unrecorded/i }).click();
    await assertPlanView(currentMonth, 'unrecorded');
    await assertMonthlyPlanSummary(true);
    await assertNextMonthPreviewHidden();
    await assertPlanMembership(recordablePlanNames, [pausedTitle, ...nextPlanNames]);

    await page.getByRole('button', { name: /^Paused/i }).click();
    await assertPlanView(currentMonth, 'paused');
    await assertMonthlyPlanSummary(true);
    await assertNextMonthPreviewHidden();
    await assertPlanMembership([pausedTitle], [...recordablePlanNames, ...nextPlanNames]);

    await openAndVerify(
      page,
      `/monthly-plan?month=${previousMonth}&filter=overdue`,
      'Monthly income & expenses',
    );
    await assertPlanView(previousMonth, 'overdue');
    await assertMonthlyPlanSummary(false);
    await assertNextMonthPreviewHidden();
    await assertPlanMembership(recordablePlanNames, [pausedTitle, ...nextPlanNames]);

    await openAndVerify(page, '/member', 'Overview');
    const attentionHeading = page.getByRole('heading', {
      name: 'Monthly items needing attention',
      exact: true,
    });
    await attentionHeading.waitFor();
    const attentionPanel = attentionHeading.locator('xpath=ancestor::section[1]');
    const attentionLink = attentionPanel.getByRole('link', {
      name: 'View due items',
      exact: true,
    });
    await attentionLink.waitFor();
    const attentionUrl = new URL(await attentionLink.getAttribute('href'), baseUrl);
    assert(
      attentionUrl.pathname === '/monthly-plan' &&
        attentionUrl.searchParams.get('month') === currentMonth &&
        attentionUrl.searchParams.get('filter') === 'due',
      'Overview monthly-attention link did not preserve the current month and due filter.',
    );

    await openAndVerify(
      page,
      `/monthly-plan?month=${currentMonth}&filter=due`,
      'Monthly income & expenses',
    );
    await assertPlanView(currentMonth, 'due');
    await page.getByText(incomeTitle, { exact: true }).first().waitFor();
    await page.getByText(expenseTitle, { exact: true }).first().waitFor();
    await page.getByRole('button', { name: /^Review \d+ due items?$/ }).click();

    const reviewDialog = page.getByRole('dialog', { name: /^Review due items/ });
    await reviewDialog.waitFor();
    await reviewDialog.getByRole('checkbox', { name: 'Select all', exact: true }).uncheck();
    for (const title of recordablePlanNames) {
      const row = reviewDialog.locator('article').filter({ hasText: title });
      await row.getByRole('checkbox', { name: `Record ${title},` }).check();
      await chooseSearchableOption(
        row,
        row.getByRole('combobox', { name: `Account for ${title},` }),
        paymentWallet.name,
        optionStartingWith(paymentWallet.name),
      );
    }

    await mutateApiData(
      page,
      `/monthly-plans/${expensePlan.id}`,
      'PATCH',
      { amount: revisedExpenseAmount },
      'Change a due item after its batch review opens',
    );
    const staleBatchResponsePromise = page.waitForResponse((response) =>
      isApiResponse(response, 'POST', '/api/monthly-plans/records/batch'),
    );
    await reviewDialog
      .getByRole('button', { name: 'Record 2 selected items', exact: true })
      .click();
    const staleBatchResponse = await staleBatchResponsePromise;
    assert(
      staleBatchResponse.status() === 409,
      `A changed reviewed amount returned HTTP ${staleBatchResponse.status()} instead of 409.`,
    );

    const refreshReviewButton = reviewDialog.getByRole('button', {
      name: 'Refresh review',
      exact: true,
    });
    await refreshReviewButton.waitFor();
    await refreshReviewButton.click();
    await refreshReviewButton.waitFor({ state: 'hidden' });
    const refreshedExpenseRow = reviewDialog.locator('article').filter({ hasText: expenseTitle });
    await refreshedExpenseRow.locator(`[data-money-value="${revisedExpenseAmount}"]`).waitFor();

    await reviewDialog.getByRole('checkbox', { name: 'Select all', exact: true }).uncheck();
    for (const title of recordablePlanNames) {
      const row = reviewDialog.locator('article').filter({ hasText: title });
      await row.getByRole('checkbox', { name: `Record ${title},` }).check();
      await chooseSearchableOption(
        row,
        row.getByRole('combobox', { name: `Account for ${title},` }),
        paymentWallet.name,
        optionStartingWith(paymentWallet.name),
      );
    }

    const batchResponsePromise = page.waitForResponse((response) =>
      isApiResponse(response, 'POST', '/api/monthly-plans/records/batch'),
    );
    await reviewDialog
      .getByRole('button', { name: 'Record 2 selected items', exact: true })
      .click();
    const batchResult = await responseData(
      await batchResponsePromise,
      'Reviewed monthly-plan batch record',
    );
    await reviewDialog.waitFor({ state: 'hidden' });
    assert(
      batchRequestCount === 2 && individualRecordRequestCount === 0,
      `Reviewed batch used ${batchRequestCount} batch requests and ${individualRecordRequestCount} individual record requests.`,
    );
    assert(
      batchResult.scheduleMonth === currentMonth && batchResult.transactions.length === 2,
      'Reviewed batch did not return both selected transactions for the current month.',
    );

    const expectedTransactions = new Map([
      [incomePlan.id, { amount: incomeAmount, type: 'INCOME' }],
      [expensePlan.id, { amount: revisedExpenseAmount, type: 'EXPENSE' }],
    ]);
    for (const transaction of batchResult.transactions) {
      const expected = expectedTransactions.get(transaction.monthlyPlanId);
      assert(expected, 'Reviewed batch returned a transaction for an unselected plan.');
      assert(
        transaction.walletId === paymentWallet.id &&
          transaction.scheduleMonth === currentMonth &&
          transaction.amount === expected.amount &&
          transaction.type === expected.type,
        'Reviewed batch transaction did not preserve its selected plan, account, month, or amount.',
      );
    }

    const walletsAfterBatch = await fetchApiData(
      page,
      '/wallets',
      'Accounts after reviewed monthly batch',
    );
    const expectedWalletBalance = addMoney(
      paymentWallet.balance,
      incomeAmount,
      `-${revisedExpenseAmount}`,
    );
    assert(
      walletsAfterBatch.find(({ id }) => id === paymentWallet.id)?.balance ===
        expectedWalletBalance,
      'Reviewed monthly batch did not apply the exact combined account effect.',
    );
    const snapshotAfterBatch = await fetchApiData(
      page,
      `/monthly-plans?${new URLSearchParams({ month: currentMonth })}`,
      'Monthly-plan snapshot after reviewed batch',
    );
    for (const { id, amount } of [
      { id: incomePlan.id, amount: incomeAmount },
      { id: expensePlan.id, amount: revisedExpenseAmount },
    ]) {
      const recordedPlan = snapshotAfterBatch.plans.find((plan) => plan.id === id);
      assert(
        recordedPlan?.monthState.status === 'RECORDED' &&
          recordedPlan.monthState.recordedAmount === amount &&
          recordedPlan.monthState.remainingAmount === '0.00',
        'Reviewed batch did not mark every selected plan as exactly recorded.',
      );
    }

    for (const transaction of batchResult.transactions) {
      const reversal = await mutateApiData(
        page,
        `/monthly-plans/${transaction.monthlyPlanId}/records/${transaction.id}`,
        'DELETE',
        undefined,
        `Reverse disposable batch record ${transaction.id}`,
      );
      assert(
        reversal.deleted === true && reversal.transactionId === transaction.id,
        'Monthly batch cleanup did not reverse the expected transaction.',
      );
    }
    const walletsAfterReversal = await fetchApiData(
      page,
      '/wallets',
      'Accounts after reviewed monthly batch reversal',
    );
    assert(
      JSON.stringify(comparableWallets(walletsAfterReversal)) ===
        JSON.stringify(comparableWallets(initialWallets)),
      'Reversing the reviewed monthly batch did not restore the account snapshot.',
    );

    for (const planId of planIds) {
      await mutateApiData(
        page,
        `/monthly-plans/${planId}`,
        'DELETE',
        undefined,
        `Delete disposable monthly plan ${planId}`,
      );
    }
    const finalSnapshot = await fetchApiData(
      page,
      `/monthly-plans?${new URLSearchParams({ month: currentMonth })}`,
      'Final monthly-plan snapshot',
    );
    assert(
      JSON.stringify(comparableMonthlyPlanSnapshot(finalSnapshot)) ===
        JSON.stringify(comparableMonthlyPlanSnapshot(initialSnapshot)),
      'Monthly-plan snapshot did not return to its initial state after batch cleanup.',
    );
  } finally {
    page.off('request', countRecordRequests);
    await cleanupMonthlyPlans(page, planIds, planNames, currentMonth);
  }
}

async function cleanupLiabilityPayments(page, liabilityId, transactionIds, markers) {
  if (!liabilityId) return;
  const result = await page.evaluate(
    async ({ apiRoot, targetLiabilityId, knownIds, noteMarkers }) => {
      const token = localStorage.getItem('finpilot_token');
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const ids = new Set(knownIds.filter(Boolean));

      for (const marker of noteMarkers) {
        const query = new URLSearchParams({ q: marker, page: '1', pageSize: '100' });
        const response = await fetch(`${apiRoot}/transactions?${query}`, { headers });
        if (!response.ok) return [{ ok: false, status: response.status }];
        const envelope = await response.json();
        const rows = Array.isArray(envelope?.data) ? envelope.data : (envelope?.data?.data ?? []);
        for (const transaction of rows) {
          if (transaction.liabilityId === targetLiabilityId) ids.add(transaction.id);
        }
      }

      const outcomes = [];
      for (const transactionId of ids) {
        const response = await fetch(
          `${apiRoot}/portfolio/liabilities/${targetLiabilityId}/payments/${transactionId}`,
          { method: 'DELETE', headers },
        );
        outcomes.push({ ok: response.ok, status: response.status });
      }
      return outcomes;
    },
    {
      apiRoot: apiBaseUrl,
      targetLiabilityId: liabilityId,
      knownIds: transactionIds,
      noteMarkers: markers,
    },
  );
  assert(
    result.every((item) => item.ok || item.status === 404),
    'Could not clean up temporary liability payments.',
  );
}

async function cleanupPortfolioRecords(page, recordType, id, names) {
  const result = await page.evaluate(
    async ({ apiRoot, recordType: type, recordId, recordNames }) => {
      const token = localStorage.getItem('finpilot_token');
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const snapshotResponse = await fetch(`${apiRoot}/portfolio`, { headers });
      if (!snapshotResponse.ok) return [{ ok: false, status: snapshotResponse.status }];
      const snapshotEnvelope = await snapshotResponse.json();
      const rows = snapshotEnvelope?.data?.[type] ?? [];
      const ids = new Set(
        rows
          .filter(
            (row) =>
              row.id === recordId ||
              (typeof row.name === 'string' && recordNames.includes(row.name)),
          )
          .map((row) => row.id),
      );
      if (recordId) ids.add(recordId);

      return Promise.all(
        [...ids].map(async (candidateId) => {
          const response = await fetch(`${apiRoot}/portfolio/${type}/${candidateId}`, {
            method: 'DELETE',
            headers,
          });
          return { ok: response.ok, status: response.status };
        }),
      );
    },
    { apiRoot: apiBaseUrl, recordType, recordId: id, recordNames: names },
  );
  assert(
    result.every((item) => item.ok || item.status === 404),
    `Could not clean up temporary portfolio ${recordType}.`,
  );
}

async function cleanupPortfolioKinds(page, ids, names) {
  const result = await page.evaluate(
    async ({ apiRoot, knownIds, knownNames }) => {
      const token = localStorage.getItem('finpilot_token');
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const listResponse = await fetch(`${apiRoot}/portfolio/kinds`, { headers });
      if (!listResponse.ok) {
        return { outcomes: [{ ok: false, status: listResponse.status }], remaining: [] };
      }
      const listEnvelope = await listResponse.json();
      const options = Array.isArray(listEnvelope?.data) ? listEnvelope.data : [];
      const candidateIds = new Set(knownIds.filter(Boolean));
      for (const option of options) {
        if (knownNames.includes(option.name)) candidateIds.add(option.id);
      }

      const outcomes = [];
      for (const id of candidateIds) {
        const response = await fetch(`${apiRoot}/portfolio/kinds/${id}`, {
          method: 'DELETE',
          headers,
        });
        outcomes.push({ ok: response.ok, status: response.status });
      }

      const verifyResponse = await fetch(`${apiRoot}/portfolio/kinds`, { headers });
      if (!verifyResponse.ok) {
        outcomes.push({ ok: false, status: verifyResponse.status });
        return { outcomes, remaining: [] };
      }
      const verifyEnvelope = await verifyResponse.json();
      const remainingOptions = Array.isArray(verifyEnvelope?.data) ? verifyEnvelope.data : [];
      return {
        outcomes,
        remaining: remainingOptions.filter(
          (option) => candidateIds.has(option.id) || knownNames.includes(option.name),
        ),
      };
    },
    { apiRoot: apiBaseUrl, knownIds: ids, knownNames: names },
  );
  assert(
    result.outcomes.every((item) => item.ok || item.status === 404) &&
      result.remaining.length === 0,
    'Could not clean up every temporary portfolio type.',
  );
}

async function verifyPortfolioFlow(page) {
  const currentPortfolioMonth = todayInIndia().slice(0, 7);
  const initialResponsePromise = page.waitForResponse((response) =>
    isApiResponse(response, 'GET', '/api/portfolio'),
  );
  await openAndVerify(page, '/portfolio', 'Portfolio');
  const initialSnapshot = await responseData(
    await initialResponsePromise,
    'Initial portfolio snapshot',
  );
  const initialWallets = await fetchApiData(page, '/wallets', 'Initial portfolio account snapshot');
  const suffix = Date.now().toString();
  const assetName = `E2E vehicle ${suffix}`;
  const editedAssetName = `${assetName} edited`;
  const liabilityName = `E2E loan ${suffix}`;
  const editedLiabilityName = `${liabilityName} edited`;
  const originalAssetKindName = `E2E asset type ${suffix}`;
  const renamedAssetKindName = `${originalAssetKindName} renamed`;
  const originalLiabilityKindName = `E2E debt type ${suffix}`;
  const renamedLiabilityKindName = `${originalLiabilityKindName} renamed`;
  let assetKindName = originalAssetKindName;
  let liabilityKindName = originalLiabilityKindName;
  const customPaymentNote = `E2E custom liability payment ${suffix}`;
  const monthlyPaymentNote = `E2E monthly liability payment ${suffix}`;
  let assetId = null;
  let liabilityId = null;
  let assetKindId = null;
  let liabilityKindId = null;
  const liabilityPaymentIds = [];
  let paymentPosts = 0;
  const countPaymentPosts = (request) => {
    const path = new URL(request.url()).pathname;
    if (
      request.method() === 'POST' &&
      liabilityId &&
      path === `/api/portfolio/liabilities/${liabilityId}/payments`
    ) {
      paymentPosts += 1;
    }
  };
  page.on('request', countPaymentPosts);

  async function currentNetWorth() {
    const value = await page
      .locator('.portfolio-net-worth [data-money-value]')
      .first()
      .getAttribute('data-money-value');
    assert(value !== null, 'The portfolio net-worth UI did not expose a money value.');
    return value;
  }

  try {
    await page.getByRole('button', { name: 'Add asset', exact: true }).first().click();
    const assetDialog = page.getByRole('dialog', { name: 'Add asset', exact: true });
    await assetDialog.waitFor();
    await assetDialog.locator('#asset-name').fill(assetName);
    const assetKindPicker = assetDialog.getByRole('combobox', {
      name: 'Asset kind',
      exact: true,
    });
    await assetKindPicker.fill(assetKindName);
    const createAssetKindResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'POST', '/api/portfolio/kinds'),
    );
    await assetDialog
      .getByRole('option', {
        name: new RegExp(`^Create .*${escapeRegExp(assetKindName)}.* as a new asset type$`, 'i'),
      })
      .click();
    const createdAssetKind = await responseData(
      await createAssetKindResponse,
      'Custom asset type create',
    );
    assetKindId = createdAssetKind.id;
    assert(
      createdAssetKind.name === assetKindName && createdAssetKind.scope === 'ASSET',
      'The custom asset type was not created in the expected scope.',
    );
    await waitForInputValue(
      assetKindPicker,
      assetKindName,
      'The new custom asset type was not selected.',
    );
    await assetDialog.locator('#asset-value').fill('123.45');
    await assetDialog.locator('#asset-note').fill('Temporary browser walkthrough asset');

    const createAssetResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'POST', '/api/portfolio/assets'),
    );
    const afterAssetResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', '/api/portfolio'),
    );
    await assetDialog.getByRole('button', { name: 'Add asset', exact: true }).click();
    const createdAsset = await responseData(await createAssetResponse, 'Asset create');
    assetId = createdAsset.id;
    assert(
      createdAsset.kind === 'OTHER' &&
        createdAsset.kindOptionId === assetKindId &&
        createdAsset.kindOption?.name === assetKindName,
      'The asset did not preserve its custom display type with canonical OTHER storage.',
    );
    const afterAsset = await responseData(await afterAssetResponse, 'Post-asset snapshot');
    await assetDialog.waitFor({ state: 'hidden' });
    await page.getByText(assetName, { exact: true }).waitFor();
    assert(
      afterAsset.summary.assetCount === initialSnapshot.summary.assetCount + 1,
      'Creating an asset did not increment the portfolio asset count.',
    );
    assert(
      afterAsset.summary.netWorth === addMoney(initialSnapshot.summary.netWorth, '123.45'),
      'Creating an asset did not add its exact value to net worth.',
    );
    assert(
      (await currentNetWorth()) === afterAsset.summary.netWorth,
      'The net-worth UI did not refresh after creating an asset.',
    );

    const assetCard = page.locator('article.portfolio-record').filter({ hasText: assetName });
    await assetCard.getByRole('button', { name: `Edit ${assetName}`, exact: true }).click();
    const editAssetDialog = page.getByRole('dialog', { name: 'Edit asset', exact: true });
    const editAssetKindPicker = editAssetDialog.getByRole('combobox', {
      name: 'Asset kind',
      exact: true,
    });
    await editAssetKindPicker.click();
    await editAssetDialog
      .getByRole('option', { name: 'Manage custom asset types', exact: true })
      .click();
    const assetKindManager = editAssetDialog.getByRole('region', {
      name: 'Manage custom asset types',
      exact: true,
    });
    await assetKindManager.getByRole('button', { name: `Delete ${assetKindName}` }).click();
    const assetKindDeleteConfirmation = assetKindManager.getByRole('group', {
      name: `Delete ${assetKindName}?`,
      exact: true,
    });
    const refusedAssetKindDeleteResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'DELETE', `/api/portfolio/kinds/${assetKindId}`),
    );
    await assetKindDeleteConfirmation.getByRole('button', { name: 'Delete', exact: true }).click();
    const refusedAssetKindDelete = await refusedAssetKindDeleteResponse;
    assert(
      refusedAssetKindDelete.status() === 409,
      `Deleting an in-use asset type returned HTTP ${refusedAssetKindDelete.status()} instead of 409.`,
    );
    await assetKindManager
      .getByRole('alert')
      .getByText(/used by an existing item/i)
      .waitFor();
    await assetKindDeleteConfirmation.getByRole('button', { name: 'Cancel', exact: true }).click();

    await assetKindManager
      .getByRole('button', { name: `Rename ${assetKindName}`, exact: true })
      .click();
    const assetKindRenameGroup = assetKindManager.getByRole('group', {
      name: `Rename ${assetKindName}`,
      exact: true,
    });
    await assetKindRenameGroup.getByRole('textbox').fill(renamedAssetKindName);
    const renameAssetKindResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'PATCH', `/api/portfolio/kinds/${assetKindId}`),
    );
    await assetKindRenameGroup.getByRole('button', { name: 'Save', exact: true }).click();
    const renamedAssetKind = await responseData(
      await renameAssetKindResponse,
      'Custom asset type rename',
    );
    assetKindName = renamedAssetKindName;
    assert(
      renamedAssetKind.id === assetKindId && renamedAssetKind.name === assetKindName,
      'The custom asset type rename was not returned exactly.',
    );
    await assetKindManager
      .getByRole('button', { name: 'Back to asset type choices', exact: true })
      .click();
    await chooseSearchableOption(
      editAssetDialog,
      editAssetKindPicker,
      assetKindName,
      optionStartingWith(assetKindName),
    );
    await editAssetDialog.locator('#asset-name').fill(editedAssetName);
    await editAssetDialog.locator('#asset-value').fill('150.25');
    const editAssetResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'PATCH', `/api/portfolio/assets/${assetId}`),
    );
    const afterAssetEditResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', '/api/portfolio'),
    );
    await editAssetDialog.getByRole('button', { name: 'Save changes', exact: true }).click();
    const editedAsset = await responseData(await editAssetResponse, 'Asset update');
    assert(
      editedAsset.name === editedAssetName &&
        editedAsset.value === '150.25' &&
        editedAsset.kind === 'OTHER' &&
        editedAsset.kindOptionId === assetKindId &&
        editedAsset.kindOption?.name === assetKindName,
      'The asset update response did not contain the edited values.',
    );
    const afterAssetEdit = await responseData(
      await afterAssetEditResponse,
      'Post-asset-update snapshot',
    );
    await editAssetDialog.waitFor({ state: 'hidden' });
    await page.getByText(editedAssetName, { exact: true }).waitFor();
    await page
      .locator('article.portfolio-record')
      .filter({ hasText: editedAssetName })
      .getByText(assetKindName, { exact: true })
      .waitFor();
    assert(
      afterAssetEdit.summary.netWorth === addMoney(initialSnapshot.summary.netWorth, '150.25'),
      'Editing an asset did not replace its contribution to net worth.',
    );

    await page.getByRole('button', { name: 'Add liability', exact: true }).first().click();
    const liabilityDialog = page.getByRole('dialog', { name: 'Add liability', exact: true });
    await liabilityDialog.waitFor();
    await liabilityDialog.locator('#liability-name').fill(liabilityName);
    const liabilityKindPicker = liabilityDialog.getByRole('combobox', {
      name: 'Liability kind',
      exact: true,
    });
    const [liabilityKindBounds, liabilityBalanceBounds] = await Promise.all([
      liabilityKindPicker.boundingBox(),
      liabilityDialog.locator('#liability-balance').boundingBox(),
    ]);
    assert(
      liabilityKindBounds &&
        liabilityBalanceBounds &&
        Math.abs(liabilityKindBounds.y - liabilityBalanceBounds.y) < 1 &&
        Math.abs(liabilityKindBounds.height - liabilityBalanceBounds.height) < 1,
      'The Liability kind and Outstanding balance controls are not aligned to the same row and height.',
    );
    await liabilityKindPicker.fill('mortgage');
    await liabilityDialog.getByRole('option', { name: /^Loan Built in$/i }).waitFor();
    assert(
      (await liabilityDialog
        .getByRole('option', {
          name: new RegExp('^Create .*mortgage.* as a new liability type$', 'i'),
        })
        .count()) === 0,
      'The Loan alias search misleadingly offered to create a custom mortgage type.',
    );
    await liabilityDialog.getByRole('option', { name: /^Loan Built in$/i }).click();
    await liabilityKindPicker.fill(liabilityKindName);
    const createLiabilityKindResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'POST', '/api/portfolio/kinds'),
    );
    await liabilityDialog
      .getByRole('option', {
        name: new RegExp(
          `^Create .*${escapeRegExp(liabilityKindName)}.* as a new liability type$`,
          'i',
        ),
      })
      .click();
    const createdLiabilityKind = await responseData(
      await createLiabilityKindResponse,
      'Custom liability type create',
    );
    liabilityKindId = createdLiabilityKind.id;
    assert(
      createdLiabilityKind.name === liabilityKindName && createdLiabilityKind.scope === 'LIABILITY',
      'The custom liability type was not created in the expected scope.',
    );
    await waitForInputValue(
      liabilityKindPicker,
      liabilityKindName,
      'The new custom liability type was not selected.',
    );
    await liabilityDialog.locator('#liability-balance').fill('50.25');
    await liabilityDialog.locator('#liability-monthly-payment').fill('20.00');
    await liabilityDialog
      .locator('#liability-note')
      .fill('Temporary browser walkthrough liability');

    const createLiabilityResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'POST', '/api/portfolio/liabilities'),
    );
    const afterLiabilityResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', '/api/portfolio'),
    );
    await liabilityDialog.getByRole('button', { name: 'Add liability', exact: true }).click();
    const createdLiability = await responseData(await createLiabilityResponse, 'Liability create');
    liabilityId = createdLiability.id;
    assert(
      createdLiability.kind === 'OTHER' &&
        createdLiability.kindOptionId === liabilityKindId &&
        createdLiability.kindOption?.name === liabilityKindName,
      'The liability did not preserve its custom display type with canonical OTHER storage.',
    );
    const afterLiability = await responseData(
      await afterLiabilityResponse,
      'Post-liability snapshot',
    );
    await liabilityDialog.waitFor({ state: 'hidden' });
    await page.getByText(liabilityName, { exact: true }).waitFor();
    assert(
      afterLiability.summary.liabilityCount === initialSnapshot.summary.liabilityCount + 1,
      'Creating a liability did not increment the portfolio liability count.',
    );
    assert(
      afterLiability.summary.netWorth === addMoney(initialSnapshot.summary.netWorth, '100.00'),
      'Creating a liability did not subtract its exact balance from net worth.',
    );
    assert(
      (await currentNetWorth()) === afterLiability.summary.netWorth,
      'The net-worth UI did not refresh after creating a liability.',
    );

    const liabilityCard = page
      .locator('article.portfolio-record')
      .filter({ hasText: liabilityName });
    await liabilityCard.getByRole('button', { name: `Edit ${liabilityName}`, exact: true }).click();
    const editLiabilityDialog = page.getByRole('dialog', {
      name: 'Edit liability',
      exact: true,
    });
    const editLiabilityKindPicker = editLiabilityDialog.getByRole('combobox', {
      name: 'Liability kind',
      exact: true,
    });
    await chooseSearchableOption(
      editLiabilityDialog,
      editLiabilityKindPicker,
      liabilityKindName,
      optionStartingWith(liabilityKindName),
    );
    await editLiabilityKindPicker.click();
    const manageLiabilityKindsOption = editLiabilityDialog.getByRole('option', {
      name: 'Manage custom liability types',
      exact: true,
    });
    const optionLineCount = await manageLiabilityKindsOption
      .getByText('Manage custom types', { exact: true })
      .evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getClientRects().length;
      });
    assert(
      optionLineCount === 1,
      'The Manage custom liability types option wrapped onto two lines.',
    );
    await manageLiabilityKindsOption.click();
    const liabilityKindManager = editLiabilityDialog.getByRole('region', {
      name: 'Manage custom liability types',
      exact: true,
    });
    const managerHeadingLineCount = await liabilityKindManager
      .getByText('Manage custom types', { exact: true })
      .evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getClientRects().length;
      });
    assert(managerHeadingLineCount === 1, 'The custom liability type manager title wrapped.');
    await liabilityKindManager
      .getByRole('button', { name: `Rename ${liabilityKindName}`, exact: true })
      .click();
    const liabilityKindRenameGroup = liabilityKindManager.getByRole('group', {
      name: `Rename ${liabilityKindName}`,
      exact: true,
    });
    await liabilityKindRenameGroup.getByRole('textbox').fill(renamedLiabilityKindName);
    const renameLiabilityKindResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'PATCH', `/api/portfolio/kinds/${liabilityKindId}`),
    );
    await liabilityKindRenameGroup.getByRole('button', { name: 'Save', exact: true }).click();
    const renamedLiabilityKind = await responseData(
      await renameLiabilityKindResponse,
      'Custom liability type rename',
    );
    liabilityKindName = renamedLiabilityKindName;
    assert(
      renamedLiabilityKind.id === liabilityKindId &&
        renamedLiabilityKind.name === liabilityKindName,
      'The custom liability type rename was not returned exactly.',
    );
    await liabilityKindManager
      .getByRole('button', { name: 'Back to liability type choices', exact: true })
      .click();
    await chooseSearchableOption(
      editLiabilityDialog,
      editLiabilityKindPicker,
      liabilityKindName,
      optionStartingWith(liabilityKindName),
    );
    await editLiabilityDialog.locator('#liability-name').fill(editedLiabilityName);
    await editLiabilityDialog.locator('#liability-balance').fill('60.25');
    const editLiabilityResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'PATCH', `/api/portfolio/liabilities/${liabilityId}`),
    );
    const afterLiabilityEditResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', '/api/portfolio'),
    );
    await editLiabilityDialog.getByRole('button', { name: 'Save changes', exact: true }).click();
    const editedLiability = await responseData(await editLiabilityResponse, 'Liability update');
    assert(
      editedLiability.name === editedLiabilityName &&
        editedLiability.balance === '60.25' &&
        editedLiability.kind === 'OTHER' &&
        editedLiability.kindOptionId === liabilityKindId &&
        editedLiability.kindOption?.name === liabilityKindName,
      'The liability update response did not contain the edited values.',
    );
    const afterLiabilityEdit = await responseData(
      await afterLiabilityEditResponse,
      'Post-liability-update snapshot',
    );
    await editLiabilityDialog.waitFor({ state: 'hidden' });
    await page.getByText(editedLiabilityName, { exact: true }).waitFor();
    await page
      .locator('article.portfolio-record')
      .filter({ hasText: editedLiabilityName })
      .getByText(liabilityKindName, { exact: true })
      .waitFor();
    const editedLiabilityEstimate = page
      .locator('article.portfolio-record')
      .filter({ hasText: editedLiabilityName })
      .locator('.liability-payoff-estimate');
    await editedLiabilityEstimate.getByText('4 EMIs left', { exact: true }).waitFor();
    await editedLiabilityEstimate.getByText(/Final EMI due/).waitFor();
    await editedLiabilityEstimate.getByText(/^\d{2}\/\d{2}$/).waitFor();
    assert(
      afterLiabilityEdit.summary.netWorth === addMoney(initialSnapshot.summary.netWorth, '90.00'),
      'Editing a liability did not replace its subtraction from net worth.',
    );

    await openAndVerify(page, '/monthly-plan', 'Monthly income & expenses');
    await page
      .getByRole('button', { name: /Add monthly expense/ })
      .first()
      .click();
    const nestedLiabilityDialog = page.getByRole('dialog', {
      name: 'Add monthly item',
      exact: true,
    });
    await nestedLiabilityDialog.locator('#monthly-plan-kind').selectOption('EMI');
    await nestedLiabilityDialog.getByRole('radio', { name: 'Create a liability' }).check();
    const nestedLiabilityKindPicker = nestedLiabilityDialog.getByRole('combobox', {
      name: 'Liability kind',
      exact: true,
    });
    await chooseSearchableOption(
      nestedLiabilityDialog,
      nestedLiabilityKindPicker,
      liabilityKindName,
      optionStartingWith(liabilityKindName),
    );
    await waitForInputValue(
      nestedLiabilityKindPicker,
      liabilityKindName,
      'The Monthly Plan liability creator could not reuse the custom liability type.',
    );
    await nestedLiabilityDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await nestedLiabilityDialog.waitFor({ state: 'hidden' });
    await openAndVerify(page, '/portfolio', 'Portfolio');

    const forecastCurrentSnapshot = await fetchApiData(
      page,
      `/monthly-plans?${new URLSearchParams({ month: currentPortfolioMonth })}`,
      'Current EMI forecast snapshot',
    );
    const forecastPlan = forecastCurrentSnapshot.plans.find(
      (plan) => plan.liabilityId === liabilityId,
    );
    assert(forecastPlan, 'The liability did not create its linked monthly EMI plan.');
    const forecastPlanId = forecastPlan.id;
    const finalEmiMonth = adjacentMonth(currentPortfolioMonth, 3);
    const afterFinalEmiMonth = adjacentMonth(currentPortfolioMonth, 4);
    const finalEmiSnapshot = await fetchApiData(
      page,
      `/monthly-plans?${new URLSearchParams({ month: finalEmiMonth })}`,
      'Final EMI forecast snapshot',
    );
    const finalEmiPlan = finalEmiSnapshot.plans.find(({ id }) => id === forecastPlanId);
    assert(
      finalEmiPlan?.monthState.status === 'UPCOMING' &&
        finalEmiPlan.monthState.remainingAmount === '0.25' &&
        finalEmiPlan.monthState.isFinalInstallment === true,
      'The forecast did not expose the capped final EMI in its actual due month.',
    );

    await openAndVerify(
      page,
      `/monthly-plan?month=${finalEmiMonth}&filter=all`,
      'Monthly income & expenses',
    );
    const finalEmiCard = page
      .locator(`section[aria-label="Selected month expenses"]`)
      .locator(`article.monthly-plan-card[data-plan-id="${forecastPlanId}"]`);
    await finalEmiCard.waitFor();
    await finalEmiCard.getByText('Final EMI · Upcoming', { exact: true }).waitFor();
    await finalEmiCard.getByText('Final planned EMI', { exact: true }).waitFor();
    await finalEmiCard.getByText('Final EMI due', { exact: true }).waitFor();
    await finalEmiCard.locator('[data-money-value="0.25"]').waitFor();
    await finalEmiCard
      .getByText('Paying this final EMI as planned is projected to clear the loan balance.', {
        exact: true,
      })
      .waitFor();

    const afterFinalEmiSnapshot = await fetchApiData(
      page,
      `/monthly-plans?${new URLSearchParams({ month: afterFinalEmiMonth })}`,
      'Post-payoff EMI forecast snapshot',
    );
    const projectedCompletedPlan = afterFinalEmiSnapshot.plans.find(
      ({ id }) => id === forecastPlanId,
    );
    assert(
      projectedCompletedPlan?.monthState.status === 'COMPLETED' &&
        projectedCompletedPlan.monthState.remainingAmount === '0.00' &&
        projectedCompletedPlan.monthState.isFinalInstallment === false,
      'The EMI still contributed to the month after its projected final payment.',
    );
    await openAndVerify(
      page,
      `/monthly-plan?month=${afterFinalEmiMonth}&filter=all`,
      'Monthly income & expenses',
    );
    assert(
      (await page
        .locator('section[aria-label="Selected month expenses"]')
        .locator(`article.monthly-plan-card[data-plan-id="${forecastPlanId}"]`)
        .count()) === 0,
      'A projected-completed EMI remained in the active selected-month expense grid.',
    );
    const forecastCompletedArchiveToggle = page.getByRole('button', {
      name: /^(?:Show|Hide) completed loan plans \(\d+\)$/,
    });
    if ((await forecastCompletedArchiveToggle.count()) > 0) {
      if ((await forecastCompletedArchiveToggle.getAttribute('aria-expanded')) === 'false') {
        await forecastCompletedArchiveToggle.click();
      }
    }
    assert(
      (await page
        .locator('section[aria-label="Completed loan plans archive"]')
        .locator(`article.monthly-plan-card[data-plan-id="${forecastPlanId}"]`)
        .count()) === 0,
      'A forecast-only payoff was incorrectly added to the actual paid-off archive.',
    );
    await openAndVerify(page, '/portfolio', 'Portfolio');

    const paymentWallet = initialWallets.find(
      (wallet) =>
        wallet.currency.trim().toUpperCase() ===
        afterLiabilityEdit.summary.currency.trim().toUpperCase(),
    );
    assert(paymentWallet, 'The seeded member has no base-currency account for repayment E2E.');

    const editedLiabilityCardForPayment = page
      .locator('article.portfolio-record')
      .filter({ hasText: editedLiabilityName });
    await editedLiabilityCardForPayment
      .getByRole('button', {
        name: `Record a custom payment for ${editedLiabilityName}`,
        exact: true,
      })
      .click();
    const customDialog = page.getByRole('dialog', {
      name: 'Record a custom payment',
      exact: true,
    });
    await chooseSearchableOption(
      customDialog,
      customDialog.getByRole('combobox', { name: 'Pay from account', exact: true }),
      paymentWallet.name,
      optionStartingWith(paymentWallet.name),
    );
    await customDialog.locator('#liability-payment-amount').fill('5.25');
    await customDialog.locator('#liability-payment-note').fill(customPaymentNote);
    await customDialog.getByText(/does not send money to the lender/i).waitFor();

    const customPaymentResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'POST', `/api/portfolio/liabilities/${liabilityId}/payments`),
    );
    const afterCustomPortfolioResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', '/api/portfolio'),
    );
    const afterCustomWalletsResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', '/api/wallets'),
    );
    const customSubmit = customDialog.getByRole('button', {
      name: 'Record payment',
      exact: true,
    });
    await customSubmit.evaluate((button) => {
      button.click();
      button.click();
    });
    const customPayment = await responseData(
      await customPaymentResponse,
      'Custom liability payment',
    );
    liabilityPaymentIds.push(customPayment.transaction.id);
    const afterCustomPortfolio = await responseData(
      await afterCustomPortfolioResponse,
      'Portfolio after custom liability payment',
    );
    const afterCustomWallets = await responseData(
      await afterCustomWalletsResponse,
      'Accounts after custom liability payment',
    );
    await customDialog.waitFor({ state: 'hidden' });
    assert(paymentPosts === 1, `Double submit created ${paymentPosts} custom payment requests.`);
    assert(
      customPayment.transaction.amount === '5.25' &&
        customPayment.transaction.note === customPaymentNote &&
        customPayment.transaction.liabilityId === liabilityId &&
        customPayment.transaction.liability?.name === editedLiabilityName,
      'Custom repayment did not return the expected linked transaction context.',
    );
    assert(
      customPayment.liability.balance === '55.00' &&
        customPayment.liability.paidThisMonth === false &&
        customPayment.liability.paidThisMonthAmount === '5.25',
      'Custom partial repayment did not update the liability or monthly status exactly.',
    );
    assert(
      afterCustomPortfolio.summary.netWorth === afterLiabilityEdit.summary.netWorth,
      'A liability repayment changed net worth even though account and liability fell equally.',
    );
    assert(
      afterCustomWallets.find((wallet) => wallet.id === paymentWallet.id)?.balance ===
        subtractMoney(paymentWallet.balance, '5.25'),
      'The custom liability payment did not debit the selected account exactly.',
    );

    const liabilityCardAfterCustom = page
      .locator('article.portfolio-record')
      .filter({ hasText: editedLiabilityName });
    await liabilityCardAfterCustom.getByText('EMI due', { exact: true }).waitFor();
    await liabilityCardAfterCustom.getByText('4 EMIs left', { exact: true }).waitFor();
    await liabilityCardAfterCustom
      .locator('.liability-action-amount [data-money-value="14.75"]')
      .waitFor();
    await liabilityCardAfterCustom
      .getByRole('button', {
        name: `Record this month's EMI for ${editedLiabilityName}`,
        exact: true,
      })
      .click();
    const monthlyDialog = page.getByRole('dialog', {
      name: "Record this month's EMI",
      exact: true,
    });
    await monthlyDialog.locator('.liability-payment-amount [data-money-value="14.75"]').waitFor();
    await chooseSearchableOption(
      monthlyDialog,
      monthlyDialog.getByRole('combobox', { name: 'Pay from account', exact: true }),
      paymentWallet.name,
      optionStartingWith(paymentWallet.name),
    );
    await monthlyDialog.locator('#liability-payment-note').fill(monthlyPaymentNote);

    const monthlyPaymentResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'POST', `/api/portfolio/liabilities/${liabilityId}/payments`),
    );
    const afterMonthlyPortfolioResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', '/api/portfolio'),
    );
    const afterMonthlyWalletsResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', '/api/wallets'),
    );
    await monthlyDialog.getByRole('button', { name: 'Record monthly EMI', exact: true }).click();
    const monthlyPayment = await responseData(
      await monthlyPaymentResponse,
      'Monthly liability payment',
    );
    liabilityPaymentIds.push(monthlyPayment.transaction.id);
    const afterMonthlyPortfolio = await responseData(
      await afterMonthlyPortfolioResponse,
      'Portfolio after monthly liability payment',
    );
    const afterMonthlyWallets = await responseData(
      await afterMonthlyWalletsResponse,
      'Accounts after monthly liability payment',
    );
    await monthlyDialog.waitFor({ state: 'hidden' });
    assert(paymentPosts === 2, `Expected two repayment writes, received ${paymentPosts}.`);
    assert(
      monthlyPayment.transaction.amount === '14.75' &&
        monthlyPayment.transaction.note === monthlyPaymentNote &&
        monthlyPayment.transaction.liabilityId === liabilityId,
      'Monthly repayment did not record only the remaining EMI target.',
    );
    assert(
      monthlyPayment.liability.balance === '40.25' &&
        monthlyPayment.liability.paidThisMonth === true &&
        monthlyPayment.liability.paidThisMonthAmount === '20.00',
      'Monthly repayment did not satisfy this month or preserve the exact balance.',
    );
    assert(
      afterMonthlyPortfolio.summary.netWorth === afterLiabilityEdit.summary.netWorth,
      'Completing the monthly EMI unexpectedly changed net worth.',
    );
    assert(
      afterMonthlyWallets.find((wallet) => wallet.id === paymentWallet.id)?.balance ===
        subtractMoney(paymentWallet.balance, '20.00'),
      'The two liability payments did not debit the selected account by their exact total.',
    );
    await page
      .locator('article.portfolio-record')
      .filter({ hasText: editedLiabilityName })
      .getByText('Paid this month', { exact: true })
      .waitFor();
    await page
      .locator('article.portfolio-record')
      .filter({ hasText: editedLiabilityName })
      .getByText('3 EMIs left', { exact: true })
      .waitFor();

    const repaymentQuery = new URLSearchParams({
      q: `liability payment ${suffix}`,
      sort: 'createdAt:desc',
      page: '1',
      pageSize: '20',
    });
    await openAndVerify(page, `/transactions?${repaymentQuery}`, 'Transactions');
    const customPaymentRow = page.locator('tbody tr').filter({ hasText: customPaymentNote });
    const monthlyPaymentRow = page.locator('tbody tr').filter({ hasText: monthlyPaymentNote });
    await customPaymentRow.waitFor();
    await monthlyPaymentRow.waitFor();
    await customPaymentRow
      .locator('.transaction-liability-context')
      .filter({ hasText: 'Liability payment' })
      .filter({ hasText: editedLiabilityName })
      .waitFor();
    await monthlyPaymentRow
      .locator('.transaction-liability-context')
      .filter({ hasText: 'Monthly plan' })
      .filter({ hasText: editedLiabilityName })
      .waitFor();
    for (const row of [customPaymentRow, monthlyPaymentRow]) {
      assert(
        (await row.getByRole('button', { name: /^Edit / }).count()) === 0,
        'A managed liability transaction exposed the generic transaction editor.',
      );
      await row.getByRole('note', { name: /cannot be edited/i }).waitFor();
    }

    const monthlyPlanId = monthlyPayment.transaction.monthlyPlanId;
    assert(
      monthlyPlanId === forecastPlanId,
      'The monthly liability payment did not retain its forecast plan provenance.',
    );

    await openAndVerify(page, '/portfolio', 'Portfolio');
    const liabilityHistoryCard = page
      .locator('article.portfolio-record')
      .filter({ hasText: editedLiabilityName });
    const paymentHistoryResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', `/api/portfolio/liabilities/${liabilityId}/payments`),
    );
    await liabilityHistoryCard
      .getByRole('button', {
        name: `Review or reverse recorded payments for ${editedLiabilityName}`,
        exact: true,
      })
      .click();
    const paymentHistory = await responseData(
      await paymentHistoryResponse,
      'Liability payment history',
    );
    assert(
      paymentHistory.some(({ id }) => id === customPayment.transaction.id) &&
        paymentHistory.some(({ id }) => id === monthlyPayment.transaction.id),
      'Portfolio payment history did not include both recorded payments.',
    );
    const paymentHistoryDialog = page.getByRole('dialog', { name: /^Recorded payments/ });
    const customHistoryRow = paymentHistoryDialog.locator(
      `li[data-transaction-id="${customPayment.transaction.id}"]`,
    );
    await customHistoryRow.waitFor();
    await customHistoryRow.locator('button[data-transaction-id]').click();
    const customReversalResponse = page.waitForResponse((response) =>
      isApiResponse(
        response,
        'DELETE',
        `/api/portfolio/liabilities/${liabilityId}/payments/${customPayment.transaction.id}`,
      ),
    );
    const customWalletsResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', '/api/wallets'),
    );
    const customReversalDialog = page.getByRole('dialog', {
      name: 'Reverse liability payment?',
      exact: true,
    });
    await customReversalDialog
      .getByRole('button', { name: 'Reverse payment', exact: true })
      .click();
    const customReversal = await responseData(
      await customReversalResponse,
      'Portfolio-card custom payment reversal',
    );
    await responseData(await customWalletsResponse, 'Portfolio-card reversal account refresh');
    assert(
      customReversal.deleted === true &&
        customReversal.transactionId === customPayment.transaction.id,
      'Portfolio-card reversal did not remove the selected custom payment.',
    );

    await openAndVerify(page, '/monthly-plan', 'Monthly income & expenses');
    const linkedPlanCard = page
      .locator('article.monthly-plan-card')
      .filter({ hasText: editedLiabilityName });
    const planHistoryResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', `/api/monthly-plans/${monthlyPlanId}/records`),
    );
    await linkedPlanCard
      .getByRole('button', {
        name: new RegExp('Review or reverse recorded entries'),
      })
      .click();
    const planHistory = await responseData(
      await planHistoryResponse,
      'Monthly-plan record history',
    );
    assert(
      planHistory.some(({ id }) => id === monthlyPayment.transaction.id) &&
        !planHistory.some(({ id }) => id === customPayment.transaction.id),
      'Monthly-plan history did not refresh after the Portfolio-card reversal.',
    );
    const planHistoryDialog = page.getByRole('dialog', { name: /^Recorded entries/ });
    const monthlyHistoryRow = planHistoryDialog.locator(
      `li[data-transaction-id="${monthlyPayment.transaction.id}"]`,
    );
    await monthlyHistoryRow.waitFor();
    await monthlyHistoryRow.locator('button[data-transaction-id]').click();
    const monthlyReversalResponse = page.waitForResponse((response) =>
      isApiResponse(
        response,
        'DELETE',
        `/api/monthly-plans/${monthlyPlanId}/records/${monthlyPayment.transaction.id}`,
      ),
    );
    const monthlyWalletsResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', '/api/wallets'),
    );
    const monthlyReversalDialog = page.getByRole('dialog', {
      name: 'Reverse EMI record?',
      exact: true,
    });
    await monthlyReversalDialog.getByRole('button', { name: 'Reverse EMI', exact: true }).click();
    const monthlyReversal = await responseData(
      await monthlyReversalResponse,
      'Monthly liability payment reversal',
    );
    const walletsAfterBothReversals = await responseData(
      await monthlyWalletsResponse,
      'Monthly liability payment reversal account refresh',
    );
    assert(
      monthlyReversal.deleted === true &&
        monthlyReversal.transactionId === monthlyPayment.transaction.id,
      'Monthly liability payment reversal did not return the expected result.',
    );
    assert(
      JSON.stringify(comparableWallets(walletsAfterBothReversals)) ===
        JSON.stringify(comparableWallets(initialWallets)),
      'Reversing both liability payments did not restore the original account snapshot.',
    );

    const restoredPortfolioResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', '/api/portfolio'),
    );
    await openAndVerify(page, '/portfolio', 'Portfolio');
    const restoredPortfolio = await responseData(
      await restoredPortfolioResponse,
      'Portfolio after liability payment reversals',
    );
    const restoredLiability = restoredPortfolio.liabilities.find(({ id }) => id === liabilityId);
    assert(
      restoredLiability?.balance === '60.25' &&
        restoredLiability.paidThisMonth === false &&
        restoredLiability.paidThisMonthAmount === '0.00',
      'Reversing both payments did not restore the liability and its monthly status.',
    );
    assert(
      restoredPortfolio.summary.netWorth === afterLiabilityEdit.summary.netWorth,
      'Payment reversal did not preserve the original net-worth effect.',
    );

    const activeLiabilitiesSection = page.locator('section[aria-label="Active liabilities"]');
    const activeLiabilityBeforePayoff = activeLiabilitiesSection
      .locator('article.portfolio-record')
      .filter({ hasText: editedLiabilityName });
    await activeLiabilityBeforePayoff
      .getByRole('button', {
        name: `Record ${editedLiabilityName} as paid in full`,
        exact: true,
      })
      .click();
    const fullPaymentDialog = page.getByRole('dialog', {
      name: `Record ${editedLiabilityName} as paid in full`,
      exact: true,
    });
    await fullPaymentDialog.waitFor();
    await chooseSearchableOption(
      fullPaymentDialog,
      fullPaymentDialog.getByRole('combobox', { name: 'Pay from account', exact: true }),
      paymentWallet.name,
      optionStartingWith(paymentWallet.name),
    );
    const fullPaymentResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'POST', `/api/portfolio/liabilities/${liabilityId}/payments`),
    );
    const afterFullPaymentPortfolioResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', '/api/portfolio'),
    );
    await fullPaymentDialog
      .getByRole('button', { name: 'Record paid in full', exact: true })
      .click();
    const fullPayment = await responseData(await fullPaymentResponse, 'Full liability payoff');
    liabilityPaymentIds.push(fullPayment.transaction.id);
    const afterFullPaymentPortfolio = await responseData(
      await afterFullPaymentPortfolioResponse,
      'Portfolio after full liability payoff',
    );
    await fullPaymentDialog.waitFor({ state: 'hidden' });
    assert(
      paymentPosts === 3 &&
        fullPayment.transaction.amount === '60.25' &&
        fullPayment.liability.balance === '0.00',
      'Full payoff did not create one exact payment and clear the liability.',
    );
    assert(
      afterFullPaymentPortfolio.summary.netWorth === afterLiabilityEdit.summary.netWorth,
      'Full payoff changed net worth even though the account and liability fell equally.',
    );

    const paidOffLiabilitiesSection = page.locator('section[aria-label="Paid-off liabilities"]');
    const paidOffLiabilitiesToggle = page.getByRole('button', {
      name: /^Show paid-off liabilities \(\d+\)$/,
    });
    await paidOffLiabilitiesToggle.waitFor();
    assert(
      (await paidOffLiabilitiesToggle.getAttribute('aria-expanded')) === 'false' &&
        (await paidOffLiabilitiesSection.count()) === 0,
      'The paid-off liabilities archive was not collapsed by default.',
    );
    await paidOffLiabilitiesToggle.click();
    const hidePaidOffLiabilitiesToggle = page.getByRole('button', {
      name: /^Hide paid-off liabilities \(\d+\)$/,
    });
    assert(
      (await hidePaidOffLiabilitiesToggle.getAttribute('aria-expanded')) === 'true',
      'The paid-off liabilities archive did not expand from its disclosure button.',
    );
    await hidePaidOffLiabilitiesToggle.click();
    assert(
      (await paidOffLiabilitiesToggle.getAttribute('aria-expanded')) === 'false' &&
        (await paidOffLiabilitiesSection.count()) === 0,
      'The paid-off liabilities archive did not collapse from its Hide button.',
    );
    await paidOffLiabilitiesToggle.click();
    const archivedLiabilityCard = paidOffLiabilitiesSection
      .locator('article.portfolio-record')
      .filter({ hasText: editedLiabilityName });
    await archivedLiabilityCard.waitFor();
    await archivedLiabilityCard.getByText('Paid off', { exact: true }).waitFor();
    assert(
      (await activeLiabilitiesSection
        .locator('article.portfolio-record')
        .filter({ hasText: editedLiabilityName })
        .count()) === 0,
      'The paid-off liability remained in Active liabilities.',
    );
    assert(
      (await archivedLiabilityCard
        .getByRole('button', { name: `Record ${editedLiabilityName} as paid in full` })
        .count()) === 0 &&
        (await archivedLiabilityCard
          .getByRole('button', {
            name: `Review or reverse recorded payments for ${editedLiabilityName}`,
            exact: true,
          })
          .count()) === 1,
      'The paid-off archive exposed another payment or hid its safe reversal history.',
    );

    await archivedLiabilityCard
      .getByRole('link', { name: 'Manage in Monthly plan', exact: true })
      .click();
    await page.waitForURL(
      (url) =>
        url.pathname === '/monthly-plan' && url.searchParams.get('liability') === liabilityId,
      { timeout: 15_000 },
    );
    await expectHeading(page, 'Monthly income & expenses');
    const targetedCompletedArchiveToggle = page.getByRole('button', {
      name: /^Hide completed loan plans \(\d+\)$/,
    });
    await targetedCompletedArchiveToggle.waitFor();
    assert(
      (await targetedCompletedArchiveToggle.getAttribute('aria-expanded')) === 'true',
      'A direct link to a paid-off EMI did not reveal its completed-plan archive.',
    );
    await page
      .locator('section[aria-label="Completed loan plans archive"]')
      .locator(`article.monthly-plan-card[data-plan-id="${monthlyPlanId}"]`)
      .waitFor();

    await openAndVerify(
      page,
      `/monthly-plan?month=${currentPortfolioMonth}&filter=all`,
      'Monthly income & expenses',
    );
    const payoffMonthPlanSnapshot = await fetchApiData(
      page,
      `/monthly-plans?${new URLSearchParams({ month: currentPortfolioMonth })}`,
      'Monthly-plan summary after full liability payoff',
    );
    const settledEmiPlan = payoffMonthPlanSnapshot.plans.find(({ id }) => id === monthlyPlanId);
    assert(
      settledEmiPlan?.monthState.remainingAmount === '0.00',
      'The paid-off EMI still contributed an unpaid plan remainder.',
    );
    const remainingExpensesStat = page
      .getByText('Expenses left to pay', { exact: true })
      .locator('xpath=ancestor::section[1]');
    await remainingExpensesStat
      .locator(`[data-money-value="${payoffMonthPlanSnapshot.summary.remainingExpense}"]`)
      .waitFor();
    const currentMonthExpenses = page.locator('section[aria-label="Current month expenses"]');
    const completedLoanPlans = page.locator('section[aria-label="Completed loan plans archive"]');
    const completedLoanPlansToggle = page.getByRole('button', {
      name: /^Show completed loan plans \(\d+\)$/,
    });
    await completedLoanPlansToggle.waitFor();
    assert(
      (await completedLoanPlansToggle.getAttribute('aria-expanded')) === 'false' &&
        (await completedLoanPlans.count()) === 0,
      'The completed loan plans archive was not collapsed by default.',
    );
    await completedLoanPlansToggle.click();
    const hideCompletedLoanPlansToggle = page.getByRole('button', {
      name: /^Hide completed loan plans \(\d+\)$/,
    });
    assert(
      (await hideCompletedLoanPlansToggle.getAttribute('aria-expanded')) === 'true',
      'The completed loan plans archive did not expand from its disclosure button.',
    );
    const archivedPlanCard = completedLoanPlans
      .locator('article.monthly-plan-card')
      .filter({ hasText: editedLiabilityName });
    await archivedPlanCard.waitFor();
    await archivedPlanCard.getByText('Paid off · Archived', { exact: true }).waitFor();
    assert(
      (await currentMonthExpenses
        .locator('article.monthly-plan-card')
        .filter({ hasText: editedLiabilityName })
        .count()) === 0,
      'The paid-off EMI remained in active Monthly expenses.',
    );
    assert(
      (await archivedPlanCard.getByRole('button', { name: 'Pause', exact: true }).count()) === 0 &&
        (await archivedPlanCard.getByRole('button', { name: /Record EMI/i }).count()) === 0,
      'The completed-loan archive exposed active plan controls.',
    );

    const payoffHistoryResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', `/api/monthly-plans/${monthlyPlanId}/records`),
    );
    await archivedPlanCard
      .getByRole('button', { name: /Review or reverse recorded entries/ })
      .click();
    const payoffHistory = await responseData(
      await payoffHistoryResponse,
      'Archived EMI payment history',
    );
    assert(
      payoffHistory.some(({ id }) => id === fullPayment.transaction.id),
      'The completed-loan archive did not retain the full-payment history.',
    );
    const payoffHistoryDialog = page.getByRole('dialog', { name: /^Recorded entries/ });
    const payoffHistoryRow = payoffHistoryDialog.locator(
      `li[data-transaction-id="${fullPayment.transaction.id}"]`,
    );
    await payoffHistoryRow.waitFor();
    await payoffHistoryRow.locator('button[data-transaction-id]').click();
    const payoffReversalResponse = page.waitForResponse((response) =>
      isApiResponse(
        response,
        'DELETE',
        `/api/portfolio/liabilities/${liabilityId}/payments/${fullPayment.transaction.id}`,
      ),
    );
    const afterPayoffReversalPlansResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', '/api/monthly-plans'),
    );
    const payoffReversalDialog = page.getByRole('dialog', {
      name: 'Reverse EMI record?',
      exact: true,
    });
    await payoffReversalDialog.getByRole('button', { name: 'Reverse EMI', exact: true }).click();
    const payoffReversal = await responseData(
      await payoffReversalResponse,
      'Archived full-payment reversal',
    );
    await responseData(
      await afterPayoffReversalPlansResponse,
      'Monthly plans after archived payoff reversal',
    );
    assert(
      payoffReversal.deleted === true &&
        payoffReversal.transactionId === fullPayment.transaction.id &&
        payoffReversal.liability.balance === '60.25',
      'Reversing from the completed-loan archive did not restore the liability exactly.',
    );
    await currentMonthExpenses
      .locator('article.monthly-plan-card')
      .filter({ hasText: editedLiabilityName })
      .waitFor();
    assert(
      (await completedLoanPlans
        .locator('article.monthly-plan-card')
        .filter({ hasText: editedLiabilityName })
        .count()) === 0,
      'The EMI stayed archived after its payoff was reversed.',
    );

    const portfolioAfterArchiveReversalResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', '/api/portfolio'),
    );
    await openAndVerify(page, '/portfolio', 'Portfolio');
    const portfolioAfterArchiveReversal = await responseData(
      await portfolioAfterArchiveReversalResponse,
      'Portfolio after archive reversal',
    );
    assert(
      portfolioAfterArchiveReversal.liabilities.find(({ id }) => id === liabilityId)?.balance ===
        '60.25',
      'The restored liability balance was not returned by Portfolio.',
    );
    await page
      .locator('section[aria-label="Active liabilities"] article.portfolio-record')
      .filter({ hasText: editedLiabilityName })
      .waitFor();
    assert(
      (await page
        .locator('section[aria-label="Paid-off liabilities"] article.portfolio-record')
        .filter({ hasText: editedLiabilityName })
        .count()) === 0,
      'The liability stayed in the paid-off archive after its balance was restored.',
    );

    const editedAssetCard = page
      .locator('article.portfolio-record')
      .filter({ hasText: editedAssetName });
    const deleteAssetResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'DELETE', `/api/portfolio/assets/${assetId}`),
    );
    const afterAssetDeleteResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', '/api/portfolio'),
    );
    await editedAssetCard
      .getByRole('button', { name: `Delete ${editedAssetName}`, exact: true })
      .click();
    const deleteAssetDialog = page.getByRole('dialog', { name: 'Delete asset?', exact: true });
    await deleteAssetDialog.getByRole('button', { name: 'Delete asset', exact: true }).click();
    await responseData(await deleteAssetResponse, 'Asset delete');
    assetId = null;
    await responseData(await afterAssetDeleteResponse, 'Post-asset-delete snapshot');
    await editedAssetCard.waitFor({ state: 'detached' });

    await page.getByRole('button', { name: 'Add asset', exact: true }).first().click();
    const assetKindCleanupDialog = page.getByRole('dialog', { name: 'Add asset', exact: true });
    await assetKindCleanupDialog.getByRole('combobox', { name: 'Asset kind', exact: true }).click();
    await assetKindCleanupDialog
      .getByRole('option', { name: 'Manage custom asset types', exact: true })
      .click();
    const assetKindCleanupManager = assetKindCleanupDialog.getByRole('region', {
      name: 'Manage custom asset types',
      exact: true,
    });
    await assetKindCleanupManager
      .getByRole('button', { name: `Delete ${assetKindName}`, exact: true })
      .click();
    const deleteAssetKindResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'DELETE', `/api/portfolio/kinds/${assetKindId}`),
    );
    await assetKindCleanupManager
      .getByRole('group', { name: `Delete ${assetKindName}?`, exact: true })
      .getByRole('button', { name: 'Delete', exact: true })
      .click();
    const deletedAssetKind = await responseData(
      await deleteAssetKindResponse,
      'Unused custom asset type delete',
    );
    assert(
      deletedAssetKind.deleted === true && deletedAssetKind.id === assetKindId,
      'The custom asset type was not deleted after its last use was removed.',
    );
    assetKindId = null;
    await assetKindCleanupDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await assetKindCleanupDialog.waitFor({ state: 'hidden' });

    const editedLiabilityCard = page
      .locator('article.portfolio-record')
      .filter({ hasText: editedLiabilityName });
    const deleteLiabilityResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'DELETE', `/api/portfolio/liabilities/${liabilityId}`),
    );
    const finalSnapshotResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'GET', '/api/portfolio'),
    );
    await editedLiabilityCard
      .getByRole('button', { name: `Delete ${editedLiabilityName}`, exact: true })
      .click();
    const deleteLiabilityDialog = page.getByRole('dialog', {
      name: 'Delete liability?',
      exact: true,
    });
    await deleteLiabilityDialog
      .getByRole('button', { name: 'Delete liability', exact: true })
      .click();
    await responseData(await deleteLiabilityResponse, 'Liability delete');
    liabilityId = null;
    const finalSnapshot = await responseData(
      await finalSnapshotResponse,
      'Final portfolio snapshot',
    );
    await editedLiabilityCard.waitFor({ state: 'detached' });

    await page.getByRole('button', { name: 'Add liability', exact: true }).first().click();
    const liabilityKindCleanupDialog = page.getByRole('dialog', {
      name: 'Add liability',
      exact: true,
    });
    await liabilityKindCleanupDialog
      .getByRole('combobox', { name: 'Liability kind', exact: true })
      .click();
    await liabilityKindCleanupDialog
      .getByRole('option', { name: 'Manage custom liability types', exact: true })
      .click();
    const liabilityKindCleanupManager = liabilityKindCleanupDialog.getByRole('region', {
      name: 'Manage custom liability types',
      exact: true,
    });
    await liabilityKindCleanupManager
      .getByRole('button', { name: `Delete ${liabilityKindName}`, exact: true })
      .click();
    const deleteLiabilityKindResponse = page.waitForResponse((response) =>
      isApiResponse(response, 'DELETE', `/api/portfolio/kinds/${liabilityKindId}`),
    );
    await liabilityKindCleanupManager
      .getByRole('group', { name: `Delete ${liabilityKindName}?`, exact: true })
      .getByRole('button', { name: 'Delete', exact: true })
      .click();
    const deletedLiabilityKind = await responseData(
      await deleteLiabilityKindResponse,
      'Unused custom liability type delete',
    );
    assert(
      deletedLiabilityKind.deleted === true && deletedLiabilityKind.id === liabilityKindId,
      'The custom liability type was not deleted after its last use was removed.',
    );
    liabilityKindId = null;
    await liabilityKindCleanupDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await liabilityKindCleanupDialog.waitFor({ state: 'hidden' });

    const finalPortfolioKinds = await fetchApiData(
      page,
      '/portfolio/kinds',
      'Final portfolio type cleanup snapshot',
    );
    const disposableKindNames = [
      originalAssetKindName,
      renamedAssetKindName,
      originalLiabilityKindName,
      renamedLiabilityKindName,
    ];
    assert(
      !finalPortfolioKinds.some((option) => disposableKindNames.includes(option.name)),
      'A disposable custom portfolio type remained after the reversible walkthrough.',
    );

    assert(
      JSON.stringify(comparablePortfolioSnapshot(finalSnapshot)) ===
        JSON.stringify(comparablePortfolioSnapshot(initialSnapshot)),
      'The reversible portfolio flow did not restore the original snapshot.',
    );
    assert(
      (await currentNetWorth()) === initialSnapshot.summary.netWorth,
      'The net-worth UI did not return to its original value after cleanup.',
    );
  } finally {
    page.off('request', countPaymentPosts);
    let paymentCleanupFailure = null;
    try {
      await cleanupLiabilityPayments(page, liabilityId, liabilityPaymentIds, [
        customPaymentNote,
        monthlyPaymentNote,
      ]);
    } catch (error) {
      // Keep the temporary liability attached if reversal failed; deleting it would strand the
      // account debit as an ordinary transaction and make a safe retry impossible.
      paymentCleanupFailure = error;
    }
    let assetCleanupFailure = null;
    try {
      await cleanupPortfolioRecords(page, 'assets', assetId, [assetName, editedAssetName]);
    } catch (error) {
      assetCleanupFailure = error;
    }
    let liabilityCleanupFailure = null;
    if (!paymentCleanupFailure) {
      try {
        await cleanupPortfolioRecords(page, 'liabilities', liabilityId, [
          liabilityName,
          editedLiabilityName,
        ]);
      } catch (error) {
        liabilityCleanupFailure = error;
      }
    }
    let assetKindCleanupFailure = null;
    if (!assetCleanupFailure) {
      try {
        await cleanupPortfolioKinds(
          page,
          [assetKindId],
          [originalAssetKindName, renamedAssetKindName],
        );
      } catch (error) {
        assetKindCleanupFailure = error;
      }
    }
    let liabilityKindCleanupFailure = null;
    if (!paymentCleanupFailure && !liabilityCleanupFailure) {
      try {
        await cleanupPortfolioKinds(
          page,
          [liabilityKindId],
          [originalLiabilityKindName, renamedLiabilityKindName],
        );
      } catch (error) {
        liabilityKindCleanupFailure = error;
      }
    }
    if (assetCleanupFailure) throw assetCleanupFailure;
    if (liabilityCleanupFailure) throw liabilityCleanupFailure;
    if (assetKindCleanupFailure) throw assetKindCleanupFailure;
    if (liabilityKindCleanupFailure) throw liabilityKindCleanupFailure;
    if (paymentCleanupFailure) throw paymentCleanupFailure;
  }
}

async function deleteDisposableTransaction(page, title) {
  const params = new URLSearchParams({
    q: title,
    sort: 'createdAt:desc',
    page: '1',
    pageSize: '20',
  });
  await openAndVerify(page, `/transactions?${params}`, 'Transactions');

  const row = page.locator('tbody tr').filter({ hasText: title });
  const found = await Promise.race([
    row.waitFor({ timeout: 15_000 }).then(() => true),
    page
      .getByText('No matching transactions', { exact: true })
      .waitFor({ timeout: 15_000 })
      .then(() => false),
  ]);
  if (!found) return;

  await row.getByRole('button', { name: `Delete ${title}`, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete transaction?', exact: true });
  await dialog.getByRole('button', { name: 'Delete transaction', exact: true }).click();
  await row.waitFor({ state: 'detached' });
}

async function expectLoadedImage(image, message) {
  await image.waitFor();
  await image.evaluate(async (element) => {
    if (!(element instanceof HTMLImageElement)) {
      throw new Error('The receipt preview is not an image.');
    }
    await element.decode();
    if (element.naturalWidth === 0) {
      throw new Error('The authenticated receipt preview did not load.');
    }
  });
  assert(await image.isVisible(), message);
}

async function verifyReceiptMediaControls(page) {
  await openAndVerify(page, '/transactions', 'Transactions');
  await page.getByText(/Add an optional receipt while creating or editing/i).waitFor();

  const title = `E2E receipt ${Date.now()}`;
  const editedNote = 'Receipt replaced from the inline edit form';
  let transactionSubmissionAttempted = false;
  let createWrites = 0;
  let updateWrites = 0;
  let receiptWrites = 0;
  let receiptFailureHandler = null;

  const recordWrite = (request) => {
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (method === 'POST' && path === '/api/transactions') createWrites += 1;
    else if (method === 'PATCH' && /^\/api\/transactions\/[^/]+$/.test(path)) updateWrites += 1;
    else if (method === 'POST' && /^\/api\/transactions\/[^/]+\/receipt$/.test(path)) {
      receiptWrites += 1;
    }
  };
  page.on('request', recordWrite);

  async function chooseReceipt(editor) {
    await editor.hover();
    const chooserPromise = page.waitForEvent('filechooser');
    await editor.getByRole('button', { name: /^(Add|Change) receipt$/, exact: true }).click();
    const chooser = await chooserPromise;
    await chooser.setFiles(uploadFixture);
    await editor.getByRole('img', { name: 'Selected receipt image preview' }).waitFor();
  }

  try {
    await page.getByRole('button', { name: 'Add transaction', exact: true }).first().click();
    const createDialog = page.getByRole('dialog', { name: 'Add transaction', exact: true });
    const createReceiptEditor = createDialog.getByRole('group', {
      name: 'Receipt image (optional)',
    });
    await createReceiptEditor.getByRole('button', { name: 'Add receipt', exact: true }).waitFor();
    await createDialog
      .getByText(/Optional\. A selected image uploads with the main action below\./i)
      .waitFor();

    await createDialog.locator('input[name="amount"]').fill('1.00');
    await createDialog.locator('input[name="title"]').fill(title);
    assert(
      Boolean(await createDialog.locator('#transaction-wallet').inputValue()),
      'Receipt walkthrough needs at least one account.',
    );

    // A staged image is part of the main form submission. It must not expose the standalone
    // manager's separate Save receipt action.
    await chooseReceipt(createReceiptEditor);
    await createDialog
      .getByRole('button', { name: 'Add transaction and receipt', exact: true })
      .waitFor();
    assert(
      (await createReceiptEditor
        .getByRole('button', { name: 'Save receipt', exact: true })
        .count()) === 0,
      'The Add form exposes a second Save receipt action instead of one combined submit.',
    );
    assert(createWrites === 0 && receiptWrites === 0, 'Selecting a receipt saved data too early.');

    // Closing the form must discard its local File and preview rather than leaking it into the
    // next transaction.
    await createDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await createDialog.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Add transaction', exact: true }).first().click();
    await createDialog.waitFor();
    const resetReceiptEditor = createDialog.getByRole('group', {
      name: 'Receipt image (optional)',
    });
    await resetReceiptEditor.getByRole('button', { name: 'Add receipt', exact: true }).waitFor();
    assert(
      (await resetReceiptEditor
        .getByRole('img', { name: 'Selected receipt image preview' })
        .count()) === 0,
      'Cancelling the Add form did not clear its staged receipt.',
    );
    assert(
      (await createDialog.locator('input[name="title"]').inputValue()) === '',
      'Cancelling the Add form did not reset its transaction fields.',
    );

    await createDialog.locator('input[name="amount"]').fill('1.00');
    await createDialog.locator('input[name="title"]').fill(title);
    await chooseReceipt(resetReceiptEditor);
    transactionSubmissionAttempted = true;
    await createDialog
      .getByRole('button', { name: 'Add transaction and receipt', exact: true })
      .click();
    await page.getByText('Transaction and receipt recorded.', { exact: true }).waitFor();
    await createDialog.waitFor({ state: 'hidden' });
    assert(createWrites === 1, `Expected one transaction create, received ${createWrites}.`);
    assert(receiptWrites === 1, `Expected one inline receipt upload, received ${receiptWrites}.`);
    assert(updateWrites === 0, 'Creating a transaction unexpectedly sent an update request.');

    const search = page.getByRole('textbox', { name: 'Search transaction title and note' });
    await search.fill(title);
    await page.getByRole('button', { name: 'Apply', exact: true }).click();

    const row = page.locator('tbody tr').filter({ hasText: title });
    await row.waitFor();
    const manageReceipt = row.getByRole('button', {
      name: `Manage receipt for ${title}`,
      exact: true,
    });
    await manageReceipt.waitFor();
    assert(
      (await manageReceipt.innerText()).includes('Manage receipt'),
      'The created row does not clearly expose its saved receipt.',
    );
    await manageReceipt.click();

    const receiptDialog = page.getByRole('dialog', {
      name: `Manage receipt · ${title}`,
      exact: true,
    });
    await receiptDialog.waitFor();
    await receiptDialog.getByText(/Use the controls inside the image to add or replace/i).waitFor();

    const managerEditor = receiptDialog.getByRole('group', { name: 'Transaction receipt image' });
    await expectLoadedImage(
      managerEditor.getByRole('img', { name: 'Saved transaction receipt' }),
      'The row-level receipt manager did not display the uploaded receipt.',
    );
    await receiptDialog.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await receiptDialog.waitFor({ state: 'hidden' });

    // Edit stages a replacement in the same form. Fail its first upload deliberately, then prove
    // Retry receipt only retries the media request and never repeats the already-successful PATCH.
    await row.getByRole('button', { name: `Edit ${title}`, exact: true }).click();
    const editDialog = page.getByRole('dialog', { name: 'Edit transaction', exact: true });
    await editDialog.waitFor();
    const editReceiptEditor = editDialog.getByRole('group', {
      name: 'Receipt image (optional)',
    });
    await expectLoadedImage(
      editReceiptEditor.getByRole('img', { name: 'Saved transaction receipt' }),
      'The Edit form did not display the existing receipt.',
    );
    await editDialog.locator('textarea[name="note"]').fill(editedNote);
    await chooseReceipt(editReceiptEditor);
    await editDialog
      .getByRole('button', { name: 'Save changes and receipt', exact: true })
      .waitFor();
    assert(
      (await editReceiptEditor
        .getByRole('button', { name: 'Save receipt', exact: true })
        .count()) === 0,
      'The Edit form exposes a second Save receipt action instead of one combined submit.',
    );

    const writesBeforeEdit = {
      create: createWrites,
      update: updateWrites,
      receipt: receiptWrites,
    };
    let failedReceiptOnce = false;
    receiptFailureHandler = async (route) => {
      if (route.request().method() === 'POST' && !failedReceiptOnce) {
        failedReceiptOnce = true;
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            error: {
              code: 'INTERNAL_ERROR',
              message: 'Simulated receipt upload failure.',
            },
          }),
        });
        return;
      }
      await route.continue();
    };
    await page.route('**/api/transactions/*/receipt', receiptFailureHandler);

    await editDialog.getByRole('button', { name: 'Save changes and receipt', exact: true }).click();
    await page
      .getByText('Transaction saved, but receipt upload failed.', { exact: true })
      .waitFor();

    const retryDialog = page.getByRole('dialog', {
      name: 'Transaction saved — receipt needs attention',
      exact: true,
    });
    await retryDialog.waitFor();
    await retryDialog
      .getByText(/transaction was saved, but the receipt could not be uploaded/i)
      .waitFor();
    assert(failedReceiptOnce, 'The simulated receipt failure was not exercised.');
    assert(
      createWrites === writesBeforeEdit.create,
      'Editing a receipt unexpectedly created another transaction.',
    );
    assert(
      updateWrites === writesBeforeEdit.update + 1,
      'The combined Edit action did not update the transaction exactly once.',
    );
    assert(
      receiptWrites === writesBeforeEdit.receipt + 1,
      'The combined Edit action did not attempt the receipt exactly once.',
    );

    await retryDialog.getByRole('button', { name: 'Retry receipt', exact: true }).click();
    await page
      .getByText('Receipt uploaded. The transaction was already saved.', { exact: true })
      .waitFor();
    await retryDialog.waitFor({ state: 'hidden' });
    assert(
      createWrites === writesBeforeEdit.create,
      'Retry receipt created a duplicate transaction.',
    );
    assert(
      updateWrites === writesBeforeEdit.update + 1,
      'Retry receipt re-submitted the transaction update.',
    );
    assert(
      receiptWrites === writesBeforeEdit.receipt + 2,
      'Retry receipt did not make exactly one additional media request.',
    );

    await row.getByText(editedNote, { exact: true }).waitFor();
    await row.getByRole('button', { name: `Manage receipt for ${title}`, exact: true }).click();
    await receiptDialog.waitFor();
    await expectLoadedImage(
      receiptDialog.getByRole('img', { name: 'Saved transaction receipt' }),
      'The replacement receipt did not load after retry.',
    );
    await receiptDialog.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await receiptDialog.waitFor({ state: 'hidden' });
  } finally {
    if (receiptFailureHandler) {
      await page.unroute('**/api/transactions/*/receipt', receiptFailureHandler);
    }
    page.off('request', recordWrite);
    if (transactionSubmissionAttempted) await deleteDisposableTransaction(page, title);
  }
}

async function verifyProfileMediaControls(page, role) {
  await openAndVerify(page, '/profile', 'Profile');
  const avatarEditor = page.getByRole('group', { name: 'Profile picture' });
  const photoAction = avatarEditor.getByRole('button', { name: /^(Add|Change) photo$/ });
  await avatarEditor.hover();
  await photoAction.waitFor();

  // Never overwrite a developer's existing photo. Seeded empty profiles exercise the complete
  // browser -> multipart API -> public media -> removal flow and finish back at the empty state.
  const addPhoto = avatarEditor.getByRole('button', { name: 'Add photo', exact: true });
  if (await addPhoto.count()) {
    const fullNameInput = page.locator('input[name="fullName"]');
    const originalFullName = await fullNameInput.inputValue();
    const unsavedFullName = `${originalFullName} unsaved`;
    await fullNameInput.fill(unsavedFullName);
    await page.locator('input[type="file"]').first().setInputFiles(uploadFixture);
    await avatarEditor.getByRole('button', { name: 'Save photo', exact: true }).click();
    await avatarEditor.hover();
    await avatarEditor.getByRole('button', { name: 'Remove photo', exact: true }).waitFor();
    await page.waitForFunction(() =>
      [...document.querySelectorAll('img[src*="/uploads/avatars/"]')].some(
        (image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0,
      ),
    );
    await avatarEditor.getByRole('button', { name: 'Remove photo', exact: true }).click();
    const removePhotoDialog = page.getByRole('dialog', { name: 'Remove profile picture?' });
    await removePhotoDialog.getByRole('button', { name: 'Remove photo', exact: true }).click();
    await addPhoto.waitFor();
    assert(
      (await fullNameInput.inputValue()) === unsavedFullName,
      `${role} avatar changes erased unsaved personal details.`,
    );
    await fullNameInput.fill(originalFullName);
  }

  if (role === 'ADVISOR') {
    await openAndVerify(page, '/advisor/profile', 'Public profile');
    const coverEditor = page.getByRole('group', { name: 'Advisor cover picture' });
    const coverAction = coverEditor.getByRole('button', { name: /^(Add|Change) cover$/ });
    await coverEditor.hover();
    await coverAction.waitFor();
    await page.getByRole('link', { name: /^(Add|Change) photo$/ }).waitFor();

    const addCover = coverEditor.getByRole('button', { name: 'Add cover', exact: true });
    if (await addCover.count()) {
      const headlineInput = page.locator('input[name="headline"]');
      const originalHeadline = await headlineInput.inputValue();
      const unsavedHeadline = `${originalHeadline} unsaved`;
      await headlineInput.fill(unsavedHeadline);
      await page.locator('input[type="file"]').setInputFiles(uploadFixture);
      await coverEditor.getByRole('button', { name: 'Save cover', exact: true }).click();
      await coverEditor.hover();
      await coverEditor.getByRole('button', { name: 'Remove cover', exact: true }).waitFor();
      await page.waitForFunction(() =>
        [...document.querySelectorAll('img[src*="/uploads/advisor-covers/"]')].some(
          (image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0,
        ),
      );
      await coverEditor.getByRole('button', { name: 'Remove cover', exact: true }).click();
      const removeCoverDialog = page.getByRole('dialog', { name: 'Remove cover picture?' });
      await removeCoverDialog.getByRole('button', { name: 'Remove cover', exact: true }).click();
      await addCover.waitFor();
      assert(
        (await headlineInput.inputValue()) === unsavedHeadline,
        'Advisor cover changes erased unsaved public-profile details.',
      );
      await headlineInput.fill(originalHeadline);
    }
  }
}

async function verifyAdvisorPortfolioPanel(page) {
  await openAndVerify(page, '/advisor/clients', 'Active clients');
  const openClient = page.getByRole('link', { name: 'Open read-only view', exact: true }).first();
  await openClient.waitFor();

  const portfolioResponsePromise = page.waitForResponse((response) => {
    const path = new URL(response.url()).pathname;
    return (
      response.request().method() === 'GET' &&
      /^\/api\/advisor\/members\/[^/]+\/portfolio$/.test(path)
    );
  });
  await openClient.click();
  await expectHeading(page, 'Client finance view');
  const snapshot = await responseData(
    await portfolioResponsePromise,
    'Advisor read-only portfolio snapshot',
  );

  await page
    .getByText(/Read-only .* assets, liabilities, and net worth\./i)
    .first()
    .waitFor();
  const portfolioHeading = page.getByRole('heading', {
    name: 'Portfolio & net worth',
    exact: true,
  });
  await portfolioHeading.waitFor();
  const portfolioSection = portfolioHeading.locator('xpath=ancestor::section[1]');
  const netWorthCard = portfolioSection
    .getByText('Net worth', { exact: true })
    .locator('xpath=ancestor::section[1]');
  const displayedNetWorth = await netWorthCard
    .locator('[data-money-value]')
    .getAttribute('data-money-value');
  assert(
    displayedNetWorth === snapshot.summary.netWorth,
    'The advisor portfolio panel did not render the server-calculated net worth.',
  );

  await portfolioSection.getByRole('heading', { name: 'Assets', exact: true }).waitFor();
  await portfolioSection.getByRole('heading', { name: 'Liabilities', exact: true }).waitFor();
  if (snapshot.assets.length) {
    await portfolioSection.getByText(snapshot.assets[0].name, { exact: true }).waitFor();
  } else {
    await portfolioSection.getByText('No assets recorded.', { exact: true }).waitFor();
  }
  if (snapshot.liabilities.length) {
    await portfolioSection.getByText(snapshot.liabilities[0].name, { exact: true }).waitFor();
  } else {
    await portfolioSection.getByText('No liabilities recorded.', { exact: true }).waitFor();
  }
  assert(
    (await portfolioSection.getByRole('button', { name: /^(Add|Edit|Delete)/ }).count()) === 0,
    'The advisor read-only portfolio panel exposed a finance write control.',
  );
}

const browser = await chromium.launch({ executablePath, headless: true });
try {
  for (const account of roles) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await login(page, account);
    await verifyProfileMediaControls(page, account.role);
    if (account.role === 'MEMBER') {
      await verifyApplicationSettings(page);
      await verifyOverviewSummarySemantics(page);
      await verifyInlineCategoryWorkflow(page);
      await verifyMonthlyAmountTyping(page);
      await verifyAllWalletTypes(page);
      await verifyPortfolioFlow(page);
      await verifyMonthlyPlanWorkflow(page);
      await verifyReceiptMediaControls(page);
    }
    if (account.role === 'ADVISOR') await verifyAdvisorPortfolioPanel(page);
    for (const [path, heading] of account.pages) await openAndVerify(page, path, heading);
    console.log(
      `${account.role}: login, redirect, dashboard, and planned route walkthrough passed.`,
    );
    await context.close();
  }
  console.log(
    'Browser walkthrough passed for all three seeded roles, wallet types, and portfolio access.',
  );
} finally {
  await browser.close();
}
