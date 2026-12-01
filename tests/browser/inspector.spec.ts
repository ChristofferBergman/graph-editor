import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const errors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => { const list: string[] = []; errors.set(page, list); page.on('pageerror', (error) => list.push(error.message)); });
test.afterEach(({ page }) => { expect(errors.get(page)).toEqual([]); });
const panel = (page: Page) => page.getByLabel('Inspector and appearance');
async function setup(page: Page, flags = '') {
  await page.goto(`/tests/browser/fixtures/query.html?edit${flags}`);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await page.getByLabel('Password').fill('fixture-only');
  await page.getByRole('dialog').getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await run(page);
}
async function run(page: Page) {
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeEnabled();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(2);
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}
async function point(page: Page, id: string) {
  const n = await page.evaluate((id) => window.__Nvl_dumpNodes('workspace').find((n) => n.id === `node:${id}`), id);
  const box = await page.getByTestId('workspace-canvas').boundingBox();
  if (!n || !box) throw new Error('Missing node');
  return { x: box.x + n.clientPosition.x, y: box.y + n.clientPosition.y };
}
async function select(page: Page, id: string) {
  // Discard-and-run closes the dirty dialog before the replacement query and
  // its new NVL instance are ready. Sample coordinates only from that instance.
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeEnabled();
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('aria-busy', 'false');
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const p = await point(page, id); await page.mouse.click(p.x, p.y);
}
async function editNode(page: Page) { await select(page, 'a'); await panel(page).getByRole('button', { name: 'Edit', exact: true }).click(); }
async function selectRelationship(page: Page, context = false) {
  const a = await point(page, 'a'), b = await point(page, 'b');
  await page.mouse.click((a.x + b.x) / 2, (a.y + b.y) / 2, { button: context ? 'right' : 'left' });
  await expect(panel(page).getByText('Relationship details')).toBeVisible();
}
async function chooseType(page: Page, key: string, type: string) {
  await panel(page).getByRole('combobox', { name: `Type for ${key}`, exact: true }).click();
  await page.getByRole('option', { name: type, exact: true }).click();
}
async function exactInput(page: Page, label: string) {
  const input = panel(page).getByLabel(label, { exact: true });
  const details = panel(page).locator('details.temporal-exact').filter({ has: page.getByLabel(label, { exact: true }) });
  if (await details.count() && await details.getAttribute('open') === null) await details.locator('summary').click();
  return input;
}

test('calendar and clock controls edit dates and times while preserving nanoseconds and supporting lists', async ({ page }) => {
  await setup(page); await editNode(page);
  const inspector = panel(page);
  await inspector.getByLabel('Date for datetime', { exact: true }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('dialog', { name: 'Choose Date' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('temporal-calendar.png') });
  await page.getByRole('gridcell', { name: /Choose Saturday, November 28th, 2026/ }).click();
  await inspector.getByLabel('Time for datetime', { exact: true }).fill('13:45:56');
  await inspector.getByRole('combobox', { name: 'UTC offset for datetime', exact: true }).click();
  await page.getByRole('dialog', { name: 'UTC offset for datetime', exact: true }).getByRole('combobox', { name: 'Search', exact: true }).fill('UTC+02:00');
  await page.getByRole('option', { name: 'UTC+02:00', exact: true }).click();
  await inspector.getByLabel('Time for datetime', { exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('temporal-clock.png') });
  // Scalar/list inputs share the same visual control implementation.
  await addList(page, 'dates', 'Date', ['2026-11-27']);
  await inspector.getByLabel('Date for Entry 1 for dates', { exact: true }).click();
  await page.getByRole('gridcell', { name: /Choose Sunday, November 29th, 2026/ }).click();
  await page.screenshot({ path: test.info().outputPath('temporal-pickers.png') });
  expect(await page.evaluate(() => window.__editTest.commits)).toBe(0);
  await inspector.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(inspector.getByText('Saved inspector changes.', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => {
    const p = window.__editTest.nodes.get('a')!.properties;
    return { datetime: String(p.datetime), dates: p.dates.map(String) };
  })).toEqual({ datetime: '2026-11-28T13:45:56.123456789+02:00', dates: ['2026-11-29'] });
  await run(page); await editNode(page);
  await expect(inspector.getByLabel('Time for datetime', { exact: true })).toHaveValue('13:45:56');
  await inspector.getByLabel('Time for datetime', { exact: true }).fill('');
  await inspector.getByLabel('Date for datetime', { exact: true }).click();
  await page.getByRole('gridcell', { name: /Choose Monday, November 30th, 2026/ }).click();
  const exact = inspector.locator('details.temporal-exact').filter({ has: page.getByLabel('Value for datetime', { exact: true }) });
  await exact.locator('summary').click();
  await inspector.getByRole('button', { name: 'Save', exact: true }).click();
  expect(await page.evaluate(() => window.__editTest.commits)).toBe(1);
  await expect(inspector.getByLabel('Value for datetime', { exact: true })).toBeFocused();
  await expect(inspector.getByLabel('Value for datetime', { exact: true })).toBeInViewport();
  await inspector.getByRole('button', { name: 'Cancel', exact: true }).click();
});

test('node Clone copies native labels/properties without relationships and Delete is red for both entity kinds', async ({ page }) => {
  await setup(page, '&types');
  const p = await point(page, 'a');
  await page.mouse.click(p.x, p.y, { button: 'right' });
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem')).toHaveText(['Expand', /Dismiss/, 'Unpin', 'Show all relationships', /Clone/, /Delete/]);
  const deletion = menu.getByRole('menuitem', { name: /^Delete/ });
  expect(await deletion.evaluate((element) => getComputedStyle(element).color)).toBe('rgb(187, 45, 0)');
  await page.screenshot({ path: test.info().outputPath('node-clone-menu.png') });
  await menu.getByRole('menuitem', { name: /^Clone/ }).click();
  await expect(page.getByText('Saved a cloned node without relationships.', { exact: true })).toBeVisible();
  await expect(panel(page).getByText('clone:1', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => {
    const db = window.__editTest, source = db.nodes.get('a')!, copy = db.nodes.get('clone:1')!;
    return { labels: copy.labels, keys: Object.keys(copy.properties), sourceKeys: Object.keys(source.properties), exact: String(copy.properties.exact),
      vectorLength: copy.properties.embedding.asTypedArray().length, uuid: String(copy.properties.uuid), bytes: Array.from(copy.properties.bytes),
      count: db.nodes.size, relationships: db.edges.size, params: db.calls[0]?.parameters };
  })).toMatchObject({ labels: ['Person'], exact: '9223372036854775807', vectorLength: 1536, uuid: '00112233-4455-6677-8899-aabbccddeeff', bytes: [1, -2], count: 4, relationships: 2, params: { from: 'a' } });
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpRelationships('workspace').length)).toBe(1);
  await expect(page.getByTestId('workspace-canvas')).toHaveAttribute('data-layout-state', 'settled', { timeout: 15000 });
  expect(await page.evaluate(() => window.__Nvl_dumpNodes('workspace').find((node) => node.id === 'node:clone:1')?.pinned)).not.toBe(true);
  await selectRelationship(page, true);
  await expect(page.getByRole('menuitem', { name: /^Clone/ })).toHaveCount(0);
  expect(await page.getByRole('menuitem', { name: /^Delete/ }).evaluate((element) => getComputedStyle(element).color)).toBe('rgb(187, 45, 0)');
});

test('clone protects dirty drafts and a rejected clone leaves the graph untouched', async ({ page }) => {
  await setup(page, '&editFail=constraint'); await editNode(page);
  await panel(page).getByLabel('Value for name', { exact: true }).fill('Unsaved');
  const p = await point(page, 'a');
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await page.getByRole('menuitem', { name: /^Clone/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await page.evaluate(() => window.__editTest.calls.length)).toBe(0);
  await page.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('constraint');
  expect(await page.evaluate(() => ({ nodes: window.__editTest.nodes.size, commits: window.__editTest.commits }))).toEqual({ nodes: 3, commits: 0 });
  expect(await page.evaluate(() => window.__Nvl_dumpNodes('workspace').length)).toBe(2);
});

for (const kind of ['node', 'relationship'] as const) test(`native UUIDs, UUID lists and bytes on a ${kind} validate and round trip without expanding vectors`, async ({ page }) => {
  await setup(page, '&types');
  if (kind === 'node') await select(page, 'a'); else await selectRelationship(page);
  const inspector = panel(page);
  const vector = inspector.getByText('Vector<FLOAT32> · 1536 elements', { exact: true });
  await expect(vector).toBeVisible();
  await vector.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath(`native-summary-${kind}.png`) });
  expect(await inspector.locator('.native-property').evaluateAll((spans) => Math.max(...spans.map((span) => span.textContent?.length ?? 0)))).toBeLessThan(450);
  const showFull = inspector.getByRole('button', { name: 'Show full value', exact: true });
  await showFull.focus(); await page.keyboard.press('Enter');
  await expect(inspector.getByText(JSON.stringify('abcdefghij'.repeat(1000)), { exact: true })).toBeVisible();
  await inspector.getByRole('button', { name: 'Show less', exact: true }).click();
  await inspector.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(inspector.getByText('Vector · Read only (preserved)', { exact: true })).toBeVisible();
  await expect(inspector.getByRole('button', { name: 'Remove future', exact: true })).toBeDisabled();
  await expect(inspector.getByText(/FutureType · requires Bolt 7.0/)).toBeVisible();
  const bytes = inspector.getByLabel('Value for bytes', { exact: true });
  await bytes.fill('0xz');
  await inspector.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(bytes).toBeFocused(); await expect(bytes).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath(`byte-validation-${kind}.png`) });
  expect(await page.evaluate(() => window.__editTest.calls.length)).toBe(0);
  await bytes.fill('00 7f 80 ff');
  const uuid = inspector.getByLabel('Value for uuid', { exact: true });
  await uuid.fill('invalid');
  await inspector.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(uuid).toBeFocused(); await expect(uuid).toBeInViewport();
  await uuid.fill('FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF');
  await inspector.getByLabel('Entry 1 for uuids', { exact: true }).fill('00112233-4455-6677-8899-aabbccddeeff');
  await addList(page, 'newUuidList', 'UUID', ['00000000-0000-0000-0000-000000000000']);
  // Keyboard selection of the new scalar type, without implicit String conversion.
  const picker = inspector.getByRole('combobox', { name: 'Type for uuidString', exact: true });
  await picker.focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('End'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('option', { name: 'UUID', exact: true })).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath(`native-type-picker-${kind}.png`) });
  await page.keyboard.press('Enter');
  await expect(picker).toContainText('UUID');
  await inspector.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(inspector.getByText('Saved inspector changes.', { exact: true })).toBeVisible();
  expect(await page.evaluate((kind) => {
    const entity = (kind === 'node' ? window.__editTest.nodes : window.__editTest.edges).get(kind === 'node' ? 'a' : 'r')!;
    const p = entity.properties;
    return { uuid: String(p.uuid), uuids: p.uuids.map(String), bytes: Array.from(p.bytes), embeddingType: p.embedding.getType(), embeddingLength: p.embedding.asTypedArray().length,
      patchKeys: Object.keys(window.__editTest.calls[1]!.parameters.patch as object).sort() };
  }, kind)).toEqual({ uuid: 'ffffffff-ffff-ffff-ffff-ffffffffffff', uuids: ['00112233-4455-6677-8899-aabbccddeeff'], bytes: [0, 127, -128, -1], embeddingType: 'FLOAT32', embeddingLength: 1536,
    patchKeys: ['bytes', 'newUuidList', 'uuid', 'uuidString', 'uuids'] });
  await run(page);
  if (kind === 'node') await editNode(page); else { await selectRelationship(page); await inspector.getByRole('button', { name: 'Edit', exact: true }).click(); }
  await expect(inspector.getByLabel('Value for uuid', { exact: true })).toHaveValue('ffffffff-ffff-ffff-ffff-ffffffffffff');
  await expect(inspector.getByLabel('Value for bytes', { exact: true })).toHaveValue('00 7f 80 ff');
  await expect(inspector.getByText('Vector<FLOAT32> · 1536 elements', { exact: true })).toBeVisible();
  await bytes.fill(''); await inspector.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(inspector.getByText('0 bytes (empty)', { exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath(`native-types-${kind}.png`) });
});

test('disables UUID scalar and list choices on unverified connections without blocking ordinary editing', async ({ page }) => {
  await setup(page); await editNode(page);
  await panel(page).getByRole('combobox', { name: 'Type for name', exact: true }).click();
  await expect(page.getByRole('option', { name: /^UUID/ })).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await panel(page).getByRole('combobox', { name: 'Element type for list', exact: true }).click();
  await expect(page.getByRole('option', { name: /^UUID/ })).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByRole('option', { name: 'Bytes', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await panel(page).getByLabel('Value for name', { exact: true }).fill('Still editable');
  await panel(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel(page).getByText('"Still editable"', { exact: true })).toBeVisible();
});

test('edits primitives and labels in a local draft, preserves native values, and refreshes metadata after Save', async ({ page }) => {
  await setup(page); await editNode(page);
  const inspector = panel(page);
  await expect(inspector.getByLabel('Value for exact', { exact: true })).toHaveValue('9223372036854775807');
  await expect(inspector.getByLabel('Value for bytes', { exact: true })).toHaveValue('01 fe');
  await inspector.getByLabel('Value for name', { exact: true }).fill('Alicia');
  await inspector.getByLabel('Value for exact', { exact: true }).fill('-9223372036854775808');
  await inspector.getByRole('checkbox', { name: 'Value for flag', exact: true }).check();
  await chooseType(page, 'zero', 'Float'); await inspector.getByLabel('Value for zero', { exact: true }).fill('1.25');
  await inspector.getByRole('button', { name: 'Remove blank', exact: true }).click();
  await inspector.getByRole('button', { name: 'Add property', exact: true }).click();
  await inspector.getByLabel(/Key for property/).fill('newKey'); await inspector.getByLabel('Value for newKey', { exact: true }).fill('');
  await inspector.getByRole('button', { name: 'Remove label Person', exact: true }).click();
  const addLabel = inspector.getByRole('combobox', { name: 'Add label', exact: true });
  await addLabel.click(); await page.getByPlaceholder('Find or enter add label').fill('New`Label'); await page.getByRole('option', { name: 'Use new name “New`Label”', exact: true }).click();
  expect(await page.evaluate(() => window.__editTest.commits)).toBe(0);
  await page.screenshot({ path: test.info().outputPath('inspector-draft.png') });
  await inspector.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(inspector.getByText('Saved inspector changes.', { exact: true })).toBeVisible();
  await expect(inspector.getByText('"Alicia"', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => {
    const n = window.__editTest.nodes.get('a')!;
    return { labels: n.labels, exact: String(n.properties.exact), flag: n.properties.flag, blank: Object.hasOwn(n.properties, 'blank'), newKey: n.properties.newKey, zero: n.properties.zero, date: String(n.properties.date), list: String(n.properties.list[0]) };
  })).toEqual({ labels: ['New`Label'], exact: '-9223372036854775808', flag: true, blank: false, newKey: '', zero: 1.25, date: '2026-11-27', list: '9223372036854775807' });
  await expect(page.getByLabel('Database catalog').getByRole('button', { name: 'New`Label', exact: true })).toBeVisible();
});

test('validates int64 overflow, retains failed drafts, and Cancel discards without writing', async ({ page }) => {
  await setup(page); await editNode(page);
  const input = panel(page).getByLabel('Value for exact', { exact: true });
  await input.fill('not an integer');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(panel(page).getByText('Enter a whole signed 64-bit integer.', { exact: true })).toBeInViewport();
  await input.fill('9223372036854775808');
  await panel(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(input).toBeFocused();
  await expect(input).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath('property-validation.png') });
  await expect(panel(page).getByText('Signed 64-bit integer must be between -9223372036854775808 and 9223372036854775807.', { exact: true }).last()).toBeInViewport();
  expect(await page.evaluate(() => window.__editTest.calls.length)).toBe(0);
  await panel(page).getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(panel(page).getByText('9223372036854775807', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.__editTest.commits)).toBe(0);
});

test('autocomplete uses prefix matching, preserves case, supports keyboard selection and Escape', async ({ page }) => {
  await setup(page); await editNode(page);
  const picker = panel(page).getByRole('combobox', { name: 'Add label', exact: true });
  await picker.click(); const search = page.getByPlaceholder('Find or enter add label'); await search.fill('pe');
  await expect(page.getByRole('option', { name: 'People', exact: true })).toBeVisible();
  await expect(page.getByRole('option', { name: 'OtherPerson', exact: true })).toHaveCount(0);
  await expect(page.getByRole('option', { name: 'Person', exact: true })).toHaveCount(0);
  await search.press('ArrowDown'); await search.press('Enter');
  await expect(panel(page).getByRole('button', { name: 'Remove label People', exact: true })).toBeVisible();
  await picker.click(); await search.fill('person'); await search.press('Enter');
  await expect(panel(page).getByRole('button', { name: 'Remove label person', exact: true })).toBeVisible();
  await picker.click(); await search.fill('OtherPerson'); await search.press('Enter');
  await expect(panel(page).getByRole('button', { name: 'Remove label OtherPerson', exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.__editTest.commits)).toBe(0);
  await picker.click(); await search.fill('Other'); await search.press('Escape');
  await expect(page.getByRole('option')).toHaveCount(0); await expect(panel(page).getByRole('form', { name: 'Entity draft' })).toBeVisible();
  await panel(page).getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await page.evaluate(() => window.__editTest.commits)).toBe(0);
});

test('dirty navigation offers Cancel, Discard and Save, including connection changes', async ({ page }) => {
  await setup(page); await editNode(page);
  await panel(page).getByLabel('Value for name', { exact: true }).fill('Draft');
  await select(page, 'b');
  await expect(page.getByRole('dialog')).toContainText('Unsaved inspector changes');
  await page.getByRole('button', { name: 'Cancel action', exact: true }).click();
  await expect(panel(page).getByLabel('Value for name', { exact: true })).toHaveValue('Draft');
  await page.evaluate(() => { window.__editTest.controls.queryDelay = 250; });
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await editNode(page); await panel(page).getByLabel('Value for name', { exact: true }).fill('Saved before disconnect');
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByText('Disconnected', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.__editTest.nodes.get('a')?.properties.name)).toBe('Saved before disconnect');
});

test('retypes the selected relationship, reconciles its identity, then deletes only that relationship', async ({ page }) => {
  await setup(page); await selectRelationship(page);
  await panel(page).getByRole('button', { name: 'Edit', exact: true }).click();
  await panel(page).getByRole('combobox', { name: 'Relationship type', exact: true }).click();
  await page.getByPlaceholder('Find or enter relationship type').fill('knows');
  await page.getByPlaceholder('Find or enter relationship type').press('Enter');
  expect(await page.evaluate(() => window.__editTest.commits)).toBe(0);
  await panel(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel(page).getByText('replacement:1', { exact: true })).toBeVisible();
  await expect(panel(page).getByText('Type: knows', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => {
    const r = window.__editTest.edges.get('replacement:1')!;
    return { from: r.startNodeElementId, to: r.endNodeElementId, date: String(r.properties.date), exact: String(r.properties.exact), old: window.__editTest.edges.has('r') };
  })).toEqual({ from: 'a', to: 'b', date: '2026-11-27', exact: '9223372036854775807', old: false });
  await expect(page.getByLabel('Database catalog').getByText('knows', { exact: true })).toBeVisible();
  await panel(page).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Both endpoint nodes will remain');
  await page.getByRole('button', { name: 'Delete relationship', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpRelationships('workspace').length)).toBe(0);
  expect(await page.evaluate(() => [...window.__editTest.nodes.keys()])).toEqual(['a', 'b', 'hidden']);
});

test('context deletion confirms the target and removes hidden incident edges while neighbors remain', async ({ page }) => {
  await setup(page); const a = await point(page, 'a');
  await page.mouse.click(a.x, a.y, { button: 'right' });
  await page.getByRole('menuitem', { name: /^Delete/ }).click();
  await expect(page.getByRole('dialog')).toContainText('including relationships outside this view');
  await page.getByRole('button', { name: 'Cancel deletion', exact: true }).click();
  expect(await page.evaluate(() => window.__editTest.commits)).toBe(0);
  await panel(page).getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Delete node', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__Nvl_dumpNodes('workspace').map((n) => n.id))).toEqual(['node:b']);
  expect(await page.evaluate(() => ({ nodes: [...window.__editTest.nodes.keys()], edges: window.__editTest.edges.size }))).toEqual({ nodes: ['b', 'hidden'], edges: 0 });
});

test('constraint failure preserves a dirty draft and reload explicitly discards it', async ({ page }) => {
  await setup(page, '&editFail=constraint'); await editNode(page);
  await panel(page).getByLabel('Value for name', { exact: true }).fill('Rejected');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('constraint');
  await page.getByRole('button', { name: 'Cancel action', exact: true }).click();
  await expect(panel(page).getByLabel('Value for name', { exact: true })).toHaveValue('Rejected');
  expect(await page.evaluate(() => window.__editTest.nodes.get('a')?.properties.name)).toBe('Alice');
  await panel(page).getByRole('button', { name: 'Reload entity and discard draft' }).click();
  await expect(panel(page).getByText('"Alice"', { exact: true })).toBeVisible();
});

test('pending saves disable competing actions and uncertain outcomes use reads before acknowledgement', async ({ page }) => {
  await setup(page, '&editFail=unknown&editSlow'); await editNode(page);
  await panel(page).getByLabel('Value for name', { exact: true }).fill('Committed');
  await panel(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Disconnect', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Running…', exact: true })).toBeDisabled();
  await expect(panel(page).getByRole('alert')).toContainText('uncertain');
  await expect(panel(page).getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await panel(page).getByRole('button', { name: 'Reload entity and discard draft' }).click();
  await expect(panel(page).getByText('"Committed"', { exact: true })).toBeVisible();
  await panel(page).getByRole('button', { name: 'I verified the database', exact: true }).click();
  expect(await page.evaluate(() => window.__editTest.commits)).toBe(1);
});

async function quickRename(page: Page) {
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const a = await point(page, 'a'), b = await point(page, 'b');
  await page.mouse.dblclick((a.x + b.x) / 2, (a.y + b.y) / 2);
  await expect(page.getByRole('dialog', { name: 'Rename relationship type', exact: true })).toBeVisible();
  const input = page.getByPlaceholder('Find or enter relationship type');
  await expect(input).toBeFocused(); return input;
}

test('relationship double-click opens a focused type editor; Enter accepts a suggestion or a new name and commits once', async ({ page }) => {
  await setup(page);
  const zoom = await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'));
  const input = await quickRename(page);
  await expect(input).toHaveValue('KNOWS');
  await input.fill('kn');
  await expect(page.getByRole('option', { name: 'KNOWS', exact: true })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Knows', exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('relationship-type-editor.png') });
  await input.press('ArrowDown'); await input.press('ArrowDown'); await input.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(panel(page).getByText('Type: Knows', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.__editTest.commits)).toBe(1);
  expect(await page.evaluate(() => window.__editTest.edges.get('replacement:1')?.properties.exact.toString())).toBe('9223372036854775807');
  expect(await page.evaluate(() => window.__Nvl_getZoomLevel('workspace'))).toBeCloseTo(zoom, 6);
  const second = await quickRename(page); await second.fill('Fresh`Type'); await second.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(panel(page).getByText('Type: Fresh`Type', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => ({ commits: window.__editTest.commits, edges: window.__editTest.edges.size, id: window.__editTest.edges.get('replacement:2')?.elementId }))).toEqual({ commits: 2, edges: 2, id: 'replacement:2' });
});

test('quick type editing cancels with Escape and saves the entered text through the explicit button too', async ({ page }) => {
  await setup(page);
  let input = await quickRename(page); await input.fill('Abandoned'); await input.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0); expect(await page.evaluate(() => window.__editTest.commits)).toBe(0);
  input = await quickRename(page); await input.fill('ButtonType');
  await page.getByRole('button', { name: 'Save type', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(panel(page).getByText('Type: ButtonType', { exact: true })).toBeVisible();
});

test('a failed quick rename shows its error in the dialog and retains the entered type', async ({ page }) => {
  await setup(page, '&editFail=constraint');
  const input = await quickRename(page); await input.fill('RejectedType'); await input.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Rename relationship type', exact: true });
  await expect(dialog.getByRole('alert')).toContainText('constraint');
  await expect(dialog.getByRole('combobox', { name: 'Relationship type', exact: true })).toContainText('RejectedType');
  expect(await page.evaluate(() => ({ old: window.__editTest.edges.has('r'), commits: window.__editTest.commits }))).toEqual({ old: true, commits: 0 });
  await dialog.getByRole('button', { name: 'Cancel rename', exact: true }).click();
});

async function addList(page: Page, key: string, type: string, values: string[]) {
  const inspector = panel(page);
  await inspector.getByRole('button', { name: 'Add property', exact: true }).click();
  await inspector.getByLabel(/Key for property/).last().fill(key);
  await chooseType(page, key, 'List');
  await inspector.getByRole('combobox', { name: `Element type for ${key}`, exact: true }).click();
  await page.getByRole('option', { name: type, exact: true }).click();
  if (!values.length) await inspector.getByRole('button', { name: `Remove entry 1 from ${key}`, exact: true }).click();
  for (const [i, value] of values.entries()) {
    if (i) await inspector.getByRole('button', { name: `Add entry to ${key}`, exact: true }).click();
    const label = `Entry ${i + 1} for ${key}`;
    if (type === 'Boolean') await inspector.getByRole('checkbox', { name: label, exact: true }).setChecked(value === 'true');
    else await (await exactInput(page, label)).fill(value);
  }
}

for (const kind of ['node', 'relationship'] as const) test(`primitive lists on a ${kind} survive Save and a query reload; a scalar edit sends no lists`, async ({ page }) => {
  await setup(page);
  if (kind === 'node') await editNode(page);
  else { await selectRelationship(page); await panel(page).getByRole('button', { name: 'Edit', exact: true }).click(); }
  await addList(page, 'strings', 'String', ['', 'null', '[1, 2]']);
  await addList(page, 'flags', 'Boolean', ['true', 'false']);
  await addList(page, 'integers', 'Integer', ['-9223372036854775808', '9223372036854775807']);
  await addList(page, 'floats', 'Float', ['1', '0', '1.25']);
  await addList(page, 'empty', 'Integer', []);
  expect(await page.evaluate(() => window.__editTest.commits)).toBe(0);
  await page.screenshot({ path: test.info().outputPath(`${kind}-list-draft.png`) });
  await panel(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel(page).getByText('Saved inspector changes.', { exact: true })).toBeVisible();
  expect(await page.evaluate((kind) => {
    const entity = kind === 'node' ? window.__editTest.nodes.get('a')! : window.__editTest.edges.get('r')!;
    const p = entity.properties;
    return { strings: p.strings, flags: p.flags, integers: p.integers.map(String), integerTypes: p.integers.map((v: unknown) => typeof v), floats: p.floats, floatTypes: p.floats.map((v: unknown) => typeof v), empty: p.empty };
  }, kind)).toEqual({ strings: ['', 'null', '[1, 2]'], flags: [true, false], integers: ['-9223372036854775808', '9223372036854775807'], integerTypes: ['object', 'object'], floats: [1, 0, 1.25], floatTypes: ['number', 'number', 'number'], empty: [] });
  await run(page);
  if (kind === 'node') await editNode(page);
  else { await selectRelationship(page); await panel(page).getByRole('button', { name: 'Edit', exact: true }).click(); }
  await expect(panel(page).getByLabel('Entry 1 for integers', { exact: true })).toHaveValue('-9223372036854775808');
  await expect(panel(page).getByRole('combobox', { name: 'Element type for floats', exact: true })).toContainText('Float');
  await expect(panel(page).getByRole('list', { name: 'Entries for empty', exact: true }).getByRole('listitem')).toHaveCount(0);
  await panel(page).getByRole('combobox', { name: 'Element type for empty', exact: true }).click();
  await page.getByRole('option', { name: 'Integer', exact: true }).click();
  await expect(panel(page).getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await panel(page).getByLabel('Value for name', { exact: true }).fill('Only a scalar');
  await panel(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel(page).getByText('Saved inspector changes.', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.__editTest.calls.at(-1)?.parameters.patch)).toEqual({ name: 'Only a scalar' });
});

test('list validation is visible and focused; reordering, removal and Cancel keep the draft local', async ({ page }) => {
  await setup(page); await editNode(page);
  const inspector = panel(page);
  await inspector.getByRole('button', { name: 'Add entry to list', exact: true }).click();
  const second = inspector.getByLabel('Entry 2 for list', { exact: true });
  await expect(second).toBeFocused(); await second.fill('not an integer');
  await inspector.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(second).toBeFocused(); await expect(second).toBeInViewport();
  await expect(inspector.getByText('Enter a whole signed 64-bit integer.', { exact: true })).toBeInViewport();
  expect(await page.evaluate(() => window.__editTest.calls.length)).toBe(0);
  await page.screenshot({ path: test.info().outputPath('list-validation.png') });
  await second.fill('-9223372036854775808');
  await inspector.getByRole('button', { name: 'Move entry 2 up in list', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(inspector.getByLabel('Entry 1 for list', { exact: true })).toHaveValue('-9223372036854775808');
  await inspector.getByRole('button', { name: 'Move entry 1 down in list', exact: true }).click();
  await inspector.getByRole('button', { name: 'Remove entry 1 from list', exact: true }).click();
  await inspector.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(inspector.getByText('Saved inspector changes.', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.__editTest.nodes.get('a')!.properties.list.map(String))).toEqual(['-9223372036854775808']);
  await inspector.getByRole('button', { name: 'Edit', exact: true }).click();
  await inspector.getByRole('button', { name: 'Remove entry 1 from list', exact: true }).click();
  await inspector.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await page.evaluate(() => window.__editTest.commits)).toBe(1);
  expect(await page.evaluate(() => window.__editTest.nodes.get('a')!.properties.list.length)).toBe(1);
});

const temporalCases = [
  { type: 'Date', label: 'Date', text: '2028-02-29', expected: '2028-02-29' },
  { type: 'LocalTime', label: 'LocalTime (no zone)', text: '23:59:59.000000015', expected: '23:59:59.000000015' },
  { type: 'Time', label: 'Time (zoned)', text: '12:34:56.999999999-03:30', expected: '12:34:56.999999999-03:30' },
  { type: 'LocalDateTime', label: 'LocalDateTime (no zone)', text: '2028-02-29T01:02:03.123456789', expected: '2028-02-29T01:02:03.123456789' },
  { type: 'DateTime', label: 'DateTime (zoned)', text: '2026-10-25T02:30:00.000000015+01:00[Europe/Stockholm]', expected: '2026-10-25T02:30:00.000000015+01:00[Europe/Stockholm]' },
  { type: 'Duration', label: 'Duration', text: '-P1M2DT0.000000015S', expected: 'P-1M-2DT-0.000000015S' },
];
for (const kind of ['node', 'relationship'] as const) test(`temporal scalars and lists round-trip on a ${kind} with nanoseconds, offsets and zones intact`, async ({ page }) => {
  await setup(page);
  const inspector = panel(page);
  if (kind === 'node') await editNode(page);
  else { await selectRelationship(page); await inspector.getByRole('button', { name: 'Edit', exact: true }).click(); }
  for (const entry of temporalCases) {
    const key = `temporal${entry.type}`;
    await inspector.getByRole('button', { name: 'Add property', exact: true }).click();
    await inspector.getByLabel(/Key for property/).last().fill(key);
    await chooseType(page, key, entry.label);
    await (await exactInput(page, `Value for ${key}`)).fill(entry.text);
    await addList(page, `${key}List`, entry.label, [entry.text, entry.text]);
  }
  expect(await inspector.getByRole('form', { name: 'Entity draft' }).evaluate((form) => form.scrollWidth <= form.clientWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath(`${kind}-temporal-draft.png`) });
  expect(await page.evaluate(() => window.__editTest.commits)).toBe(0);
  await inspector.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(inspector.getByText('Saved inspector changes.', { exact: true })).toBeVisible();
  expect(await page.evaluate(({ kind, types }) => {
    const properties = (kind === 'node' ? window.__editTest.nodes.get('a')! : window.__editTest.edges.get('r')!).properties;
    return types.map((type) => ({ scalar: String(properties[`temporal${type}`]), list: properties[`temporal${type}List`].map(String) }));
  }, { kind, types: temporalCases.map((entry) => entry.type) })).toEqual(temporalCases.map((entry) => ({ scalar: entry.expected, list: [entry.expected, entry.expected] })));
  await run(page);
  if (kind === 'node') await editNode(page);
  else { await selectRelationship(page); await inspector.getByRole('button', { name: 'Edit', exact: true }).click(); }
  for (const entry of temporalCases) {
    await expect(inspector.getByLabel(`Value for temporal${entry.type}`, { exact: true })).toHaveValue(entry.expected);
    await expect(inspector.getByLabel(`Entry 1 for temporal${entry.type}List`, { exact: true })).toHaveValue(entry.expected);
  }
  await inspector.getByLabel('Value for name', { exact: true }).fill('Temporal values unchanged');
  await inspector.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(inspector.getByText('Saved inspector changes.', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.__editTest.calls.at(-1)?.parameters.patch)).toEqual({ name: 'Temporal values unchanged' });
});

test('temporal errors focus visible fields, retain failed drafts and honor Cancel without a write', async ({ page }) => {
  await setup(page); await editNode(page);
  const inspector = panel(page), date = await exactInput(page, 'Value for date');
  await date.fill('2026-02-29'); await inspector.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(date).toBeFocused(); await expect(date).toBeInViewport();
  await expect(inspector.getByText('Enter a valid calendar date (check month, day and leap year).', { exact: true }).last()).toBeInViewport();
  expect(await page.evaluate(() => window.__editTest.calls.length)).toBe(0);
  await date.fill('2028-02-29');
  const datetime = await exactInput(page, 'Value for datetime');
  await datetime.fill('2026-03-29T02:30:00.000000015+01:00[Europe/Stockholm]');
  await inspector.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(datetime).toBeFocused(); await expect(datetime).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath('temporal-validation.png') });
  await datetime.fill('2026-10-25T02:30:00.000000015+01:00[Europe/Stockholm]');
  await page.evaluate(() => { window.__editTest.controls.failure = 'constraint'; });
  await inspector.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(inspector.getByRole('alert')).toContainText('constraint');
  await expect(datetime).toHaveValue('2026-10-25T02:30:00.000000015+01:00[Europe/Stockholm]');
  expect(await page.evaluate(() => window.__editTest.commits)).toBe(0);
  await inspector.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await page.evaluate(() => String(window.__editTest.nodes.get('a')!.properties.date))).toBe('2026-11-27');
});

const pointCases = [
  { key: 'cartesian2D', label: 'Point: Cartesian 2D', crs: 'cartesian', srid: 7203, axes: ['X', 'Y'], coordinates: ['12.123456789012345', '-55.5'] },
  { key: 'cartesian3D', label: 'Point: Cartesian 3D', crs: 'cartesian-3d', srid: 9157, axes: ['X', 'Y', 'Z'], coordinates: ['12.123456789012345', '-55.5', '100.25'] },
  { key: 'geographic2D', label: 'Point: WGS-84 2D', crs: 'wgs-84', srid: 4326, axes: ['Longitude (degrees)', 'Latitude (degrees)'], coordinates: ['12.123456789012345', '-55.5'] },
  { key: 'geographic3D', label: 'Point: WGS-84 3D', crs: 'wgs-84-3d', srid: 4979, axes: ['Longitude (degrees)', 'Latitude (degrees)', 'Height (meters)'], coordinates: ['12.123456789012345', '-55.5', '100.25'] },
];
async function addPoint(page: Page, entry: typeof pointCases[number], list: boolean) {
  const inspector = panel(page), key = entry.key + (list ? 'List' : '');
  await inspector.getByRole('button', { name: 'Add property', exact: true }).click();
  await inspector.getByLabel(/Key for property/).last().fill(key); await chooseType(page, key, list ? 'List' : entry.label);
  if (list) {
    await inspector.getByRole('combobox', { name: `Element type for ${key}`, exact: true }).click();
    await page.getByRole('option', { name: entry.label, exact: true }).click();
  }
  for (let i = 0; i < (list ? 2 : 1); i++) {
    if (i) await inspector.getByRole('button', { name: `Add entry to ${key}`, exact: true }).click();
    const group = inspector.getByRole('group', { name: list ? `Entry ${i + 1} for ${key}` : `Value for ${key}`, exact: true });
    await expect(group.getByText(`CRS: ${entry.crs} · SRID ${entry.srid} · ${entry.axes.length}D`, { exact: true })).toBeVisible();
    for (const [j, axis] of entry.axes.entries()) await group.getByLabel(axis, { exact: true }).fill(entry.coordinates[j]!);
  }
}
for (const kind of ['node', 'relationship'] as const) test(`point scalars and lists on a ${kind} preserve CRS, dimensions and coordinates through a query reload`, async ({ page }) => {
  await setup(page); const inspector = panel(page);
  if (kind === 'node') await editNode(page);
  else { await selectRelationship(page); await inspector.getByRole('button', { name: 'Edit', exact: true }).click(); }
  for (const entry of pointCases) { await addPoint(page, entry, false); await addPoint(page, entry, true); }
  expect(await inspector.getByRole('form', { name: 'Entity draft' }).evaluate((form) => form.scrollWidth <= form.clientWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath(`${kind}-point-draft.png`) });
  expect(await page.evaluate(() => window.__editTest.commits)).toBe(0);
  await inspector.getByRole('button', { name: 'Save', exact: true }).click(); await expect(inspector.getByText('Saved inspector changes.', { exact: true })).toBeVisible();
  expect(await page.evaluate(({ kind, keys }) => {
    const p = (kind === 'node' ? window.__editTest.nodes.get('a')! : window.__editTest.edges.get('r')!).properties;
    const point = (v: { srid: unknown; x: number; y: number; z?: number }) => ({ srid: String(v.srid), coordinates: [v.x, v.y, ...(v.z === undefined ? [] : [v.z])] });
    return keys.map((key) => ({ scalar: point(p[key]), list: p[`${key}List`].map(point) }));
  }, { kind, keys: pointCases.map((entry) => entry.key) })).toEqual(pointCases.map((entry) => {
    const value = { srid: String(entry.srid), coordinates: entry.coordinates.map(Number) }; return { scalar: value, list: [value, value] };
  }));
  await run(page);
  if (kind === 'node') await editNode(page);
  else { await selectRelationship(page); await inspector.getByRole('button', { name: 'Edit', exact: true }).click(); }
  for (const entry of pointCases) for (const [j, axis] of entry.axes.entries()) {
    // Coordinates are native doubles; rereads use their shortest round-trip decimal.
    const canonical = String(Number(entry.coordinates[j]!));
    await expect(inspector.getByRole('group', { name: `Value for ${entry.key}`, exact: true }).getByLabel(axis, { exact: true })).toHaveValue(canonical);
    await expect(inspector.getByRole('group', { name: `Entry 1 for ${entry.key}List`, exact: true }).getByLabel(axis, { exact: true })).toHaveValue(canonical);
  }
  await inspector.getByLabel('Value for name', { exact: true }).fill('Point values unchanged');
  await inspector.getByRole('button', { name: 'Save', exact: true }).click(); await expect(inspector.getByText('Saved inspector changes.', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.__editTest.calls.at(-1)?.parameters.patch)).toEqual({ name: 'Point values unchanged' });
});

test('point coordinate errors are visible and focused; a failed save retains the draft and Cancel restores committed data', async ({ page }) => {
  await setup(page); await editNode(page); const inspector = panel(page);
  const group = inspector.getByRole('group', { name: 'Value for point', exact: true }), latitude = group.getByLabel('Latitude (degrees)', { exact: true });
  await latitude.fill('91'); await inspector.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(latitude).toBeFocused(); await expect(latitude).toBeInViewport();
  await expect(group.getByText('Latitude must be between -90 and 90 degrees.', { exact: true })).toBeInViewport();
  expect(await page.evaluate(() => window.__editTest.calls.length)).toBe(0);
  await page.screenshot({ path: test.info().outputPath('point-validation.png') });
  await latitude.fill('60.12345678901234'); await page.evaluate(() => { window.__editTest.controls.failure = 'constraint'; });
  await inspector.getByRole('button', { name: 'Save', exact: true }).click(); await expect(inspector.getByRole('alert')).toContainText('constraint');
  await expect(latitude).toHaveValue('60.12345678901234'); expect(await page.evaluate(() => window.__editTest.commits)).toBe(0);
  await inspector.getByRole('button', { name: 'Cancel', exact: true }).click(); expect(await page.evaluate(() => window.__editTest.nodes.get('a')!.properties.point.y)).toBe(55.5);
});

test('dragging a node changes its NVL position without changing its stored point or issuing a mutation', async ({ page }) => {
  await setup(page);
  const before = await page.evaluate(() => {
    const p = window.__editTest.nodes.get('a')!.properties.point, node = window.__Nvl_dumpNodes('workspace').find((n) => n.id === 'node:a')!;
    return { point: { srid: String(p.srid), x: p.x, y: p.y, z: p.z }, x: node.x ?? 0, y: node.y ?? 0 };
  });
  const a = await point(page, 'a'); await page.mouse.move(a.x, a.y); await page.mouse.down();
  await page.mouse.move(a.x - 100, a.y - 50, { steps: 15 }); await page.mouse.up();
  await expect.poll(() => page.evaluate((before) => {
    const n = window.__Nvl_dumpNodes('workspace').find((n) => n.id === 'node:a')!;
    return Math.hypot((n.x ?? 0) - before.x, (n.y ?? 0) - before.y);
  }, before)).toBeGreaterThan(30);
  expect(await page.evaluate(() => {
    const p = window.__editTest.nodes.get('a')!.properties.point; return { srid: String(p.srid), x: p.x, y: p.y, z: p.z };
  })).toEqual(before.point);
  expect(await page.evaluate(() => window.__editTest.calls.length)).toBe(0);
});
