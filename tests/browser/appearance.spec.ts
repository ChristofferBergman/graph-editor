import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { appearancePreferencePrefix, appearanceStorageKey } from '../../src/features/appearance/preferences';

const errors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => { const list: string[] = []; errors.set(page, list); page.on('pageerror', (error) => list.push(error.message)); });
test.afterEach(({ page }) => { expect(errors.get(page)).toEqual([]); });
const panel = (page: Page) => page.getByRole('region', { name: 'Appearance', exact: true });
async function connect(page: Page, database = '', url = 'neo4j://localhost:7687') {
  await page.getByRole('button', { name: /^(Connect|Reconnect)$/, exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Connection URL').fill(url);
  await dialog.getByLabel('Database (optional)').fill(database);
  await dialog.getByLabel('Password').fill('fixture-private-password');
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByLabel('Cypher query').fill('MATCH (n) RETURN n');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
}
async function setup(page: Page) { await page.goto('/tests/browser/fixtures/query.html?appearance'); await connect(page); }
const nodes = (page: Page) => page.evaluate(() => window.__Nvl_dumpNodes('workspace'));
async function chooseLabel(page: Page, label: string) {
  await panel(page).getByRole('combobox', { name: 'Style label', exact: true }).click();
  await page.getByRole('option', { name: label, exact: true }).click();
}
async function color(page: Page, label: string, value: string) {
  await chooseLabel(page, label); await panel(page).getByLabel(`Color for ${label}`, { exact: true }).fill(value);
}

test('applies colors, captions and priority immediately without losing pins, camera or inspector drafts or issuing queries', async ({ page }) => {
  await setup(page);
  const canvas = page.getByTestId('workspace-canvas'), box = await canvas.boundingBox();
  const source = (await nodes(page)).find((node) => node.id === 'node:appearance-multi');
  if (!box || !source) throw new Error('Missing graph');
  await page.mouse.move(box.x + source.clientPosition.x, box.y + source.clientPosition.y); await page.mouse.down();
  await page.mouse.move(box.x + source.clientPosition.x - 30, box.y + source.clientPosition.y - 25, { steps: 10 }); await page.mouse.up();
  await expect(canvas).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
  const moved = (await nodes(page)).find((node) => node.id === source.id);
  if (!moved) throw new Error('Missing moved node');
  await page.mouse.click(box.x + moved.clientPosition.x, box.y + moved.clientPosition.y);
  const inspector = page.getByLabel('Inspector and appearance');
  await inspector.getByRole('button', { name: 'Edit', exact: true }).click();
  await inspector.getByLabel('Value for name', { exact: true }).fill('Unsaved inspector name');
  const before = (await nodes(page)).map(({ id, x, y, pinned }) => ({ id, x, y, pinned }));
  const zoom = await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'));
  const calls = await page.evaluate(() => window.__queryTestCalls.length);
  await color(page, 'Person', '#123456');
  await expect.poll(async () => (await nodes(page)).find((node) => node.id === source.id)?.color).toBe('#123456');
  const chip = page.getByLabel('Database catalog').getByRole('button', { name: 'Person', exact: true });
  await expect(chip).toHaveCSS('background-color', 'rgb(18, 52, 86)');
  await expect(chip).toHaveCSS('color', 'rgb(255, 255, 255)');
  await panel(page).getByLabel('Caption property', { exact: true }).fill('exact');
  await expect.poll(async () => (await nodes(page)).find((node) => node.id === source.id)?.caption).toBe('9223372036854775807');
  await panel(page).getByRole('combobox', { name: 'Caption', exact: true }).click();
  await page.getByRole('option', { name: 'Label name', exact: true }).click();
  await expect.poll(async () => (await nodes(page)).find((node) => node.id === source.id)?.caption).toBe('Person');
  await color(page, 'Project', '#abcdef');
  await panel(page).getByLabel('Caption property', { exact: true }).fill('title');
  await panel(page).getByRole('button', { name: 'Raise priority for Project', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await nodes(page)).find((node) => node.id === source.id)?.caption).toBe('Project view');
  expect((await nodes(page)).find((node) => node.id === source.id)?.color).toBe('#abcdef');
  expect((await nodes(page)).find((node) => node.id === 'node:appearance-missing')?.caption).toBe('Project');
  expect((await nodes(page)).find((node) => node.id === 'node:appearance-unlabeled')).toMatchObject({ color: '#cbd5df', caption: 'Unlabeled' });
  expect((await nodes(page)).map(({ id, x, y, pinned }) => ({ id, x, y, pinned }))).toEqual(before);
  expect(await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'))).toBeCloseTo(zoom, 6);
  expect(await page.evaluate(() => window.__queryTestCalls.length)).toBe(calls);
  await expect(inspector.getByLabel('Value for name', { exact: true })).toHaveValue('Unsaved inspector name');
  await page.screenshot({ path: test.info().outputPath('appearance-editor.png') });
  await inspector.getByRole('button', { name: 'Cancel', exact: true }).click();
});

test('restores styles on reload, isolates endpoints and resolved databases, and persists only settings', async ({ page }) => {
  await setup(page); await color(page, 'Person', '#112233');
  await panel(page).getByLabel('Caption property', { exact: true }).fill('exact');
  await page.reload(); await connect(page);
  expect((await nodes(page)).find((node) => node.id === 'node:appearance-multi')).toMatchObject({ color: '#112233', caption: '9223372036854775807' });
  await connect(page, 'other');
  expect((await nodes(page)).find((node) => node.id === 'node:appearance-multi')?.caption).toBe('Private Alice');
  expect((await nodes(page)).find((node) => node.id === 'node:appearance-multi')?.color).not.toBe('#112233');
  await color(page, 'Person', '#445566');
  await connect(page, 'test-home');
  expect((await nodes(page)).find((node) => node.id === 'node:appearance-multi')?.color).toBe('#112233');
  await connect(page, 'test-home', 'neo4j://another-host:7687');
  expect((await nodes(page)).find((node) => node.id === 'node:appearance-multi')?.color).not.toBe('#112233');
  await color(page, 'Person', '#778899');
  await connect(page);
  expect((await nodes(page)).find((node) => node.id === 'node:appearance-multi')?.color).toBe('#112233');
  const stored = await page.evaluate((prefix) => Object.entries(localStorage).filter(([key]) => key.startsWith(prefix)), appearancePreferencePrefix);
  expect(stored).toHaveLength(3);
  for (const [, raw] of stored) {
    const value = JSON.parse(raw);
    expect(Object.keys(value).sort()).toEqual(['labels', 'priority', 'version']);
    expect(raw).not.toMatch(/Private Alice|private-password|appearance-multi|elementId|properties|MATCH|username|password/);
  }
  await panel(page).getByRole('button', { name: 'Reset appearance', exact: true }).click();
  expect((await nodes(page)).find((node) => node.id === 'node:appearance-multi')?.caption).toBe('Private Alice');
  await connect(page, 'other');
  expect((await nodes(page)).find((node) => node.id === 'node:appearance-multi')?.color).toBe('#445566');
});

for (const raw of ['{bad json', JSON.stringify({ version: 42, labels: [], priority: [] })]) {
  test(`recovers safely from stored preferences: ${raw}`, async ({ page }) => {
    await page.addInitScript(({ key, raw }) => localStorage.setItem(key, raw), { key: appearanceStorageKey({ url: 'neo4j://localhost:7687', database: 'test-home' }), raw });
    await setup(page);
    await expect(panel(page).getByRole('status')).toContainText('could not be restored');
    await color(page, 'Person', '#334455');
    await expect(panel(page).getByRole('status')).toHaveCount(0);
    expect((await nodes(page)).find((node) => node.id === 'node:appearance-multi')?.color).toBe('#334455');
  });
}

for (const failure of ['read', 'write']) {
  test(`keeps styling functional when browser storage fails on ${failure}`, async ({ page }) => {
    await page.addInitScript((failure) => {
      if (failure === 'read') Object.defineProperty(Storage.prototype, 'getItem', { value: () => { throw new Error('Storage blocked'); } });
      Object.defineProperty(Storage.prototype, 'setItem', { value: () => { throw new Error('Storage blocked or full'); } });
    }, failure);
    await setup(page); await color(page, 'Person', '#556677');
    await expect(panel(page).getByRole('status')).toContainText('this connection only');
    expect((await nodes(page)).find((node) => node.id === 'node:appearance-multi')?.color).toBe('#556677');
    await panel(page).getByLabel('Color for Person', { exact: true }).fill('invalid');
    await expect(panel(page).getByText('Use a hex color such as #80d8cc.')).toBeVisible();
    expect((await nodes(page)).find((node) => node.id === 'node:appearance-multi')?.color).toBe('#556677');
  });
}
