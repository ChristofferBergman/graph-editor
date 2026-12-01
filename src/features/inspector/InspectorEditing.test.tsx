// @vitest-environment jsdom
import { useSyncExternalStore } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NeedleThemeProvider } from '@neo4j-ndl/react/theme';
import { Inspector } from './Inspector';
import { InspectorDialogs } from './InspectorDialogs';
import { ConnectionService } from '../../neo4j/ConnectionService';
import { QueryWorkspace } from '../../state/QueryWorkspace';
import { Catalog } from '../../state/Catalog';
import { fixtureConnection } from '../../../tests/queryFixtures';
import { entityFixture } from '../../../tests/entityFixtures';
import { NamePicker } from './NamePicker';

afterEach(cleanup);
async function setup(extended = false) {
  const db = entityFixture(extended), service = new ConnectionService(() => db.driver);
  await service.connect(fixtureConnection);
  const queries = new QueryWorkspace(service), catalog = new Catalog(service);
  await queries.run(service.getSnapshot().scope!, 'MATCH (n) RETURN n', '{}', { nodes: 100, relationships: 100 });
  queries.select({ kind: 'node', elementId: 'a' });
  function View() {
    const workspace = useSyncExternalStore(queries.subscribe, queries.getSnapshot);
    const state = useSyncExternalStore(queries.inspector.subscribe, queries.inspector.getSnapshot);
    return <NeedleThemeProvider theme="light"><Inspector workspace={workspace} state={state} controller={queries.inspector} catalog={catalog.getSnapshot()} busy={false} onExpand={() => {}} onDismiss={queries.dismiss} /><InspectorDialogs state={state} controller={queries.inspector} /></NeedleThemeProvider>;
  }
  render(<View />);
  return { db, queries };
}
it('keeps text edits local, Cancel restores canonical values, and Save submits the changed field only', async () => {
  const { db } = await setup();
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  fireEvent.change(screen.getByLabelText('Value for name'), { target: { value: 'Discard me' } });
  expect(db.calls).toHaveLength(0); expect(screen.getByLabelText<HTMLTextAreaElement>('Value for bytes').value).toBe('01 fe');
  expect(screen.getByLabelText<HTMLInputElement>('Value for date').value).toBe('2026-11-27');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByText('"Alice"')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  fireEvent.change(screen.getByLabelText('Value for name'), { target: { value: 'Saved' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('Saved inspector changes.');
  expect(db.calls[1]?.parameters.patch).toEqual({ name: 'Saved' }); expect(db.nodes.get('a')?.properties.date).toBeDefined();
});
it('marks byte properties for explicit removal and restores them without changing the value', async () => {
  await setup(); fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove bytes' }));
  expect(screen.getByRole('button', { name: 'Restore bytes' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Restore bytes' }));
  expect(screen.getByLabelText<HTMLTextAreaElement>('Value for bytes').value).toBe('01 fe');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save' }).disabled).toBe(true);
});
it('validates byte and UUID inputs locally, focuses errors, and preserves opaque/vector values', async () => {
  const { db } = await setup(true);
  expect(screen.getByText('Vector<FLOAT32> · 1536 elements')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  expect(screen.getByText('Vector · Read only (preserved)')).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Remove future' }).disabled).toBe(true);
  const bytes = screen.getByLabelText<HTMLTextAreaElement>('Value for bytes');
  fireEvent.change(bytes, { target: { value: 'f' } });
  expect(bytes.getAttribute('aria-invalid')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(document.activeElement).toBe(bytes));
  expect(db.calls).toHaveLength(0);
  fireEvent.change(bytes, { target: { value: '80 ff' } });
  const uuid = screen.getByLabelText('Value for uuid');
  fireEvent.change(uuid, { target: { value: 'not a uuid' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(document.activeElement).toBe(uuid));
  expect(db.calls).toHaveLength(0);
  fireEvent.change(uuid, { target: { value: 'ffffffff-ffff-ffff-ffff-ffffffffffff' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('Saved inspector changes.');
  expect(Object.keys(db.calls[1]!.parameters.patch as object).sort()).toEqual(['bytes', 'uuid']);
});
it('keeps the target intact until deletion confirmation and cancels without a mutation', async () => {
  const { db } = await setup(); fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  expect(screen.getByRole('dialog').textContent).toContain('Neighboring nodes will remain');
  expect(db.calls).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel deletion' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull()); expect(db.nodes.has('a')).toBe(true);
});

it('marks invalid integers beside their input and focuses the invalid value on Save', async () => {
  const { db } = await setup(); fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  const input = screen.getByLabelText<HTMLInputElement>('Value for exact');
  fireEvent.change(input, { target: { value: 'not a number' } });
  expect(input.getAttribute('aria-invalid')).toBe('true');
  expect(document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent).toContain('whole signed 64-bit');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(document.activeElement).toBe(input)); expect(db.calls).toHaveLength(0);
  fireEvent.change(input, { target: { value: '123' } });
  expect(input.getAttribute('aria-invalid')).not.toBe('true');
});

it('accepts a typed name on Enter while ignoring composition and repeated Enter events', async () => {
  const pick = vi.fn();
  render(<NeedleThemeProvider theme="light"><NamePicker label="Add label" names={['Existing']} disabled={false} onPick={pick} /></NeedleThemeProvider>);
  fireEvent.click(screen.getByRole('combobox', { name: 'Add label' }));
  const input = await screen.findByPlaceholderText('Find or enter add label');
  fireEvent.change(input, { target: { value: 'New name' } });
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
  fireEvent.keyDown(input, { key: 'Enter', repeat: true });
  expect(pick).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: 'Enter' }); expect(pick).toHaveBeenCalledExactlyOnceWith('New name');
});

it('edits, reorders and removes integer entries locally, focuses invalid entries, and saves only the list delta', async () => {
  const { db } = await setup(); fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  expect(screen.getByLabelText<HTMLInputElement>('Entry 1 for list').value).toBe('9223372036854775807');
  fireEvent.click(screen.getByRole('button', { name: 'Add entry to list' }));
  const second = screen.getByLabelText<HTMLInputElement>('Entry 2 for list');
  expect(document.activeElement).toBe(second);
  fireEvent.change(second, { target: { value: 'text' } });
  expect(second.getAttribute('aria-invalid')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(document.activeElement).toBe(second)); expect(db.calls).toHaveLength(0);
  fireEvent.change(second, { target: { value: '-9223372036854775808' } });
  fireEvent.click(screen.getByRole('button', { name: 'Move entry 2 up in list' }));
  expect(screen.getByLabelText<HTMLInputElement>('Entry 1 for list').value).toBe('-9223372036854775808');
  fireEvent.click(screen.getByRole('button', { name: 'Move entry 1 down in list' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove entry 1 from list' }));
  expect(db.commits).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'Save' })); await screen.findByText('Saved inspector changes.');
  expect(Object.keys(db.calls[1]!.parameters.patch as object)).toEqual(['list']);
  expect(db.nodes.get('a')!.properties.list.map(String)).toEqual(['-9223372036854775808']);
});

it('saves an empty list without removing the property; Cancel discards list removal', async () => {
  const { db } = await setup(); fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove entry 1 from list' }));
  expect(screen.getByText(/Empty list \[\]/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Save' })); await screen.findByText('Saved inspector changes.');
  expect(db.nodes.get('a')!.properties.list).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove list' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(db.commits).toBe(1); expect(db.nodes.get('a')!.properties.list).toEqual([]);
});

it('treats the element type of an existing empty list as a local choice until an entry is added', async () => {
  const { db } = await setup();
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove entry 1 from list' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' })); await screen.findByText('Saved inspector changes.');
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  fireEvent.click(screen.getByRole('combobox', { name: 'Element type for list' }));
  fireEvent.click(await screen.findByRole('option', { name: 'Integer' }));
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save' }).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Add entry to list' }));
  fireEvent.change(screen.getByLabelText('Entry 1 for list'), { target: { value: '42' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' })); await screen.findByText('Saved inspector changes.');
  expect(db.nodes.get('a')!.properties.list.map(String)).toEqual(['42']); expect(db.commits).toBe(2);
});

it('validates dates inline and retains DateTime nanoseconds and offset in the local draft', async () => {
  const { db } = await setup(); fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  const date = screen.getByLabelText<HTMLInputElement>('Value for date');
  fireEvent.change(date, { target: { value: '2026-02-29' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(document.activeElement).toBe(date)); expect(date.getAttribute('aria-invalid')).toBe('true'); expect(db.calls).toHaveLength(0);
  fireEvent.change(date, { target: { value: '2028-02-29' } });
  fireEvent.change(screen.getByLabelText('Value for datetime'), { target: { value: '2026-10-25T02:30:00.000000015+01:00[Europe/Stockholm]' } });
  expect(db.commits).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'Save' })); await screen.findByText('Saved inspector changes.');
  expect(String(db.nodes.get('a')!.properties.datetime.nanosecond)).toBe('15');
  expect(db.nodes.get('a')!.properties.datetime.timeZoneId).toBe('Europe/Stockholm');
  expect(Object.keys(db.calls[1]!.parameters.patch as object)).toEqual(['date', 'datetime']);
});

it('changes list element types to temporal types and keeps invalid entries local until corrected', async () => {
  const { db } = await setup(); fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  fireEvent.click(screen.getByRole('combobox', { name: 'Element type for list' }));
  fireEvent.click(await screen.findByRole('option', { name: 'LocalTime (no zone)' }));
  const entry = screen.getByLabelText<HTMLInputElement>('Entry 1 for list');
  expect(entry.getAttribute('aria-invalid')).toBe('true');
  fireEvent.change(entry, { target: { value: '12:30:00.000000015' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add entry to list' }));
  fireEvent.change(screen.getByLabelText('Entry 2 for list'), { target: { value: '23:59:59.999999999' } });
  fireEvent.click(screen.getByRole('button', { name: 'Move entry 2 up in list' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' })); await screen.findByText('Saved inspector changes.');
  expect(db.nodes.get('a')!.properties.list.map((v: { nanosecond: unknown }) => String(v.nanosecond))).toEqual(['999999999', '15']);
});

it('labels geographic axes, focuses invalid latitude and saves only the corrected point', async () => {
  const { db } = await setup(); fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  const group = within(screen.getByRole('group', { name: 'Value for point' }));
  expect(group.getByText('CRS: wgs-84 · SRID 4326 · 2D')).toBeTruthy();
  const latitude = group.getByLabelText<HTMLInputElement>('Latitude (degrees)');
  expect(group.getByLabelText<HTMLInputElement>('Longitude (degrees)').value).toBe('12.5');
  fireEvent.change(latitude, { target: { value: '91' } }); fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(document.activeElement).toBe(latitude)); expect(db.calls).toHaveLength(0);
  fireEvent.change(latitude, { target: { value: '60.12345678901234' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' })); await screen.findByText('Saved inspector changes.');
  expect(Object.keys(db.calls[1]!.parameters.patch as object)).toEqual(['point']);
  expect(db.nodes.get('a')!.properties.point.y).toBe(60.12345678901234);
});

it('adds/reorders point list entries and distinguishes an empty point list from a removed property', async () => {
  const { db } = await setup(); fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  fireEvent.click(screen.getByRole('combobox', { name: 'Element type for list' }));
  fireEvent.click(await screen.findByRole('option', { name: 'Point: Cartesian 3D' }));
  const first = within(screen.getByRole('group', { name: 'Entry 1 for list' }));
  for (const label of ['X', 'Y', 'Z']) fireEvent.change(first.getByLabelText(label), { target: { value: '1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add entry to list' }));
  const second = within(screen.getByRole('group', { name: 'Entry 2 for list' })); expect(document.activeElement).toBe(second.getByLabelText('X'));
  for (const label of ['X', 'Y', 'Z']) fireEvent.change(second.getByLabelText(label), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Move entry 2 up in list' }));
  expect(within(screen.getByRole('group', { name: 'Entry 1 for list' })).getByLabelText<HTMLInputElement>('Z').value).toBe('2');
  fireEvent.click(screen.getByRole('button', { name: 'Save' })); await screen.findByText('Saved inspector changes.');
  expect(db.nodes.get('a')!.properties.list.map((point: { z: number }) => point.z)).toEqual([2, 1]);
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove entry 2 from list' })); fireEvent.click(screen.getByRole('button', { name: 'Remove entry 1 from list' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' })); await screen.findByText('Saved inspector changes.');
  expect(db.nodes.get('a')!.properties.list).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'Edit' })); fireEvent.click(screen.getByRole('button', { name: 'Remove list' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); expect(db.nodes.get('a')!.properties.list).toEqual([]); expect(db.commits).toBe(2);
});
