import { expect, test } from '@playwright/test';
import { connectionPreferenceKey } from '../../src/neo4j/connectionPreferences';
import type { Page } from '@playwright/test';

declare global { interface Window { __passwordOffers: { id: string; password: string; type: string }[] } }
async function recordPasswordOffers(page: Page) {
  await page.addInitScript(() => {
    window.__passwordOffers = [];
    // Exercise the actual PasswordCredential constructor but intercept storage:
    // automated tests must not save fixture passwords in the real browser vault.
    Object.defineProperty(navigator.credentials, 'store', { value: async (credential: Credential) => {
      window.__passwordOffers.push({ id: credential.id, type: credential.type, password: 'password' in credential ? String(credential.password) : '' });
      return credential;
    } });
  });
}

test('opens one empty workspace with catalog, editor, inspector and a real NVL canvas', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByLabel('Cypher query')).toHaveCount(1);
  await expect(page.getByRole('region', { name: 'Graph workspace', exact: true })).toHaveCount(1);
  await expect(page.getByLabel('Database catalog')).toBeVisible();
  await expect(page.getByLabel('Inspector and appearance')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeDisabled();
  await expect.poll(() => page.evaluate(() => typeof window.__Nvl_dumpNodes)).toBe('function');
  expect(await page.evaluate(() => window.__Nvl_dumpNodes('workspace'))).toHaveLength(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('workspace.png') });
});

test('connection dialog supports keyboard dismissal, validates URLs and clears passwords', async ({ page }) => {
  await page.goto('/');
  const connect = page.getByRole('button', { name: 'Connect', exact: true });
  await connect.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Password')).toHaveAttribute('type', 'password');
  await page.screenshot({ path: test.info().outputPath('connection-dialog.png') });
  await dialog.getByLabel('Connection URL').fill('https://example.com');
  await dialog.getByLabel('Password').fill('fixture-secret');
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Use a neo4j:// or bolt:// URL');
  await expect(dialog.getByLabel('Password')).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(connect).toBeFocused();
  await connect.click();
  await expect(page.getByLabel('Password')).toHaveValue('');
});

test('an unreachable endpoint surfaces a driver error without persisting or logging the password', async ({ page }) => {
  await recordPasswordOffers(page);
  const logs: string[] = [];
  page.on('console', (message) => logs.push(message.text()));
  page.on('pageerror', (error) => logs.push(error.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Connection URL').fill('bolt://127.0.0.1:1');
  await dialog.getByLabel('Password').fill('fixture-secret');
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Connection failed', { timeout: 20_000 });
  await expect(dialog.getByRole('alert')).toContainText('ServiceUnavailable');
  await expect(dialog.getByLabel('Password')).toHaveValue('');
  expect(await page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }))).toEqual({ local: { [connectionPreferenceKey]: JSON.stringify({ version: 1, url: 'bolt://127.0.0.1:1', database: '' }) }, session: {} });
  expect(logs.join('\n')).not.toContain('fixture-secret');
  expect(await page.evaluate(() => window.__passwordOffers)).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('connection-failure.png') });
  await page.setViewportSize({ width: 1280, height: 800 });
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toHaveCount(0);
});

test('cancels a real driver handshake and reopens with a blank password', async ({ page }) => {
  await recordPasswordOffers(page);
  // Hold only the WebSocket transport. No Neo4j server is being simulated here.
  await page.routeWebSocket('ws://127.0.0.1:17687/**', () => undefined);
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Connection URL').fill('bolt://127.0.0.1:17687');
  await dialog.getByLabel('Password').fill('fixture-secret');
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Cancel connection', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel connection', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText('Disconnected');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByLabel('Password')).toHaveValue('');
  expect(await page.evaluate(() => window.__passwordOffers)).toEqual([]);
});

test('restores URL/database after reload and offers verified credentials to the password manager', async ({ page }) => {
  await recordPasswordOffers(page);
  await page.goto('/tests/browser/fixtures/query.html');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Username')).toHaveAttribute('autocomplete', 'username');
  await expect(dialog.getByLabel('Password')).toHaveAttribute('autocomplete', 'current-password');
  await dialog.getByLabel('Connection URL').fill('neo4j+s://remembered.example');
  await dialog.getByLabel('Database (optional)').fill('chosen-db');
  await dialog.getByLabel('Username').fill('fixture-user');
  await dialog.getByLabel('Password').fill('fixture-secret');
  expect(await page.evaluate(() => window.__passwordOffers)).toEqual([]);
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => window.__passwordOffers)).toEqual([{ id: 'fixture-user', type: 'password', password: 'fixture-secret' }]);
  expect(await page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }))).toEqual({ local: { [connectionPreferenceKey]: JSON.stringify({ version: 1, url: 'neo4j+s://remembered.example', database: 'chosen-db' }) }, session: {} });
  await page.reload();
  await expect(page.getByRole('status')).toHaveText('Disconnected');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(dialog.getByLabel('Connection URL')).toHaveValue('neo4j+s://remembered.example');
  await expect(dialog.getByLabel('Database (optional)')).toHaveValue('chosen-db');
  await expect(dialog.getByLabel('Username')).toHaveValue('neo4j');
  await expect(dialog.getByLabel('Password')).toHaveValue('');
  // These changes are not remembered unless submitted.
  await dialog.getByLabel('Connection URL').fill('bolt://unsubmitted.example');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.reload(); await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(dialog.getByLabel('Connection URL')).toHaveValue('neo4j+s://remembered.example');
});

test('blocked browser storage still allows connection and password-manager opt-out', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
    Object.defineProperty(window, 'PasswordCredential', { value: undefined });
  });
  await page.goto('/tests/browser/fixtures/query.html');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await page.getByLabel('Password').fill('fixture-secret');
  await page.getByRole('dialog').getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Disconnect', exact: true })).toBeVisible();
});
