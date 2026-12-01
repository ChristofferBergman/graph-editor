import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

declare global { interface Window { __seedPoints: { x: number; y: number }[] } }

const pageErrors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => { const errors: string[] = []; pageErrors.set(page, errors); page.on('pageerror', (error) => errors.push(error.message)); });
test.afterEach(({ page }) => { expect(pageErrors.get(page)).toEqual([]); });

async function connect(page: Page, flags = '', load = true) {
  await page.goto(`/tests/browser/fixtures/query.html?create${flags}`);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await page.getByLabel('Password').fill('fixture-only');
  await page.getByRole('dialog').getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  if (load) await run(page);
}
async function run(page: Page) {
  await page.getByLabel('Cypher query').fill('MATCH (n) RETURN n');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeEnabled();
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('aria-busy', 'false');
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
}
async function bounds(page: Page) {
  const rect = await page.getByTestId('workspace-canvas').boundingBox();
  if (!rect) throw new Error('Missing graph canvas'); return rect;
}
async function point(page: Page, id: string, margin = false) {
  const node = await page.evaluate((id) => window.__Nvl_dumpNodes('workspace').find((node) => node.id === `node:${id}`), id);
  if (!node) throw new Error(`Missing node ${id}`);
  const rect = await bounds(page);
  const scale = await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'));
  return { x: rect.x + node.clientPosition.x + (margin ? ((node.size ?? 32) + 4) * scale : 0), y: rect.y + node.clientPosition.y };
}
async function settledPoint(page: Page, id: string) {
  // A completion notification can precede the final seeded-position/canvas
  // update. Sample across rendered frames before aiming a real mouse gesture;
  // otherwise a previously sampled center may now be the drawing edge.
  await expect.poll(() => page.evaluate(async (id) => {
    function sample() {
      const canvas = document.querySelector<HTMLElement>('[data-testid="workspace-canvas"]');
      const node = window.__Nvl_dumpNodes('workspace').find((node) => node.id === `node:${id}`);
      if (!canvas || !node || canvas.dataset.layoutState !== 'settled' || canvas.getAttribute('aria-busy') !== 'false') return null;
      const rect = canvas.getBoundingClientRect();
      return JSON.stringify([node.clientPosition, window.__Nvl_getZoomLevel('workspace'), rect.x, rect.y, rect.width, rect.height]);
    }
    const before = sample();
    if (!before) return false;
    for (let frame = 0; frame < 6; frame++) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (sample() !== before) return false;
    }
    return true;
  }, id), { timeout: 15000, message: `Node ${id} and its viewport should settle before a pointer gesture` }).toBe(true);
  return point(page, id);
}
async function draw(page: Page) {
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
  const source = await point(page, 'a', true);
  await page.mouse.move(source.x, source.y); await page.mouse.down();
  await page.mouse.move(source.x + 55, source.y + 50, { steps: 12 });
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('data-gesture', 'drawing');
}
async function emptyDrop(page: Page) {
  const rect = await bounds(page);
  const drop = { x: rect.x + 85, y: rect.y + rect.height - 105 };
  await draw(page); await page.mouse.move(drop.x, drop.y, { steps: 15 }); return drop;
}
async function createAt(page: Page, at: { x: number; y: number }) {
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await page.getByRole('menuitem', { name: /^Create new node/ }).click();
}
async function dismissNotice(page: Page) {
  await page.getByRole('button', { name: 'Dismiss creation notice' }).click();
}

test('indicates the relationship drawing margin with a ring without blocking node or drawing gestures', async ({ page }) => {
  await connect(page);
  const ring = page.getByTestId('relationship-drawing-hint');
  const center = await point(page, 'a');
  await page.mouse.move(center.x, center.y);
  await expect(ring).toBeHidden();
  async function hoverMargin() {
    const edge = await point(page, 'a', true);
    await page.mouse.move(edge.x, edge.y);
    await expect(ring).toBeVisible();
    const box = await ring.boundingBox(), node = await point(page, 'a');
    if (!box) throw new Error('Missing hover ring');
    expect(Math.abs(box.x + box.width / 2 - node.x)).toBeLessThan(2);
    expect(Math.abs(box.y + box.height / 2 - node.y)).toBeLessThan(2);
    expect(Math.abs(box.width - box.height)).toBeLessThan(1);
    expect(await ring.evaluate((element) => getComputedStyle(element).pointerEvents)).toBe('none');
    return box.width;
  }
  const width = await hoverMargin();
  await page.mouse.move(center.x, center.y);
  await expect(ring).toBeHidden();
  await hoverMargin();
  await page.screenshot({ path: test.info().outputPath('relationship-drawing-hint.png') });
  const scale = await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'));
  await page.getByRole('button', { name: 'Zoom out', exact: true }).click();
  await expect(ring).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.__Nvl_getZoomLevel('workspace'))).toBeCloseTo(scale * 0.8, 3);
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  expect(await hoverMargin()).toBeLessThan(width);
  await page.mouse.move(10, 10);
  await expect(ring).toBeHidden();
  await hoverMargin();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(ring).toBeHidden();
  await hoverMargin();
  await draw(page);
  await expect(ring).toBeHidden();
  await page.keyboard.press('Escape'); await page.mouse.up();
  expect(await page.evaluate(() => window.__creationAttempts.length)).toBe(0);
});

test('creates free nodes after zoom/pan and preserves a manual pin when creating another node', async ({ page }) => {
  // Retain the slow-frame condition that reproduced the CI coordinate race.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await connect(page, '', false);
  const scale = await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'));
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__Nvl_getZoomLevel('workspace'))).toBeGreaterThan(scale);
  const rect = await bounds(page);
  await page.mouse.move(rect.x + 15, rect.y + 20); await page.mouse.down();
  await page.mouse.move(rect.x + 65, rect.y + 55, { steps: 10 }); await page.mouse.up();
  const at = { x: rect.x + 170, y: rect.y + rect.height - 120 };
  await page.evaluate(() => {
    window.__seedPoints = [];
    const timer = window.setInterval(() => { const n = window.__Nvl_dumpNodes('workspace').find((n) => n.id === 'node:created-node:1'); if (n) window.__seedPoints.push(n.clientPosition); }, 4);
    window.setTimeout(() => clearInterval(timer), 2500);
  });
  await createAt(page, at);
  await expect.poll(() => page.evaluate((at) => Math.min(...window.__seedPoints.map((point) => Math.hypot(point.x - at.x, point.y - at.y))), { x: at.x - rect.x, y: at.y - rect.y })).toBeLessThan(4);
  await expect(page.getByText('Saved a new unlabeled node.', { exact: true })).toBeVisible();
  const inspector = page.getByLabel('Inspector and appearance');
  await expect(inspector.getByText('Unlabeled', { exact: true })).toBeVisible();
  await expect(inspector.getByText('No properties.')).toBeVisible();
  await dismissNotice(page);
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
  const created = await settledPoint(page, 'created-node:1');
  expect(Number.isFinite(created.x) && Number.isFinite(created.y)).toBe(true);
  await page.mouse.move(created.x, created.y); await page.mouse.down();
  await page.mouse.move(created.x + 80, created.y - 55, { steps: 10 });
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('data-gesture', 'moving');
  await expect.poll(async () => (await point(page, 'created-node:1')).x).toBeGreaterThan(created.x + 60);
  await page.mouse.up();
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
  const moved = await point(page, 'created-node:1');
  await createAt(page, { x: rect.x + rect.width - 130, y: rect.y + rect.height - 150 });
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(2);
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
  const next = await point(page, 'created-node:1');
  expect(next.x).toBeCloseTo(moved.x, 3); expect(next.y).toBeCloseTo(moved.y, 3);
  expect(await page.evaluate(() => window.__Nvl_dumpNodes('workspace').filter((node) => node.pinned).map((node) => node.id))).toEqual(['node:created-node:1']);
  expect(await page.evaluate(() => window.__creationAttempts.length)).toBe(2);
});

test('draws existing-node, parallel and self-loop relationships once, while body dragging makes no writes', async ({ page }) => {
  await connect(page);
  const alice = await point(page, 'a');
  await page.mouse.move(alice.x, alice.y); await page.mouse.down();
  await page.mouse.move(alice.x - 30, alice.y - 35, { steps: 10 });
  await expect.poll(async () => (await point(page, 'a')).x).toBeLessThan(alice.x - 20);
  await page.mouse.up();
  expect(await page.evaluate(() => window.__creationAttempts.length)).toBe(0);
  const pinned = await point(page, 'a');
  await draw(page); await page.keyboard.press('Escape'); await page.mouse.up();
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
  expect(await page.evaluate(() => window.__Nvl_dumpNodes('workspace').filter((node) => node.pinned).map((node) => node.id))).toEqual(['node:a']);
  expect((await point(page, 'a')).x).toBeCloseTo(pinned.x, 3);
  expect((await point(page, 'a')).y).toBeCloseTo(pinned.y, 3);
  expect(await page.evaluate(() => window.__creationAttempts.length)).toBe(0);
  for (let index = 0; index < 2; index++) {
    await draw(page); const bob = await point(page, 'b');
    await page.mouse.move(bob.x, bob.y, { steps: 15 }); await page.mouse.up();
    await expect(page.getByText('Saved an outgoing UNNAMED relationship.', { exact: true })).toBeVisible();
    await dismissNotice(page);
  }
  await draw(page); const source = await point(page, 'a');
  await page.mouse.move(source.x, source.y, { steps: 15 }); await page.mouse.up();
  await expect(page.getByText('Saved an outgoing UNNAMED relationship.', { exact: true })).toBeVisible();
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpRelationships('workspace').length)).toBe(4);
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
  expect(await page.evaluate(() => window.__Nvl_dumpNodes('workspace').filter((node) => node.pinned).map((node) => node.id))).toEqual(['node:a']);
  expect((await point(page, 'a')).x).toBeCloseTo(pinned.x, 3);
  expect((await point(page, 'a')).y).toBeCloseTo(pinned.y, 3);
  expect(await page.evaluate(() => window.__creationAttempts.map((call) => call.parameters))).toEqual([{ from: 'a', to: 'b' }, { from: 'a', to: 'b' }, { from: 'a', to: 'a' }]);
  expect(await page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(2);
  await expect(page.getByLabel('Inspector and appearance').getByText('UNNAMED', { exact: true })).toBeVisible();
});

test('shows dim drawing previews and commits a new target and edge together at the drop point', async ({ page }) => {
  await connect(page, '&slow');
  const beforeScale = await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'));
  await page.getByRole('button', { name: 'Zoom out', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__Nvl_getZoomLevel('workspace'))).toBeLessThan(beforeScale);
  await emptyDrop(page);
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBeGreaterThan(2);
  const source = await page.evaluate(() => window.__Nvl_dumpNodes('workspace').find((node) => node.id === 'node:a'));
  await page.evaluate(() => new Promise<void>((resolve) => { let frames = 0; const tick = () => { if (++frames === 20) resolve(); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); }));
  const frozen = await page.evaluate(() => window.__Nvl_dumpNodes('workspace').find((node) => node.id === 'node:a'));
  expect(frozen?.x).toBeCloseTo(source?.x ?? NaN, 3); expect(frozen?.y).toBeCloseTo(source?.y ?? NaN, 3);
  await page.screenshot({ path: test.info().outputPath('creation-ghost.png') });
  await page.mouse.up();
  await expect(page.getByText('Saving new graph data…', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Running…', exact: true })).toBeDisabled();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(2);
  await expect(page.getByText('Saved a new unlabeled node and outgoing UNNAMED relationship.', { exact: true })).toBeVisible();
  const target = await point(page, 'created-node:1');
  expect(Number.isFinite(target.x) && Number.isFinite(target.y)).toBe(true);
  expect(await page.evaluate(() => window.__Nvl_dumpRelationships('workspace').find((edge) => edge.caption === 'UNNAMED'))).toMatchObject({ from: 'node:a', to: 'node:created-node:1' });
  expect(await page.evaluate(() => window.__creationAttempts[0]?.parameters)).toEqual({ from: 'a' });
  await page.screenshot({ path: test.info().outputPath('creation-saved.png') });
});

test('Escape, outside release, blur and disconnect clear previews without dispatching creation', async ({ page }) => {
  await connect(page);
  await draw(page); await page.keyboard.press('Escape'); await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(2);
  await draw(page); await page.mouse.move(10, 10, { steps: 15 }); await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(2);
  await draw(page); await page.evaluate(() => window.dispatchEvent(new Event('blur'))); await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(2);
  await draw(page);
  await page.getByRole('button', { name: 'Disconnect', exact: true }).press('Enter'); await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(0);
  expect(await page.evaluate(() => window.__creationAttempts.length)).toBe(0);
});

test('rejected new-target creation leaves no orphan or preview and is never retried', async ({ page }) => {
  await connect(page, '&fail=constraint');
  await emptyDrop(page); await page.mouse.up();
  await expect(page.getByRole('alert')).toContainText('constraint rejected');
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(2);
  expect(await page.evaluate(() => window.__Nvl_dumpRelationships('workspace').length)).toBe(1);
  await dismissNotice(page); await run(page);
  expect(await page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(2);
  expect(await page.evaluate(() => window.__creationAttempts.length)).toBe(1);
});

test('checks returned identifiers after an uncertain save using only reads', async ({ page }) => {
  await connect(page, '&fail=unknown');
  await emptyDrop(page); await page.mouse.up();
  await expect(page.getByRole('alert')).toContainText('save outcome is uncertain');
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(2);
  await page.getByRole('button', { name: 'Check saved entities' }).click();
  await expect(page.getByText('Saved a new unlabeled node and outgoing UNNAMED relationship.', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(3);
  expect(await page.evaluate(() => window.__creationAttempts.length)).toBe(1);
  expect(await page.evaluate(() => window.__queryTestCalls.at(-1)?.mode)).toBe('READ');
});

test('requires manual verification when a save loses all returned identifiers', async ({ page }) => {
  await connect(page, '&fail=unknown-empty');
  await emptyDrop(page); await page.mouse.up();
  await expect(page.getByRole('alert')).toContainText('none received');
  await expect(page.getByRole('button', { name: 'Check saved entities' })).toBeDisabled();
  await run(page);
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(3);
  await page.getByRole('button', { name: 'I checked the database' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await page.evaluate(() => window.__creationAttempts.length)).toBe(1);
});

test('disconnect during a save never applies the late committed graph', async ({ page }) => {
  await connect(page, '&slow');
  await emptyDrop(page); await page.mouse.up();
  await expect(page.getByText('Saving new graph data…', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await expect(page.getByText(/visual creation was pending or unverified/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__creationCompletions)).toBe(1);
  await expect(page.getByText(/Visual creation on .* completed successfully/)).toBeVisible();
  expect(await page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(0);
  expect(await page.evaluate(() => window.__creationAttempts.length)).toBe(1);
});
