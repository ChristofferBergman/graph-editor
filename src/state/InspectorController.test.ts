import { expect, it } from 'vitest';
import { entityFixture } from '../../tests/entityFixtures';
import { fixtureConnection, node } from '../../tests/queryFixtures';
import { ConnectionService } from '../neo4j/ConnectionService';
import { QueryWorkspace } from './QueryWorkspace';
import neo4j from 'neo4j-driver';
import { makeListDraft, editText } from '../features/inspector/propertyCodec';
import { temporalType } from '../features/inspector/temporalCodec';
import { pointTypes, pointSystems, makePointDraft } from '../features/inspector/pointCodec';

async function setup() {
  const db = entityFixture(), service = new ConnectionService(() => db.driver);
  await service.connect(fixtureConnection);
  const scope = service.getSnapshot().scope!;
  const queries = new QueryWorkspace(service); service.subscribe(queries.syncConnection);
  await queries.run(scope, 'MATCH (n) RETURN n', '{}', { nodes: 100, relationships: 100 });
  queries.select({ kind: 'node', elementId: 'a' }); queries.inspector.begin();
  const inspector = queries.inspector;
  const edit = (text = 'Edited') => { const row = inspector.getSnapshot().draft?.rows.find((r) => r.key === 'name'); if (!row) throw new Error('No name row'); inspector.property(row.id, { text }); };
  return { db, service, scope, queries, inspector, edit };
}
it('protects dirty selection with Cancel, Discard and Save, executing held actions only once', async () => {
  const { db, queries, inspector, edit } = await setup(); edit();
  queries.select({ kind: 'node', elementId: 'b' });
  expect(queries.getSnapshot().selection?.elementId).toBe('a'); expect(inspector.getSnapshot().navigation).toBe('change selection');
  await inspector.resolveNavigation('cancel'); expect(inspector.getSnapshot().draft).not.toBeNull();
  queries.select({ kind: 'node', elementId: 'b' }); await inspector.resolveNavigation('discard');
  expect(queries.getSnapshot().selection?.elementId).toBe('b'); expect(db.commits).toBe(0);
  queries.select({ kind: 'node', elementId: 'a' }); inspector.begin(); edit();
  queries.select({ kind: 'node', elementId: 'b' }); await inspector.resolveNavigation('save'); await inspector.resolveNavigation('save');
  expect(queries.getSnapshot().selection?.elementId).toBe('b'); expect(db.commits).toBe(1); expect(db.nodes.get('a')?.properties.name).toBe('Edited');
});
it('holds query, dismissal and connection intents until the draft is resolved', async () => {
  const { queries, inspector, edit, scope, service } = await setup(); edit();
  const version = queries.getSnapshot().resultVersion;
  await queries.run(scope, 'RETURN n', '{}', { nodes: 100, relationships: 100 });
  expect(queries.getSnapshot().resultVersion).toBe(version); await inspector.resolveNavigation('cancel');
  queries.dismiss({ kind: 'node', elementId: 'a' }); expect(queries.getSnapshot().nodes.has('a')).toBe(true); await inspector.resolveNavigation('cancel');
  inspector.navigate('disconnect', service.disconnect); expect(service.getSnapshot().scope).not.toBeNull();
  await inspector.resolveNavigation('discard'); expect(service.getSnapshot().scope).toBeNull(); expect(queries.getSnapshot().nodes.size).toBe(0);
});
it('keeps draft and canonical entities on rejected Save; reload explicitly discards the draft', async () => {
  const { db, inspector, queries, edit } = await setup(); edit(); db.controls.failure = 'constraint';
  expect(await inspector.save()).toBe(false); expect(inspector.getSnapshot().phase).toBe('error'); expect(inspector.getSnapshot().draft?.rows.find((r) => r.key === 'name')?.text).toBe('Edited');
  expect(queries.getSnapshot().nodes.get('a')?.properties.name).toBe('Alice');
  await inspector.reload(); expect(inspector.getSnapshot().draft).toBeNull(); expect(queries.getSnapshot().nodes.get('a')?.properties.name).toBe('Alice');
});
it('remaps selection and queued deletion to the committed replacement relationship', async () => {
  const { db, inspector, queries } = await setup(); inspector.cancel(); queries.select({ kind: 'relationship', elementId: 'r' }); inspector.begin(); inspector.update((d) => ({ ...d, type: 'NEW_TYPE' }));
  inspector.requestDelete({ kind: 'relationship', elementId: 'r' }); await inspector.resolveNavigation('save');
  const replacement = queries.getSnapshot().selection?.elementId;
  expect(replacement).toBe('replacement:1'); expect(inspector.getSnapshot().deleteTarget?.elementId).toBe(replacement);
  expect(queries.getSnapshot().relationships.has('r')).toBe(false);
  await inspector.confirmDelete(); expect(db.edges.has('replacement:1')).toBe(false); expect(db.nodes.size).toBe(3); expect(queries.getSnapshot().nodes.size).toBe(2);
});
it('requires confirmation, leaves graph intact on delete failure, and removes only the selected scope on success', async () => {
  const { db, inspector, queries } = await setup(); inspector.cancel();
  inspector.requestDelete({ kind: 'node', elementId: 'a' }); expect(db.calls).toHaveLength(0);
  inspector.cancelDelete(); expect(queries.getSnapshot().nodes.size).toBe(2);
  inspector.requestDelete({ kind: 'node', elementId: 'a' }); db.controls.failure = 'authorization';
  await inspector.confirmDelete(); expect(queries.getSnapshot().nodes.size).toBe(2); expect(inspector.getSnapshot().phase).toBe('error');
  db.controls.failure = null; inspector.requestDelete({ kind: 'node', elementId: 'a' }); await inspector.confirmDelete();
  expect([...queries.getSnapshot().nodes.keys()]).toEqual(['b']); expect(queries.getSnapshot().relationships.size).toBe(0); expect(db.nodes.has('hidden')).toBe(true);
});
it('does not retry an uncertain replacement; reads the candidate identity and preserves the lock until acknowledged', async () => {
  const { db, inspector, queries } = await setup(); inspector.cancel(); queries.select({ kind: 'relationship', elementId: 'r' }); inspector.begin(); inspector.update((d) => ({ ...d, type: 'NEW_TYPE' }));
  db.controls.failure = 'unknown'; await inspector.save();
  expect(inspector.getSnapshot().phase).toBe('unresolved'); expect(queries.getSnapshot().relationships.has('r')).toBe(true);
  await inspector.save(); expect(db.commits).toBe(1);
  await inspector.reload(); expect(queries.getSnapshot().selection?.elementId).toBe('replacement:1'); expect(inspector.getSnapshot().phase).toBe('unresolved');
  inspector.acknowledge(); expect(inspector.getSnapshot().phase).toBe('idle'); expect(db.commits).toBe(1);
});
it('never applies a late confirmed commit to a disconnected graph', async () => {
  const { db, inspector, queries, service, edit } = await setup(); edit(); db.controls.delay = 30;
  const saving = inspector.save(); service.disconnect(); await saving;
  expect(db.commits).toBe(1); expect(queries.getSnapshot().nodes.size).toBe(0); expect(queries.getSnapshot().scopeNotice).toContain('committed'); expect(inspector.getSnapshot().draft).toBeNull();
});
it('retains dirty navigation and the failed draft when its Save fails', async () => {
  const { db, inspector, queries, edit } = await setup(); edit(); db.controls.failure = 'constraint';
  queries.select({ kind: 'node', elementId: 'b' }); await inspector.resolveNavigation('save');
  expect(inspector.getSnapshot().navigation).toBe('change selection'); expect(inspector.getSnapshot().draft).not.toBeNull(); expect(queries.getSnapshot().selection?.elementId).toBe('a');
});

it('quick type rename saves only the type, reconciles identity, and treats an unchanged name as a no-op', async () => {
  const { db, inspector, queries } = await setup(); inspector.cancel();
  queries.renameRelationshipType('r');
  expect(inspector.getSnapshot().typeRename).toBe(true);
  expect(queries.getSnapshot().selection).toEqual({ kind: 'relationship', elementId: 'r' });
  expect(await inspector.saveType('KNOWS')).toBe(true); expect(db.commits).toBe(0);
  queries.renameRelationshipType('r');
  expect(await inspector.saveType('NewType')).toBe(true);
  expect(queries.getSnapshot().selection?.elementId).toBe('replacement:1'); expect(inspector.getSnapshot().typeRename).toBe(false);
  expect(db.calls[1]?.parameters).toMatchObject({ patch: {}, removed: [], type: 'NewType' });
  expect(db.edges.get('replacement:1')?.properties.name).toBe('edge');
});
it('quick rename protects a dirty inspector and follows the replacement identity after Save', async () => {
  const { db, inspector, queries } = await setup(); inspector.cancel();
  queries.select({ kind: 'relationship', elementId: 'r' }); inspector.begin(); inspector.update((d) => ({ ...d, type: 'FirstType' }));
  queries.renameRelationshipType('r'); expect(inspector.getSnapshot().navigation).toBe('rename this relationship type');
  expect(inspector.getSnapshot().typeRename).toBe(false);
  await inspector.resolveNavigation('cancel'); expect(inspector.getSnapshot().draft?.type).toBe('FirstType');
  queries.renameRelationshipType('r'); await inspector.resolveNavigation('save');
  expect(db.commits).toBe(1); expect(inspector.getSnapshot().typeRename).toBe(true); expect(inspector.getSnapshot().draft?.selection.elementId).toBe('replacement:1');
  inspector.cancel(); expect(inspector.getSnapshot().draft).toBeNull(); expect(db.commits).toBe(1);
});
it('quick rename retains rejected input and blocks repeated requests with an uncertain commit', async () => {
  const { db, inspector, queries } = await setup(); inspector.cancel(); queries.renameRelationshipType('r');
  db.controls.failure = 'constraint'; expect(await inspector.saveType('RejectedType')).toBe(false);
  expect(inspector.getSnapshot()).toMatchObject({ typeRename: true, phase: 'error', draft: { type: 'RejectedType' } });
  expect(db.edges.has('r')).toBe(true); db.controls.failure = 'unknown';
  await inspector.saveType('UncertainType'); await inspector.saveType('UncertainType');
  expect(db.commits).toBe(1); expect(inspector.getSnapshot().phase).toBe('unresolved');
});

it.each(['node', 'relationship'] as const)('saves all primitive lists on a %s and retains their native types on reread', async (kind) => {
  const { db, inspector, queries, scope } = await setup(); inspector.cancel();
  const elementId = kind === 'node' ? 'a' : 'r';
  queries.select({ kind, elementId }); inspector.begin();
  const lists = { strings: ['', 'quoted " text'], booleans: [true, false], integers: [neo4j.int('-9223372036854775808'), neo4j.int('9223372036854775807')], floats: [1, 0, -0, 1.5], empty: [] };
  inspector.update((draft) => ({ ...draft, rows: [...draft.rows, ...Object.entries(lists).map(([key, values], i) => ({
    id: `added:${i}`, originalKey: null, key, type: 'List' as const, text: '', list: makeListDraft(values), removed: false,
  }))] }));
  expect(await inspector.save()).toBe(true);
  expect(db.calls[1]?.parameters.patch).toEqual(lists);
  await queries.run(scope, 'MATCH (n) RETURN n', '{}', { nodes: 100, relationships: 100 });
  queries.select({ kind, elementId }); inspector.begin();
  const draft = inspector.getSnapshot().draft!;
  expect(draft.rows.find((row) => row.key === 'integers')?.list?.entries.map((entry) => entry.text)).toEqual(['-9223372036854775808', '9223372036854775807']);
  expect(draft.rows.find((row) => row.key === 'floats')?.list?.elementType).toBe('Float');
  expect(draft.rows.find((row) => row.key === 'empty')?.list?.entries).toEqual([]);
  const originalList = (kind === 'node' ? db.nodes.get(elementId) : db.edges.get(elementId))!.properties.integers;
  const name = draft.rows.find((row) => row.key === 'name')!;
  inspector.property(name.id, { text: 'Scalar only' }); expect(await inspector.save()).toBe(true);
  expect(db.calls[3]?.parameters.patch).toEqual({ name: 'Scalar only' });
  expect((kind === 'node' ? db.nodes.get(elementId) : db.edges.get(elementId))!.properties.integers).toBe(originalList);
});

it('keeps invalid and failed list edits local, protects navigation, and detects list conflicts', async () => {
  const { db, inspector, queries } = await setup();
  const row = inspector.getSnapshot().draft!.rows.find((row) => row.key === 'list')!;
  inspector.property(row.id, { list: { ...row.list!, entries: [{ id: '0', text: 'oops' }] } });
  expect(await inspector.save()).toBe(false); expect(db.calls).toHaveLength(0);
  expect(inspector.getSnapshot().message).toContain('Entry 1');
  queries.select({ kind: 'node', elementId: 'b' }); expect(inspector.getSnapshot().navigation).toBe('change selection');
  await inspector.resolveNavigation('cancel');
  inspector.property(row.id, { list: makeListDraft([neo4j.int('-9223372036854775808')]) });
  db.controls.failure = 'constraint'; expect(await inspector.save()).toBe(false);
  expect(db.nodes.get('a')!.properties.list.map(String)).toEqual(['9223372036854775807']);
  expect(inspector.getSnapshot().draft!.rows.find((r) => r.id === row.id)?.list?.entries[0]?.text).toBe('-9223372036854775808');
  db.controls.failure = null;
  db.controls.beforeRead = () => { const previous = db.nodes.get('a')!; db.nodes.set('a', node('a', previous.labels, { ...previous.properties, list: [neo4j.int(42)] })); };
  expect(await inspector.save()).toBe(false); expect(inspector.getSnapshot().message).toContain('changed in the database');
  expect(db.commits).toBe(0); expect(db.nodes.get('a')!.properties.list.map(String)).toEqual(['42']);
});

it('wraps a scalar without losing text and prevents multi-entry lists from being truncated by a scalar type change', async () => {
  const { inspector } = await setup();
  const row = inspector.getSnapshot().draft!.rows.find((row) => row.key === 'name')!;
  inspector.propertyType(row.id, 'List');
  let current = inspector.getSnapshot().draft!.rows.find((r) => r.id === row.id)!;
  expect(current.list?.entries).toEqual([{ id: '0', text: 'Alice' }]);
  inspector.property(row.id, { list: makeListDraft(['Alice', 'Bob']) }); inspector.propertyType(row.id, 'String');
  current = inspector.getSnapshot().draft!.rows.find((r) => r.id === row.id)!; expect(current.type).toBe('List');
  inspector.property(row.id, { list: makeListDraft(['Bob']) }); inspector.propertyType(row.id, 'String');
  expect(inspector.getSnapshot().draft!.rows.find((r) => r.id === row.id)?.text).toBe('Bob');
});

it.each(['node', 'relationship'] as const)('round-trips all temporal scalars and lists on a %s, preserving native values on unrelated saves', async (kind) => {
  const { db, inspector, queries, scope } = await setup(); inspector.cancel();
  const elementId = kind === 'node' ? 'a' : 'r'; queries.select({ kind, elementId }); inspector.begin();
  const values = [new neo4j.types.Date(2028, 2, 29), new neo4j.types.LocalTime(23, 59, 59, 15), new neo4j.types.Time(12, 30, 0, 999999999, -12600),
    new neo4j.types.LocalDateTime(2028, 2, 29, 1, 2, 3, 123456789), new neo4j.types.DateTime(2026, 10, 25, 2, 30, 0, 15, 3600, 'Europe/Stockholm'), new neo4j.types.Duration(-1, -2, -1, 999999985)];
  inspector.update((draft) => ({ ...draft, rows: [...draft.rows, ...values.flatMap((value, index) => {
    const type = temporalType(value)!;
    return [{ id: `scalar:${index}`, originalKey: null, key: `scalar${type}`, type, text: editText(value), removed: false },
      { id: `list:${index}`, originalKey: null, key: `list${type}`, type: 'List' as const, text: '', list: makeListDraft([value, value]), removed: false }];
  })] }));
  expect(await inspector.save()).toBe(true); expect(db.commits).toBe(1);
  await queries.run(scope, 'MATCH (n) RETURN n', '{}', { nodes: 100, relationships: 100 }); queries.select({ kind, elementId }); inspector.begin();
  const draft = inspector.getSnapshot().draft!;
  for (const value of values) {
    const type = temporalType(value)!;
    expect(draft.rows.find((row) => row.key === `scalar${type}`)?.text).toBe(editText(value));
    expect(draft.rows.find((row) => row.key === `scalar${type}`)?.type).toBe(type);
    expect(draft.rows.find((row) => row.key === `list${type}`)?.list?.elementType).toBe(type);
    expect(draft.rows.find((row) => row.key === `list${type}`)?.list?.entries.map((entry) => entry.text)).toEqual([editText(value), editText(value)]);
  }
  const original = (kind === 'node' ? db.nodes.get(elementId) : db.edges.get(elementId))!.properties;
  const name = draft.rows.find((row) => row.key === 'name')!; inspector.property(name.id, { text: 'Scalar only' });
  expect(await inspector.save()).toBe(true); expect(db.calls.at(-1)?.parameters.patch).toEqual({ name: 'Scalar only' });
  const current = (kind === 'node' ? db.nodes.get(elementId) : db.edges.get(elementId))!.properties;
  for (const value of values) {
    const type = temporalType(value)!;
    expect(current[`scalar${type}`]).toBe(original[`scalar${type}`]); expect(current[`list${type}`]).toBe(original[`list${type}`]);
  }
});

it('keeps invalid and rejected temporal drafts local and preserves canonical values', async () => {
  const { db, inspector } = await setup();
  const date = inspector.getSnapshot().draft!.rows.find((row) => row.key === 'date')!;
  inspector.property(date.id, { text: '2026-02-30' });
  expect(await inspector.save()).toBe(false); expect(db.calls).toHaveLength(0);
  inspector.property(date.id, { text: '2028-02-29' }); db.controls.failure = 'constraint';
  expect(await inspector.save()).toBe(false); expect(inspector.getSnapshot().draft!.rows.find((row) => row.id === date.id)?.text).toBe('2028-02-29');
  expect(String(db.nodes.get('a')!.properties.date)).toBe('2026-11-27');
  db.controls.failure = null; expect(await inspector.save()).toBe(true);
});

it.each(['node', 'relationship'] as const)('saves and rereads all four point systems and their lists on a %s without touching other properties', async (kind) => {
  const { db, inspector, queries, scope } = await setup(); inspector.cancel();
  const elementId = kind === 'node' ? 'a' : 'r'; queries.select({ kind, elementId }); inspector.begin();
  inspector.update((draft) => ({ ...draft, rows: [...draft.rows, ...pointTypes.flatMap((type) => {
    const system = pointSystems[type], value = new neo4j.types.Point(system.srid, 12.123456789012344, -55.5, system.dimensions === 3 ? 100.25 : undefined);
    return [{ id: `${type}:scalar`, originalKey: null, key: type, type, text: '', point: makePointDraft(value), removed: false },
      { id: `${type}:list`, originalKey: null, key: `${type}List`, type: 'List' as const, text: '', list: makeListDraft([value, value]), removed: false }];
  })] }));
  expect(await inspector.save()).toBe(true); expect(db.commits).toBe(1);
  await queries.run(scope, 'MATCH (n) RETURN n', '{}', { nodes: 100, relationships: 100 }); queries.select({ kind, elementId }); inspector.begin();
  const draft = inspector.getSnapshot().draft!, properties = (kind === 'node' ? db.nodes.get(elementId) : db.edges.get(elementId))!.properties;
  for (const type of pointTypes) {
    const value = properties[type]; expect(neo4j.isPoint(value)).toBe(true);
    expect(String(value.srid)).toBe(String(pointSystems[type].srid));
    expect(value.x).toBe(12.123456789012344); expect(value.y).toBe(-55.5);
    expect(value.z).toBe(pointSystems[type].dimensions === 3 ? 100.25 : undefined);
    expect(draft.rows.find((row) => row.key === type)?.point).toEqual(makePointDraft(value));
    expect(draft.rows.find((row) => row.key === `${type}List`)?.list?.elementType).toBe(type);
  }
  const name = draft.rows.find((row) => row.key === 'name')!;
  inspector.property(name.id, { text: 'Scalar only' }); expect(await inspector.save()).toBe(true);
  expect(db.calls.at(-1)?.parameters.patch).toEqual({ name: 'Scalar only' });
  const current = (kind === 'node' ? db.nodes.get(elementId) : db.edges.get(elementId))!.properties;
  for (const type of pointTypes) { expect(current[type]).toBe(properties[type]); expect(current[`${type}List`]).toBe(properties[`${type}List`]); }
});

it('retains invalid/rejected point drafts, protects navigation and detects concurrent point edits', async () => {
  const { db, inspector, queries } = await setup();
  const row = inspector.getSnapshot().draft!.rows.find((row) => row.key === 'point')!;
  inspector.property(row.id, { point: { ...row.point!, y: '91' } });
  expect(await inspector.save()).toBe(false); expect(db.calls).toHaveLength(0);
  queries.select({ kind: 'node', elementId: 'b' }); expect(inspector.getSnapshot().navigation).toBe('change selection'); await inspector.resolveNavigation('cancel');
  inspector.property(row.id, { point: { ...row.point!, y: '60' } }); db.controls.failure = 'constraint';
  expect(await inspector.save()).toBe(false); expect(db.nodes.get('a')!.properties.point.y).toBe(55.5);
  expect(inspector.getSnapshot().draft!.rows.find((item) => item.id === row.id)?.point?.y).toBe('60');
  db.controls.failure = null;
  db.controls.beforeRead = () => { const previous = db.nodes.get('a')!; db.nodes.set('a', node('a', previous.labels, { ...previous.properties, point: new neo4j.types.Point(4326, 12.5, 65) })); };
  expect(await inspector.save()).toBe(false); expect(inspector.getSnapshot().message).toContain('changed in the database'); expect(db.commits).toBe(0);
});

it('wraps and unwraps point drafts without changing row identity and applies explicit CRS/dimension changes', async () => {
  const { inspector } = await setup();
  const row = inspector.getSnapshot().draft!.rows.find((row) => row.key === 'point')!;
  inspector.propertyType(row.id, 'PointWGS843D');
  let current = inspector.getSnapshot().draft!.rows.find((item) => item.id === row.id)!;
  expect(current.type).toBe('PointWGS843D'); expect(current.point).toEqual({ x: '12.5', y: '55.5', z: '' });
  inspector.property(row.id, { point: { ...current.point!, z: '42' } }); inspector.propertyType(row.id, 'List');
  current = inspector.getSnapshot().draft!.rows.find((item) => item.id === row.id)!;
  expect(current.list?.entries[0]?.point?.z).toBe('42');
  inspector.propertyType(row.id, 'PointCartesian3D'); current = inspector.getSnapshot().draft!.rows.find((item) => item.id === row.id)!;
  expect(current.type).toBe('PointCartesian3D'); expect(current.point?.z).toBe('42');
  inspector.propertyType(row.id, 'PointCartesian2D'); expect(inspector.getSnapshot().draft!.rows.find((item) => item.id === row.id)?.point?.z).toBe('');
});
