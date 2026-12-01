import { expect, it } from 'vitest';
import { entityFixture } from '../../tests/entityFixtures';
import { fixtureConnection } from '../../tests/queryFixtures';
import { ConnectionService } from './ConnectionService';
import { deleteEntity, saveEntity, entityStatements } from './entityOperations';
import { makeDraft } from '../state/inspectorDraft';
import neo4j from 'neo4j-driver';
import { propertyEqual } from '../features/inspector/propertyCodec';
import { uuidCapability } from '../features/inspector/uuidCapability';

async function setup(extended = false) {
  const db = entityFixture(extended), service = new ConnectionService(() => db.driver);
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

it.each(['node', 'relationship'] as const)('round trips UUIDs, UUID lists and bytes on a %s, preserving untouched native properties', async (kind) => {
  const { db, service, scope } = await setup(true);
  const id = kind === 'node' ? 'a' : 'r';
  const original = (kind === 'node' ? db.nodes : db.edges).get(id)!;
  const draft = makeDraft({ kind, elementId: id }, original);
  const changed = { ...draft, labels: kind === 'node' ? [...draft.labels, 'NewLabel'] : [], rows: draft.rows.map((row) => {
    if (row.key === 'uuid') return { ...row, text: 'FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF' };
    if (row.key === 'uuids') return { ...row, list: { elementType: 'UUID' as const, entries: [{ id: '0', text: '00112233-4455-6677-8899-aabbccddeeff' }], nextEntry: 1 } };
    if (row.key === 'bytes') return { ...row, text: '00 7f 80 ff' };
    if (row.key === 'name') return { ...row, text: 'Edited' };
    return row;
  }) };
  await saveEntity(service, scope, changed);
  const current = (kind === 'node' ? db.nodes : db.edges).get(id)!;
  expect(neo4j.isUUID(current.properties.uuid)).toBe(true);
  expect(String(current.properties.uuid)).toBe('ffffffff-ffff-ffff-ffff-ffffffffffff');
  expect(propertyEqual(current.properties.uuids, [neo4j.uuid('00112233-4455-6677-8899-aabbccddeeff')])).toBe(true);
  expect(current.properties.bytes).toEqual(new Int8Array([0, 127, -128, -1]));
  expect(current.properties.uuidString).toBe(original.properties.uuidString);
  expect(current.properties.embedding).toBe(original.properties.embedding);
  expect(current.properties.future).toBe(original.properties.future);
  expect(Object.keys(db.calls[1]!.parameters.patch as object).sort()).toEqual(['bytes', 'name', 'uuid', 'uuids']);
  // Label/scalar saves and relationship replacement never resubmit native values.
  const preserved = { ...makeDraft({ kind, elementId: id }, current), ...(kind === 'node' ? { labels: ['OnlyLabel'] } : { type: 'RENAMED' }) };
  const result = await saveEntity(service, scope, preserved);
  const after = (kind === 'node' ? db.nodes : db.edges).get(result.value.selection.elementId)!;
  for (const key of ['uuid', 'uuids', 'bytes', 'embedding', 'future']) expect(after.properties[key]).toBe(current.properties[key]);
  expect(db.calls.at(-1)?.parameters.patch).toEqual({});
});
it('keeps empty bytes distinct from removal and detects byte changes before an explicit edit', async () => {
  const { db, service, scope } = await setup();
  const selection = { kind: 'node' as const, elementId: 'a' };
  const draft = makeDraft(selection, db.nodes.get('a')!);
  await saveEntity(service, scope, { ...draft, rows: draft.rows.map((row) => row.key === 'bytes' ? { ...row, text: '' } : row) });
  expect(db.nodes.get('a')!.properties.bytes).toEqual(new Int8Array());
  const current = db.nodes.get('a')!;
  const next = makeDraft(selection, { ...current, properties: { ...current.properties } });
  const remove = { ...next, rows: next.rows.map((row) => row.key === 'bytes' ? { ...row, removed: true } : row) };
  db.nodes.get('a')!.properties.bytes = new Int8Array([1]);
  await expect(saveEntity(service, scope, remove)).rejects.toThrow('changed in the database');
  db.nodes.get('a')!.properties.bytes = new Int8Array();
  await saveEntity(service, scope, remove);
  expect(db.nodes.get('a')!.properties).not.toHaveProperty('bytes');
});
it('rejects same-size changed vector removal and any opaque placeholder change before writing', async () => {
  const { db, service, scope } = await setup(true);
  const original = db.nodes.get('a')!;
  original.properties.futureList = [original.properties.future];
  const draft = makeDraft({ kind: 'node', elementId: 'a' }, { ...original, properties: { ...original.properties } });
  const remove = (key: string) => ({ ...draft, rows: draft.rows.map((row) => row.key === key ? { ...row, removed: true } : row) });
  const changed = new Float32Array(1536); changed[1535] = 1;
  original.properties.embedding = neo4j.vector(changed);
  await expect(saveEntity(service, scope, remove('embedding'))).rejects.toThrow('changed in the database');
  await expect(saveEntity(service, scope, remove('future'))).rejects.toThrow('cannot be compared safely');
  await expect(saveEntity(service, scope, remove('futureList'))).rejects.toThrow('cannot be compared safely');
  expect(db.commits).toBe(0); expect(db.calls.every((call) => call.text === entityStatements.readNode)).toBe(true);
  original.properties.embedding = draft.original.properties.embedding;
  await saveEntity(service, scope, remove('embedding'));
  expect(db.nodes.get('a')!.properties).not.toHaveProperty('embedding');
});
it('rejects UUID writes on an unverified connection; native stored UUIDs prove capability', async () => {
  const { db, service, scope } = await setup();
  const draft = makeDraft({ kind: 'node', elementId: 'a' }, db.nodes.get('a')!);
  const convert = { ...draft, rows: draft.rows.map((row) => row.key === 'name' ? { ...row, type: 'UUID' as const, text: '00000000-0000-0000-0000-000000000000' } : row) };
  await expect(saveEntity(service, scope, convert)).rejects.toThrow('requires Neo4j');
  expect(db.calls).toHaveLength(0);
  expect(uuidCapability(null).enabled).toBe(false);
  expect(uuidCapability(scope, { ids: [neo4j.uuid('00000000-0000-0000-0000-000000000000')] }).enabled).toBe(true);
  expect(uuidCapability(scope, { text: '00000000-0000-0000-0000-000000000000' }).enabled).toBe(false);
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
