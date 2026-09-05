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

const browser = await chromium.launch({ executablePath, headless: true });
try {
  for (const account of roles) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await login(page, account);
    await verifyProfileMediaControls(page, account.role);
    if (account.role === 'MEMBER') {
      await verifyAllWalletTypes(page);
      await verifyReceiptMediaControls(page);
    }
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
