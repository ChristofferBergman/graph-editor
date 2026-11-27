// @vitest-environment jsdom
import { useSyncExternalStore } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
async function setup() {
  const db = entityFixture(), service = new ConnectionService(() => db.driver);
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
  expect(db.calls).toHaveLength(0); expect(screen.getByText('Date · Read only (preserved)')).toBeTruthy();
  expect(screen.queryByLabelText('Value for date')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByText('"Alice"')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  fireEvent.change(screen.getByLabelText('Value for name'), { target: { value: 'Saved' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('Saved inspector changes.');
  expect(db.calls[1]?.parameters.patch).toEqual({ name: 'Saved' }); expect(db.nodes.get('a')?.properties.date).toBeDefined();
});
it('marks unsupported properties for explicit removal and restores them without changing the value', async () => {
  await setup(); fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove date' }));
  expect(screen.getByRole('button', { name: 'Restore date' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Restore date' }));
  expect(screen.getByText('2026-11-27')).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save' }).disabled).toBe(true);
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
