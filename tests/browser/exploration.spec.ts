import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { openQueryDetails } from './queryDetails';

async function connect(page: Page, flags = '') {
  await page.goto(`/tests/browser/fixtures/query.html?explore${flags}`);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await page.getByLabel('Password').fill('fixture-only');
  await page.getByRole('dialog').getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
async function run(page: Page, text = 'MATCH (seed) RETURN seed') {
  await page.getByLabel('Cypher query').fill(text);
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeEnabled();
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('aria-busy', 'false');
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
}
async function point(page: Page, id: string) {
  const node = await page.evaluate((id) => window.__Nvl_dumpNodes('workspace').find((node) => node.id === `node:${id}`), id);
  const stage = await page.getByTestId('workspace-canvas').boundingBox();
  if (!node || !stage) throw new Error(`Missing graph node ${id}`);
  return { x: stage.x + node.clientPosition.x, y: stage.y + node.clientPosition.y };
}
async function nodeMenu(page: Page, id: string) {
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
  // Let NVL repaint its hit-test geometry after panels resize the canvas.
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const location = await point(page, id);
  await page.mouse.click(location.x, location.y, { button: 'right' });
  await expect(page.getByRole('menu')).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Expand', exact: true })).toBeVisible();
}

test('loads independent catalog sections, retries metadata, samples exact labels and shares graph colors', async ({ page }) => {
  await connect(page, '&failLabels');
  const catalog = page.getByLabel('Database catalog');
  await expect(catalog.getByRole('alert')).toContainText('labels permission failure');
  await expect(catalog.getByText('KNOWS', { exact: true })).toBeVisible();
  await catalog.getByRole('button', { name: 'Refresh node labels' }).click();
  const oddLabel = 'Odd` \\u0060 label';
  await catalog.getByRole('button', { name: oddLabel, exact: true }).click();
  await openQueryDetails(page);
  await expect(page.getByText(`Label sample: ${oddLabel} (up to 25 nodes)`)).toBeVisible();
  expect(await page.evaluate(() => window.__queryTestCalls[0])).toMatchObject({ mode: 'READ', parameters: { label: oddLabel } });
  expect(await page.getByLabel('Cypher query').inputValue()).toBe('MATCH (n) RETURN n LIMIT 25');
  const buttonColor = await catalog.getByRole('button', { name: oddLabel, exact: true }).evaluate((element) => getComputedStyle(element).backgroundColor);
  const nodeColor = await page.evaluate(() => {
    const color = window.__Nvl_dumpNodes('workspace')[0]?.color;
    const span = document.createElement('span'); span.style.color = String(color); document.body.append(span);
    const result = getComputedStyle(span).color; span.remove(); return result;
  });
  expect(nodeColor).toBe(buttonColor);
});

test('inspects exact native values and expands by double click and lets connected nodes reflow without refitting', async ({ page }) => {
  await connect(page); await run(page, 'MATCH (one) RETURN one');
  const alice = await point(page, 'a');
  await page.mouse.click(alice.x, alice.y);
  const inspector = page.getByLabel('Inspector and appearance');
  await expect(inspector.getByText('9223372036854775807', { exact: true })).toBeVisible();
  await expect(inspector.getByText('false', { exact: true })).toBeVisible();
  await expect(inspector.getByText('""', { exact: true })).toBeVisible();
  await expect(inspector.getByText('2026-11-26', { exact: true })).toBeVisible();
  await expect(inspector.getByText('List<Integer>', { exact: true })).toBeVisible();
  const before = await page.evaluate(() => window.__Nvl_dumpNodes('workspace')[0]);
  const scale = await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'));
  await page.mouse.dblclick(alice.x, alice.y);
  await expect(page.getByText(/Added .*The view is incomplete/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpRelationships('workspace').length)).toBe(25);
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
  expect(await page.evaluate(() => new Set(window.__Nvl_dumpNodes('workspace').map((node) => `${Math.round((node.x ?? 0) / 10)},${Math.round((node.y ?? 0) / 10)}`)).size)).toBeGreaterThan(10);
  const after = await page.evaluate(() => window.__Nvl_dumpNodes('workspace').find((node) => node.id === 'node:a'));
  expect(Math.hypot((after?.x ?? NaN) - (before?.x ?? NaN), (after?.y ?? NaN) - (before?.y ?? NaN))).toBeGreaterThan(1);
  expect(await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'))).toBeCloseTo(scale, 6);
  await page.getByRole('button', { name: 'Load more relationships' }).click();
  await expect(page.getByText(/No more relationships found/)).toBeVisible();
  expect(await page.evaluate(() => window.__Nvl_dumpRelationships('workspace').length)).toBe(32);
  await page.getByRole('button', { name: 'Fit graph', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__Nvl_getNodesOnScreen('workspace').nodes.length)).toBe(30);
  await page.screenshot({ path: test.info().outputPath('expanded-graph.png') });
});

test('preserves a manual pin through relationship reveal and neighbor expansion', async ({ page }) => {
  await connect(page); await run(page);
  const start = await point(page, 'a');
  await page.mouse.move(start.x, start.y); await page.mouse.down();
  await page.mouse.move(start.x - 45, start.y - 35, { steps: 10 }); await page.mouse.up();
  const pinned = await page.evaluate(() => window.__Nvl_dumpNodes('workspace').find((node) => node.id === 'node:a'));
  expect(pinned?.pinned).toBe(true);
  const scale = await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'));
  for (const action of ['Show all relationships', 'Expand']) {
    await nodeMenu(page, 'a');
    await page.getByRole('menuitem', { name: action, exact: true }).click();
    await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeEnabled();
    await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
    const nodes = await page.evaluate(() => window.__Nvl_dumpNodes('workspace'));
    const after = nodes.find((node) => node.id === 'node:a');
    expect(nodes.filter((node) => node.pinned).map((node) => node.id)).toEqual(['node:a']);
    expect(after?.x).toBeCloseTo(pinned?.x ?? NaN, 4);
    expect(after?.y).toBeCloseTo(pinned?.y ?? NaN, 4);
    expect(await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'))).toBeCloseTo(scale, 6);
  }
  expect(await page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBeGreaterThan(3);
});

test('targets context actions, reveals visible-endpoint edges in both scopes and dismisses without writes', async ({ page }) => {
  await connect(page); await run(page);
  await nodeMenu(page, 'a');
  await page.screenshot({ path: test.info().outputPath('node-menu.png') });
  await page.getByRole('menuitem', { name: 'Show all relationships', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpRelationships('workspace').length)).toBe(5);
  expect(await page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(3);
  const stage = page.getByTestId('workspace-canvas');
  await stage.focus();
  // Clear selection using empty canvas before opening its keyboard menu.
  const box = await stage.boundingBox(); if (!box) throw new Error('Missing canvas');
  await page.mouse.click(box.x + 5, box.y + 5);
  await stage.focus(); await page.keyboard.press('Shift+F10');
  await expect(page.getByRole('menuitem', { name: /Create new node/ })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(stage).toBeFocused();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Show all relationships', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpRelationships('workspace').length)).toBe(6);
  // NVL updates its data before the canvas paints the new edge's hit-test geometry.
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const b = await point(page, 'b'); const c = await point(page, 'c');
  await page.mouse.click((b.x + c.x) / 2, (b.y + c.y) / 2, { button: 'right' });
  await expect(page.getByRole('menuitem', { name: /^Delete/ })).toBeEnabled();
  await expect(page.getByLabel('Inspector and appearance').getByText('Relationship details')).toBeVisible();
  await expect(page.getByLabel('Inspector and appearance').getByText('Direction: From → To')).toBeVisible();
  const before = await page.evaluate(() => window.__queryTestCalls.length);
  await page.getByRole('menuitem', { name: /^Dismiss/ }).click();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpRelationships('workspace').length)).toBe(5);
  await nodeMenu(page, 'b'); await page.keyboard.press('Escape');
  await nodeMenu(page, 'a');
  await expect(page.getByLabel('Inspector and appearance').getByText('"Alice"', { exact: true })).toBeVisible();
  await page.getByRole('menuitem', { name: /^Dismiss/ }).click();
  expect(await page.evaluate(() => window.__queryTestCalls.length)).toBe(before);
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').map((node) => node.id).sort())).toEqual(['node:b', 'node:c']);
  expect(await page.evaluate(() => window.__Nvl_dumpRelationships('workspace').length)).toBe(0);
  await run(page);
  expect(await page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(3);
});

test('offers higher-limit retry and ignores an expansion that completes after dismissal', async ({ page }) => {
  await connect(page, '&slow'); await run(page);
  await openQueryDetails(page);
  await page.getByText('Exploration limits', { exact: true }).click();
  await page.getByLabel('Maximum exploration nodes').fill('3');
  await page.getByLabel('Maximum exploration relationships').fill('2');
  await page.getByRole('button', { name: 'Apply exploration limits' }).click();
  // Restore canvas space after editing limits; keep the existing camera.
  await page.getByTestId('query-details').locator(':scope > summary').click();
  await nodeMenu(page, 'a');
  await page.getByRole('menuitem', { name: 'Expand', exact: true }).click();
  await expect(page.getByText(/Exploration display limit reached/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpRelationships('workspace').length)).toBe(2);
  await page.getByLabel('Maximum exploration nodes').fill('100');
  await page.getByLabel('Maximum exploration relationships').fill('100');
  await page.getByRole('button', { name: 'Apply exploration limits' }).click();
  const completed = await page.evaluate(() => window.__explorationCompletions);
  await page.getByRole('button', { name: 'Load more relationships' }).click();
  await expect(page.getByText('Loading relationships…', { exact: true })).toBeVisible();
  await page.getByLabel('Inspector and appearance').getByRole('button', { name: 'Dismiss', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').some((node) => node.id === 'node:a'))).toBe(false);
  // Wait for an explicit delayed fixture completion, then prove it did not restore the node.
  await expect.poll(() => page.evaluate(() => window.__explorationCompletions)).toBe(completed + 1);
  expect(await page.evaluate(() => window.__Nvl_dumpNodes('workspace').some((node) => node.id === 'node:a'))).toBe(false);
  expect(await page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(2);
});

for (const scope of ['canvas', 'node'] as const) {
  test(`shows all ${scope} relationships in one action despite low exploration limits`, async ({ page }) => {
    await connect(page, '&dense'); await run(page);
    await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(30);
    const limits = page.getByText('Exploration limits', { exact: true });
    await openQueryDetails(page);
    await limits.click();
    await page.getByLabel('Maximum exploration nodes').fill('1');
    await page.getByLabel('Maximum exploration relationships').fill('1');
    await page.getByRole('button', { name: 'Apply exploration limits' }).click();
    await limits.click();
    const zoom = await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'));
    const before = await page.evaluate(() => window.__Nvl_dumpNodes('workspace').map((node) => ({ id: node.id, x: node.x, y: node.y })));
    const show = async () => {
      if (scope === 'node') await nodeMenu(page, 'a');
      else { await page.getByTestId('workspace-canvas').focus(); await page.keyboard.press('Shift+F10'); }
      await page.getByRole('menuitem', { name: 'Show all relationships', exact: true }).click();
    };
    await show();
    const count = scope === 'node' ? 32 : 33;
    await expect.poll(() => page.evaluate(() => window.__Nvl_dumpRelationships('workspace').length)).toBe(count);
    await expect(page.getByRole('button', { name: 'Load more relationships' })).toHaveCount(0);
    await expect(page.getByText(/The view is incomplete|Exploration display limit reached/)).toHaveCount(0);
    expect(await page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(30);
    expect(await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'))).toBeCloseTo(zoom, 6);
    await expect.poll(() => page.evaluate((before) => window.__Nvl_dumpNodes('workspace').some((node) => { const prior = before.find((n) => n.id === node.id); return prior && Math.hypot((node.x ?? 0) - (prior.x ?? 0), (node.y ?? 0) - (prior.y ?? 0)) > 5; }), before)).toBe(true);
    await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
    const calls = await page.evaluate(() => window.__queryTestCalls.filter((call) => call.mode === 'READ'));
    expect(calls).toHaveLength(1);
    expect(calls[0]?.text).not.toMatch(/\bLIMIT\b/i); expect(calls[0]?.parameters).not.toHaveProperty('limit');
    await show();
    await expect.poll(() => page.evaluate(() => window.__explorationCompletions)).toBe(2);
    expect(await page.evaluate(() => window.__Nvl_dumpRelationships('workspace').length)).toBe(count);
  });
}
