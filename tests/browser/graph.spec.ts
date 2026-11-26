import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { NvlWindow } from '@neo4j-nvl/base';

declare global {
  interface Window {
    __Nvl_dumpNodes: NvlWindow['__Nvl_dumpNodes'];
    __Nvl_dumpRelationships: NvlWindow['__Nvl_dumpRelationships'];
    __Nvl_getZoomLevel: NvlWindow['__Nvl_getZoomLevel'];
    __Nvl_getNodesOnScreen: NvlWindow['__Nvl_getNodesOnScreen'];
  }
}

async function graphNodes(page: Page) {
  return page.evaluate(() => window.__Nvl_dumpNodes('editor'));
}

async function point(page: Page, id: string, margin = false) {
  const node = (await graphNodes(page)).find((item) => item.id === id);
  if (!node) throw new Error(`Node ${id} not found`);
  const bounds = await page.getByTestId('graph-stage').boundingBox();
  if (!bounds) throw new Error('Missing canvas bounds');
  const scale = await page.evaluate(() => window.__Nvl_getZoomLevel('editor'));
  return {
    x: bounds.x + node.clientPosition.x + (margin ? ((node.size ?? 32) + 4) * scale : 0),
    y: bounds.y + node.clientPosition.y,
  };
}

async function startDrawing(page: Page) {
  const source = await point(page, 'demo:node:1', true);
  await page.mouse.move(source.x, source.y);
  await page.mouse.down();
  await page.mouse.move(source.x + 60, source.y + 60, { steps: 12 });
  await expect(page.getByTestId('graph-stage')).toHaveAttribute('data-gesture', 'drawing');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/?demo');
  await expect.poll(() => page.evaluate(() => typeof window.__Nvl_dumpNodes)).toBe('function');
  await expect.poll(async () => (await graphNodes(page)).length).toBe(2);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('renders Needle and NVL; selects nodes/relationships, moves bodies, zooms and fits', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const button = page.getByRole('button', { name: 'Reset demo' });
  expect(await button.evaluate((element) => getComputedStyle(element).borderRadius)).not.toBe('0px');
  let alice = await point(page, 'demo:node:1');
  await page.mouse.click(alice.x, alice.y);
  await expect(page.getByRole('heading', { name: 'Alice', exact: true })).toBeVisible();
  const bob = await point(page, 'demo:node:2');
  await page.mouse.click((alice.x + bob.x) / 2, alice.y);
  await expect(page.getByRole('heading', { name: 'KNOWS', exact: true })).toBeVisible();
  await page.mouse.click(alice.x + 100, alice.y - 130);
  await expect(page.getByText('Click a node or relationship to select it.')).toBeVisible();
  const before = (await graphNodes(page))[0];
  await page.mouse.move(alice.x, alice.y);
  await page.mouse.down();
  await page.mouse.move(alice.x - 50, alice.y - 60, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => (await graphNodes(page))[0]?.x).not.toBe(before?.x);
  await expect(page.getByTestId('counts')).toHaveText('2 nodes · 1 relationship');
  const zoom = await page.evaluate(() => window.__Nvl_getZoomLevel('editor'));
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__Nvl_getZoomLevel('editor'))).toBeGreaterThan(zoom);
  await page.getByRole('button', { name: 'Zoom out', exact: true }).click();
  await page.getByRole('button', { name: 'Fit graph', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__Nvl_getNodesOnScreen('editor').nodes.length)).toBe(2);
  alice = await point(page, 'demo:node:1');
  await page.mouse.move(alice.x + 50, alice.y + 50);
  await page.mouse.wheel(0, 150);
  await expect(page.getByTestId('counts')).toHaveText('2 nodes · 1 relationship');
  await page.screenshot({ path: test.info().outputPath('playground.png') });
  expect(errors).toEqual([]);
});

test('draws ghost arrow/target and drops on an existing node exactly once', async ({ page }) => {
  await startDrawing(page);
  // NVL's own graph hooks include its real preview entities during the drag.
  await expect.poll(async () => (await graphNodes(page)).length).toBeGreaterThan(2);
  // Ghost colors are render styling rather than fields in NVL's data dump.
  // Retain screenshots for visual verification of the actual dim node/arrow.
  await page.screenshot({ path: test.info().outputPath('ghost-empty.png') });
  const bob = await point(page, 'demo:node:2');
  await page.mouse.move(bob.x, bob.y, { steps: 15 });
  await page.screenshot({ path: test.info().outputPath('ghost-existing.png') });
  await page.mouse.up();
  await expect(page.getByTestId('counts')).toHaveText('2 nodes · 2 relationships');
  await expect.poll(async () => (await graphNodes(page)).length).toBe(2);
  const rels = await page.evaluate(() => window.__Nvl_dumpRelationships('editor'));
  expect(rels.filter((rel) => rel.caption === 'UNNAMED')).toMatchObject([
    { from: 'demo:node:1', to: 'demo:node:2' },
  ]);
  await page.mouse.up();
  await expect(page.getByTestId('counts')).toHaveText('2 nodes · 2 relationships');
});

test('supports a self-loop and resets without leaving old interactions active', async ({ page }) => {
  await startDrawing(page);
  const source = await point(page, 'demo:node:1');
  await page.mouse.move(source.x, source.y, { steps: 12 });
  await page.mouse.up();
  await expect(page.getByTestId('counts')).toHaveText('2 nodes · 2 relationships');
  const rels = await page.evaluate(() => window.__Nvl_dumpRelationships('editor'));
  expect(rels.find((rel) => rel.caption === 'UNNAMED')).toMatchObject({
    from: 'demo:node:1', to: 'demo:node:1',
  });
  await page.getByRole('button', { name: 'Reset demo' }).click();
  await expect(page.getByTestId('counts')).toHaveText('2 nodes · 1 relationship');
  await startDrawing(page);
  const bob = await point(page, 'demo:node:2');
  await page.mouse.move(bob.x, bob.y, { steps: 12 });
  await page.mouse.up();
  await expect(page.getByTestId('counts')).toHaveText('2 nodes · 2 relationships');
});

test('drops a new target at the pointer after zoom/pan without retaining preview IDs', async ({ page }) => {
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  const bounds = await page.getByTestId('graph-stage').boundingBox();
  if (!bounds) throw new Error('Missing canvas bounds');
  await page.mouse.move(bounds.x + 50, bounds.y + 60);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 90, bounds.y + 90, { steps: 10 });
  await page.mouse.up();
  await startDrawing(page);
  const drop = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height * 0.75 };
  await page.mouse.move(drop.x, drop.y, { steps: 15 });
  await page.mouse.up();
  await expect(page.getByTestId('counts')).toHaveText('3 nodes · 2 relationships');
  const nodes = await graphNodes(page);
  expect(nodes.map((node) => node.id).sort()).toEqual(['demo:node:1', 'demo:node:2', 'demo:node:3']);
  const target = nodes.find((node) => node.caption === 'Unlabeled');
  expect(target).toBeDefined();
  expect(Math.abs((target?.clientPosition.x ?? 0) + bounds.x - drop.x)).toBeLessThan(3);
  expect(Math.abs((target?.clientPosition.y ?? 0) + bounds.y - drop.y)).toBeLessThan(3);
});

test('Escape and release outside the canvas remove previews and allow another draw', async ({ page }) => {
  await startDrawing(page);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect.poll(async () => (await graphNodes(page)).length).toBe(2);
  await expect(page.getByTestId('counts')).toHaveText('2 nodes · 1 relationship');
  await startDrawing(page);
  await page.mouse.move(10, 10, { steps: 15 });
  await page.mouse.up();
  await expect.poll(async () => (await graphNodes(page)).length).toBe(2);
  await expect(page.getByTestId('counts')).toHaveText('2 nodes · 1 relationship');
  await startDrawing(page);
  const bob = await point(page, 'demo:node:2');
  await page.mouse.move(bob.x, bob.y, { steps: 12 });
  await page.mouse.up();
  await expect(page.getByTestId('counts')).toHaveText('2 nodes · 2 relationships');
});
