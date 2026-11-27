import { expect, it } from 'vitest';
import { entityFixture } from '../../tests/entityFixtures';
import { fixtureConnection } from '../../tests/queryFixtures';
import { ConnectionService } from './ConnectionService';
import { deleteEntity, saveEntity, entityStatements } from './entityOperations';
import { makeDraft } from '../state/inspectorDraft';

async function setup() {
  const db = entityFixture(), service = new ConnectionService(() => db.driver);
  await service.connect(fixtureConnection);
  const scope = service.getSnapshot().scope;
  if (!scope) throw new Error('Missing scope');
  return { db, service, scope };
}
it('applies only explicit deltas atomically, retaining unsupported values and concurrent additions', async () => {
  const { db, service, scope } = await setup();
  const n = db.nodes.get('a')!;
  let draft = makeDraft({ kind: 'node', elementId: 'a' }, n);
  draft = { ...draft, labels: ['New`Label'], rows: draft.rows.map((r) => r.key === 'name' ? { ...r, text: 'Edited' } : r.key === 'blank' ? { ...r, removed: true } : r) };
  db.controls.beforeRead = () => { n.properties.concurrent = 'retained'; };
  const result = await saveEntity(service, scope, draft);
  expect(result.value.graph.nodes.get('a')?.properties).toMatchObject({ concurrent: 'retained', name: 'Edited', exact: n.properties.exact, date: n.properties.date, datetime: n.properties.datetime, point: n.properties.point, list: n.properties.list });
  expect(db.calls[1]).toEqual({ text: entityStatements.saveNode, parameters: { id: 'a', patch: { name: 'Edited' }, removed: ['blank'], labelsAdded: ['New`Label'], labelsRemoved: ['Person'], type: null } });
  expect(db.commits).toBe(1); expect(db.nodes.get('a')?.properties).not.toHaveProperty('blank');
});
it('rejects observed touched-property conflicts and not-found reads before writing', async () => {
  const { db, service, scope } = await setup();
  const n = db.nodes.get('a')!;
  const draft = makeDraft({ kind: 'node', elementId: 'a' }, { ...n, properties: { ...n.properties } });
  const changed = { ...draft, rows: draft.rows.map((r) => r.key === 'name' ? { ...r, text: 'Edited' } : r) };
  n.properties.name = 'Concurrent';
  await expect(saveEntity(service, scope, changed)).rejects.toThrow('changed in the database');
  expect(db.calls).toHaveLength(1); expect(db.commits).toBe(0); expect(db.rollbacks).toBe(1);
  db.nodes.delete('a');
  await expect(saveEntity(service, scope, changed)).rejects.toThrow('no longer exists');
});
it('replaces only the selected relationship, preserving direction and all properties with a new identity', async () => {
  const { db, service, scope } = await setup(); const r = db.edges.get('r')!;
  const draft = { ...makeDraft({ kind: 'relationship', elementId: 'r' }, r), type: 'knows` $value' };
  const result = await saveEntity(service, scope, draft);
  expect(result.value.selection.elementId).not.toBe('r'); expect(db.edges.has('r')).toBe(false);
  const replaced = db.edges.get(result.value.selection.elementId);
  expect(replaced).toMatchObject({ type: draft.type, startNodeElementId: 'a', endNodeElementId: 'b', properties: r.properties });
  expect(replaced?.properties.date).toBe(r.properties.date); expect(db.edges.has('hidden-edge')).toBe(true);
  expect(db.calls[1]!.text).toBe(entityStatements.replaceRelationship);
  expect(db.calls[1]!.parameters).toMatchObject({ type: draft.type, patch: {} });
  expect(entityStatements.replaceRelationship).toContain('replacement[key]=r[key]');
  expect(entityStatements.replaceRelationship).not.toContain(draft.type);
});
it('keeps the old relationship and its properties after rejected replacement', async () => {
  const { db, service, scope } = await setup(); const r = db.edges.get('r')!;
  db.controls.failure = 'constraint';
  await expect(saveEntity(service, scope, { ...makeDraft({ kind: 'relationship', elementId: 'r' }, r), type: 'NewType' })).rejects.toThrow('constraint');
  expect(db.edges.get('r')).toBe(r); expect(db.edges.size).toBe(2); expect(db.rollbacks).toBe(1); expect(db.commits).toBe(0);
});
it('uses property-only SET when the relationship type is unchanged', async () => {
  const { db, service, scope } = await setup();
  const draft = makeDraft({ kind: 'relationship', elementId: 'r' }, db.edges.get('r')!);
  await saveEntity(service, scope, { ...draft, rows: draft.rows.map((r) => r.key === 'name' ? { ...r, text: 'new' } : r) });
  expect(db.calls[1]!.text).toBe(entityStatements.saveRelationship); expect(db.edges.has('r')).toBe(true);
});
it('node DETACH DELETE removes hidden edges while retaining every neighboring node', async () => {
  const { db, service, scope } = await setup();
  await deleteEntity(service, scope, { kind: 'node', elementId: 'a' });
  expect(db.calls[1]).toEqual({ text: entityStatements.deleteNode, parameters: { id: 'a' } });
  expect([...db.nodes.keys()]).toEqual(['b', 'hidden']); expect(db.edges.size).toBe(0);
  expect(entityStatements.deleteNode).toContain('DETACH DELETE n');
});
it('relationship DELETE removes only that relationship and authorization failure leaves entities intact', async () => {
  const { db, service, scope } = await setup();
  db.controls.failure = 'authorization';
  await expect(deleteEntity(service, scope, { kind: 'relationship', elementId: 'r' })).rejects.toThrow('authorization');
  expect(db.edges.has('r')).toBe(true);
  db.controls.failure = null;
  await deleteEntity(service, scope, { kind: 'relationship', elementId: 'r' });
  expect(db.calls.at(-1)?.text).toBe(entityStatements.deleteRelationship); expect(db.nodes.size).toBe(3); expect([...db.edges.keys()]).toEqual(['hidden-edge']);
});
