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
      ['/settings', 'Profile settings'],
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
      ['/settings', 'Profile settings'],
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
      ['/settings', 'Profile settings'],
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

async function verifyPortfolioFlow(page) {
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
  const customPaymentNote = `E2E custom liability payment ${suffix}`;
  const monthlyPaymentNote = `E2E monthly liability payment ${suffix}`;
  let assetId = null;
  let liabilityId = null;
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
    await assetDialog.locator('#asset-kind').selectOption('VEHICLE');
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
    await editAssetDialog.locator('#asset-name').fill(editedAssetName);
    await editAssetDialog.locator('#asset-kind').selectOption('INVESTMENT');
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
      editedAsset.name === editedAssetName && editedAsset.value === '150.25',
      'The asset update response did not contain the edited values.',
    );
    const afterAssetEdit = await responseData(
      await afterAssetEditResponse,
      'Post-asset-update snapshot',
    );
    await editAssetDialog.waitFor({ state: 'hidden' });
    await page.getByText(editedAssetName, { exact: true }).waitFor();
    assert(
      afterAssetEdit.summary.netWorth === addMoney(initialSnapshot.summary.netWorth, '150.25'),
      'Editing an asset did not replace its contribution to net worth.',
    );

    await page.getByRole('button', { name: 'Add liability', exact: true }).first().click();
    const liabilityDialog = page.getByRole('dialog', { name: 'Add liability', exact: true });
    await liabilityDialog.waitFor();
    await liabilityDialog.locator('#liability-name').fill(liabilityName);
    await liabilityDialog.locator('#liability-kind').selectOption('LOAN');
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
    await editLiabilityDialog.locator('#liability-name').fill(editedLiabilityName);
    await editLiabilityDialog.locator('#liability-kind').selectOption('CREDIT_CARD');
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
      editedLiability.name === editedLiabilityName && editedLiability.balance === '60.25',
      'The liability update response did not contain the edited values.',
    );
    const afterLiabilityEdit = await responseData(
      await afterLiabilityEditResponse,
      'Post-liability-update snapshot',
    );
    await editLiabilityDialog.waitFor({ state: 'hidden' });
    await page.getByText(editedLiabilityName, { exact: true }).waitFor();
    const editedLiabilityEstimate = page
      .locator('article.portfolio-record')
      .filter({ hasText: editedLiabilityName })
      .locator('.liability-payoff-estimate');
    await editedLiabilityEstimate.getByText('4 EMIs left', { exact: true }).waitFor();
    await editedLiabilityEstimate.getByText(/^\d{2}\/\d{2}$/).waitFor();
    assert(
      afterLiabilityEdit.summary.netWorth === addMoney(initialSnapshot.summary.netWorth, '90.00'),
      'Editing a liability did not replace its subtraction from net worth.',
    );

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
    await customDialog.locator('#liability-payment-wallet').selectOption(paymentWallet.id);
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
    await monthlyDialog.locator('#liability-payment-wallet').selectOption(paymentWallet.id);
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

    async function reversePayment(row, transactionId, label) {
      const reversalResponse = page.waitForResponse((response) =>
        isApiResponse(
          response,
          'DELETE',
          `/api/portfolio/liabilities/${liabilityId}/payments/${transactionId}`,
        ),
      );
      const walletsResponse = page.waitForResponse((response) =>
        isApiResponse(response, 'GET', '/api/wallets'),
      );
      await row
        .getByRole('button', { name: `Reverse payment for ${editedLiabilityName}`, exact: true })
        .click();
      const dialog = page.getByRole('dialog', {
        name: 'Reverse liability payment?',
        exact: true,
      });
      await dialog.getByText(/credits .*restores/i).waitFor();
      await dialog.getByRole('button', { name: 'Reverse payment', exact: true }).click();
      const reversal = await responseData(await reversalResponse, label);
      const refreshedWallets = await responseData(
        await walletsResponse,
        `${label} account refresh`,
      );
      await row.waitFor({ state: 'detached' });
      assert(
        reversal.deleted === true && reversal.transactionId === transactionId,
        `${label} did not return the expected reversal result.`,
      );
      return refreshedWallets;
    }

    const monthlyPlanId = monthlyPayment.transaction.monthlyPlanId;
    assert(monthlyPlanId, 'The monthly liability payment did not retain monthly-plan provenance.');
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
    await monthlyPaymentRow
      .getByRole('button', {
        name: `Reverse monthly-plan record for ${monthlyPayment.transaction.title}`,
        exact: true,
      })
      .click();
    const monthlyReversalDialog = page.getByRole('dialog', {
      name: 'Reverse monthly-plan record?',
      exact: true,
    });
    await monthlyReversalDialog.getByText(/restores both/i).waitFor();
    await monthlyReversalDialog
      .getByRole('button', { name: 'Reverse record', exact: true })
      .click();
    const monthlyReversal = await responseData(
      await monthlyReversalResponse,
      'Monthly liability payment reversal',
    );
    await responseData(
      await monthlyWalletsResponse,
      'Monthly liability payment reversal account refresh',
    );
    await monthlyPaymentRow.waitFor({ state: 'detached' });
    assert(
      monthlyReversal.deleted === true &&
        monthlyReversal.transactionId === monthlyPayment.transaction.id,
      'Monthly liability payment reversal did not return the expected result.',
    );
    const walletsAfterBothReversals = await reversePayment(
      customPaymentRow,
      customPayment.transaction.id,
      'Custom liability payment reversal',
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
    const cleanupTasks = [
      cleanupPortfolioRecords(page, 'assets', assetId, [assetName, editedAssetName]),
    ];
    if (!paymentCleanupFailure) {
      cleanupTasks.push(
        cleanupPortfolioRecords(page, 'liabilities', liabilityId, [
          liabilityName,
          editedLiabilityName,
        ]),
      );
    }
    const cleanupResults = await Promise.allSettled(cleanupTasks);
    const cleanupFailure = cleanupResults.find((result) => result.status === 'rejected');
    if (cleanupFailure?.status === 'rejected') throw cleanupFailure.reason;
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
      Boolean(await createDialog.locator('select[name="walletId"]').inputValue()),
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
  await openAndVerify(page, '/settings', 'Profile settings');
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
      await verifyAllWalletTypes(page);
      await verifyPortfolioFlow(page);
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
