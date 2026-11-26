import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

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

test('shows scalar, empty and write-only outcomes as successful and clears the graph', async ({ page }) => {
  await run(page, 'MATCH (n) RETURN n');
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
