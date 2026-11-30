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

test('edits primitives and labels in a local draft, preserves native values, and refreshes metadata after Save', async ({ page }) => {
  await setup(page); await editNode(page);
  const inspector = panel(page);
  await expect(inspector.getByLabel('Value for exact', { exact: true })).toHaveValue('9223372036854775807');
  await expect(inspector.getByText('Point · Read only (preserved)', { exact: true })).toBeVisible();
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
    else await inspector.getByLabel(label, { exact: true }).fill(value);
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
    await inspector.getByLabel(`Value for ${key}`, { exact: true }).fill(entry.text);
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
  const inspector = panel(page), date = inspector.getByLabel('Value for date', { exact: true });
  await date.fill('2026-02-29'); await inspector.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(date).toBeFocused(); await expect(date).toBeInViewport();
  await expect(inspector.getByText('Enter a valid calendar date (check month, day and leap year).', { exact: true }).last()).toBeInViewport();
  expect(await page.evaluate(() => window.__editTest.calls.length)).toBe(0);
  await date.fill('2028-02-29');
  const datetime = inspector.getByLabel('Value for datetime', { exact: true });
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
