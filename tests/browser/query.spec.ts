import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { openQueryDetails } from './queryDetails';

async function run(page: Page, text: string) {
  await page.getByLabel('Cypher query').fill(text);
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeEnabled();
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
}

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/browser/fixtures/query.html');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await page.getByLabel('Password').fill('fixture-only');
  await page.getByRole('dialog').getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeEnabled();
});

test('renders nested graph results in real NVL and preserves them after syntax/partial-stream errors', async ({ page }) => {
  await run(page, 'MATCH (n) RETURN n');
  await openQueryDetails(page);
  await expect(page.getByText('2 nodes and 1 relationship displayed.', { exact: false })).toBeVisible();
  await expect(page.getByText('Other returned values were omitted from the graph.')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(2);
  expect(await page.evaluate(() => window.__Nvl_dumpRelationships('workspace'))).toMatchObject([{ from: 'node:a', to: 'node:b' }]);
  const stage = await page.getByTestId('workspace-canvas').boundingBox();
  const alice = await page.evaluate(() => window.__Nvl_dumpNodes('workspace').find((node) => node.id === 'node:a'));
  if (!stage || !alice) throw new Error('Missing real graph position');
  await page.mouse.click(stage.x + alice.clientPosition.x, stage.y + alice.clientPosition.y);
  await expect(page.getByLabel('Inspector and appearance').getByText('a', { exact: true })).toBeVisible();
  await run(page, 'MATCH invalid');
  await expect(page.getByRole('alert')).toContainText('Neo.ClientError.Statement.SyntaxError');
  await expect(page.getByText('The graph is from the previous successful query.')).toBeVisible();
  expect(await page.evaluate(() => window.__Nvl_dumpNodes('workspace').map((node) => node.id).sort())).toEqual(['node:a', 'node:b']);
  await run(page, 'MATCH (n) RETURN n /* partial failure */');
  await expect(page.getByRole('alert')).toContainText('commit outcome may be uncertain');
  expect(await page.evaluate(() => window.__Nvl_dumpNodes('workspace').map((node) => node.id).sort())).toEqual(['node:a', 'node:b']);
  await page.screenshot({ path: test.info().outputPath('query-error-retains-graph.png') });
  await run(page, 'MATCH p=()-[r]->() RETURN p');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(2);
  await page.screenshot({ path: test.info().outputPath('query-graph.png') });
});

test('keeps user zoom after wheel zoom, pan and node drag, with Fit graph still available', async ({ page }) => {
  await run(page, 'MATCH (n) RETURN n LIMIT 6');
  const canvas = page.getByTestId('workspace-canvas');
  const stage = await canvas.boundingBox();
  if (!stage) throw new Error('Missing graph canvas');
  const initialScale = await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'));
  await page.getByRole('button', { name: 'Zoom out', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__Nvl_getZoomLevel('workspace'))).toBeCloseTo(initialScale * 0.8, 6);
  const zoomedOut = await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'));
  await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
  await page.mouse.wheel(0, -120);
  await expect.poll(() => page.evaluate(() => window.__Nvl_getZoomLevel('workspace'))).toBeGreaterThan(zoomedOut);
  const scale = await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'));
  // Pan empty canvas before dragging a real node body.
  const beforePan = await page.evaluate(() => window.__Nvl_dumpNodes('workspace')[0]);
  if (!beforePan) throw new Error('Missing graph node');
  await page.mouse.move(stage.x + 30, stage.y + 30);
  await page.mouse.down();
  await page.mouse.move(stage.x + 100, stage.y + 70, { steps: 10 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace')[0]?.clientPosition.x)).toBeCloseTo(beforePan.clientPosition.x + 70, 1);
  const node = await page.evaluate(() => window.__Nvl_dumpNodes('workspace')[0]);
  if (!node) throw new Error('Missing graph node');
  await page.mouse.move(stage.x + node.clientPosition.x, stage.y + node.clientPosition.y);
  await page.mouse.down();
  await page.mouse.move(stage.x + node.clientPosition.x + 100, stage.y + node.clientPosition.y + 60, { steps: 15 });
  // NVL starts moving after its drag threshold, which may consume the first step.
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace')[0]?.clientPosition.x)).toBeGreaterThan(node.clientPosition.x + 80);
  await page.mouse.up();
  const scales = await page.evaluate(() => new Promise<number[]>((resolve) => {
    const samples: number[] = [];
    function sample() {
      samples.push(window.__Nvl_getZoomLevel('workspace'));
      if (samples.length === 90) resolve(samples);
      else requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  }));
  for (const value of scales) expect(value).toBeCloseTo(scale, 6);
  await page.getByRole('button', { name: 'Fit graph', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__Nvl_getNodesOnScreen('workspace').nodes.length)).toBe(6);
});

test('shows scalar, empty and write-only outcomes as successful and clears the graph', async ({ page }) => {
  await run(page, 'MATCH (n) RETURN n');
  await openQueryDetails(page);
  await run(page, 'RETURN 42 AS answer');
  await expect(page.getByText('This result cannot be shown as a graph.', { exact: false })).toBeVisible();
  expect(await page.evaluate(() => window.__Nvl_dumpNodes('workspace'))).toHaveLength(0);
  await run(page, 'MATCH (n:Missing) RETURN n');
  await expect(page.getByText('No records returned.', { exact: false })).toBeVisible();
  await run(page, 'CREATE (:Fixture)');
  await expect(page.getByText('Updates: nodesCreated: 1', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.__queryTestCalls.filter((call) => call.text === 'CREATE (:Fixture)').length)).toBe(1);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('validates parameters, submits directives unchanged, and reports explicit display limits', async ({ page }) => {
  await openQueryDetails(page);
  await page.getByText('Parameters and display limits', { exact: true }).click();
  await page.getByLabel('Parameters (JSON object)').fill('{"n":9007199254740993}');
  await run(page, 'RETURN $n');
  await expect(page.getByRole('alert')).toContainText('safe range');
  expect(await page.evaluate(() => window.__queryTestCalls.length)).toBe(0);
  await page.getByLabel('Parameters (JSON object)').fill('{"name":"Alice"}');
  const text = '  CYPHER 5 MATCH (n) WHERE n.name=$name RETURN n\n';
  await page.getByLabel('Cypher query').fill(text);
  await page.getByLabel('Cypher query').press('Control+Enter');
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeEnabled();
  expect(await page.evaluate(() => window.__queryTestCalls[0])).toMatchObject({ text, parameters: { name: 'Alice' }, mode: 'WRITE' });
  await page.getByLabel('Maximum displayed nodes').fill('2');
  await run(page, 'MATCH (n) RETURN n LIMIT 6');
  await expect(page.getByText(/Display limit reached/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(2);
  await page.screenshot({ path: test.info().outputPath('display-limit.png') });
});

test('collapses query details on a small display while preserving the editor, viewport and parameters', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const details = page.getByTestId('query-details'), query = page.getByLabel('Cypher query'), canvas = page.getByTestId('workspace-canvas');
  await expect(details).toHaveJSProperty('open', false);
  const editor = await query.boundingBox();
  if (!editor) throw new Error('Missing editor');
  await run(page, 'MATCH (n) RETURN n');
  await expect(details).toHaveJSProperty('open', false);
  await expect(page.getByText('Other returned values were omitted from the graph.')).toBeHidden();
  const initialScale = await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'));
  await page.getByRole('button', { name: 'Zoom out', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__Nvl_getZoomLevel('workspace'))).toBeCloseTo(initialScale * 0.8, 6);
  const scale = await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'));
  const calls = await page.evaluate(() => window.__queryTestCalls.length);
  const closed = await canvas.boundingBox();
  if (!closed) throw new Error('Missing canvas');
  expect(closed.height).toBeGreaterThanOrEqual(300);
  expect(closed.y + closed.height).toBeLessThanOrEqual(721);
  const summary = details.locator(':scope > summary');
  await summary.focus(); await page.keyboard.press('Enter');
  await expect(details).toHaveJSProperty('open', true);
  await expect(page.getByText('Other returned values were omitted from the graph.')).toBeVisible();
  await page.getByText('Parameters and display limits', { exact: true }).click();
  await page.getByLabel('Parameters (JSON object)').fill('{"name":"Alice"}');
  await page.getByLabel('Maximum displayed nodes').fill('2');
  const text = '  CYPHER 5 MATCH (n) WHERE n.name=$name RETURN n\n';
  await query.fill(text);
  await summary.focus(); await page.keyboard.press('Enter');
  await expect(details).toHaveJSProperty('open', false);
  expect((await query.boundingBox())?.height).toBe(editor.height);
  expect((await canvas.boundingBox())?.height).toBeCloseTo(closed.height, 0);
  expect(await page.evaluate(() => window.__queryTestCalls.length)).toBe(calls);
  expect(await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'))).toBeCloseTo(scale, 6);
  await page.screenshot({ path: test.info().outputPath('compact-query-720.png') });
  await query.press('Control+Enter');
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeEnabled();
  expect(await page.evaluate(() => window.__queryTestCalls.at(-1))).toMatchObject({ text, parameters: { name: 'Alice' } });
  await openQueryDetails(page);
  await expect(page.getByLabel('Parameters (JSON object)')).toHaveValue('{"name":"Alice"}');
  await expect(page.getByLabel('Maximum displayed nodes')).toHaveValue('2');
});

test('reveals errors and missing-endpoint actions from collapsed details without replaying writes', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const details = page.getByTestId('query-details'), summary = details.locator(':scope > summary');
  await run(page, 'MATCH invalid');
  await expect(details).toHaveJSProperty('open', true);
  await expect(page.getByRole('alert')).toContainText('Neo.ClientError.Statement.SyntaxError');
  await expect(page.getByText('Query failed', { exact: true })).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath('compact-query-error-720.png') });
  await summary.click();
  const text = 'CREATE (a)-[r:KNOWS]->(b) RETURN r';
  await run(page, text);
  await expect(details).toHaveJSProperty('open', true);
  await expect(page.getByRole('button', { name: 'Refresh endpoints' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Refresh endpoints' })).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath('compact-query-action-720.png') });
  await summary.click();
  await run(page, 'MATCH invalid');
  await expect(details).toHaveJSProperty('open', true);
  await expect(page.getByRole('alert')).toContainText('Neo.ClientError.Statement.SyntaxError');
  expect(await page.evaluate((text) => window.__queryTestCalls.filter((call) => call.text === text).length, text)).toBe(1);
});

test('hydrates relationship-only output and refreshes failed hydration without replaying a write', async ({ page }) => {
  await run(page, 'MATCH ()-[r]->() RETURN r');
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpRelationships('workspace').length)).toBe(1);
  const text = 'CREATE (a)-[r:KNOWS]->(b) RETURN r';
  await run(page, text);
  await expect(page.getByText('Updates: relationshipsCreated: 1', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Refresh endpoints' }).click();
  await expect(page.getByRole('button', { name: 'Refresh endpoints' })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpRelationships('workspace').length)).toBe(1);
  expect(await page.evaluate((statement) => window.__queryTestCalls.filter((call) => call.text === statement).length, text)).toBe(1);
});

test('disconnect during a pending statement clears the graph and never applies the late result', async ({ page }) => {
  await run(page, 'MATCH (n) RETURN n');
  await page.getByLabel('Cypher query').fill('CREATE (:SlowFixture)');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Running…', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await expect(page.getByText(/connection changed while a query was running/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(0);
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeDisabled();
  await expect(page.getByText(/previous query on .* completed successfully/)).toBeVisible();
  expect(await page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(0);
});

test('dragging pins only the moved node; Unpin is available for every node and releases the chosen node', async ({ page }) => {
  await run(page, 'MATCH (n) RETURN n');
  const canvas = page.getByTestId('workspace-canvas');
  await expect(canvas).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
  const before = await page.evaluate(() => window.__Nvl_dumpNodes('workspace'));
  const a = before.find((node) => node.id === 'node:a'), b = before.find((node) => node.id === 'node:b');
  const box = await canvas.boundingBox();
  if (!a || !b || !box) throw new Error('Missing graph positions');
  const calls = await page.evaluate(() => window.__queryTestCalls.length);
  const zoom = await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'));
  expect(before.every((node) => node.pinned !== true)).toBe(true);
  await page.mouse.move(box.x + a.clientPosition.x, box.y + a.clientPosition.y); await page.mouse.down();
  await page.mouse.move(box.x + a.clientPosition.x - 110, box.y + a.clientPosition.y - 50, { steps: 15 });
  await expect.poll(() => page.evaluate((b) => {
    const next = window.__Nvl_dumpNodes('workspace').find((node) => node.id === 'node:b');
    return next ? Math.hypot((next.x ?? 0) - (b.x ?? 0), (next.y ?? 0) - (b.y ?? 0)) : 0;
  }, b)).toBeGreaterThan(10);
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').filter((node) => node.pinned).map((node) => node.id))).toEqual(['node:a']);
  const pinned = await page.evaluate(() => window.__Nvl_dumpNodes('workspace').find((node) => node.id === 'node:a'));
  if (!pinned) throw new Error('Missing pinned node');
  await expect(canvas).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
  async function unpin(id: string) {
    const node = await page.evaluate((id) => window.__Nvl_dumpNodes('workspace').find((node) => node.id === id), id);
    if (!node) throw new Error('Missing menu target');
    await page.mouse.click(box!.x + node.clientPosition.x, box!.y + node.clientPosition.y, { button: 'right' });
    await expect(page.getByRole('menuitem', { name: 'Unpin', exact: true })).toBeEnabled();
    await page.screenshot({ path: test.info().outputPath(`unpin-${id.slice(5)}.png`) });
    await page.getByRole('menuitem', { name: 'Unpin', exact: true }).click();
    await expect(page.getByRole('menu')).toHaveCount(0);
  }
  // Releasing a node that is already free must leave the other node pinned.
  await unpin('node:b');
  await expect(canvas).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
  const stillPinned = await page.evaluate(() => window.__Nvl_dumpNodes('workspace').find((node) => node.id === 'node:a'));
  expect(stillPinned?.pinned).toBe(true);
  expect(stillPinned?.x).toBeCloseTo(pinned.x ?? NaN, 4);
  expect(stillPinned?.y).toBeCloseTo(pinned.y ?? NaN, 4);
  await unpin('node:a');
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').every((node) => node.pinned !== true))).toBe(true);
  await expect.poll(() => page.evaluate((pinned) => {
    const next = window.__Nvl_dumpNodes('workspace').find((node) => node.id === 'node:a');
    return next ? Math.hypot((next.x ?? 0) - (pinned.x ?? 0), (next.y ?? 0) - (pinned.y ?? 0)) : 0;
  }, pinned)).toBeGreaterThan(1);
  expect(await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'))).toBeCloseTo(zoom, 6);
  expect(await page.evaluate(() => window.__queryTestCalls.length)).toBe(calls);
});
