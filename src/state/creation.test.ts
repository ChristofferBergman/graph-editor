import { expect, it } from 'vitest';
import { ConnectionService } from '../neo4j/ConnectionService';
import { QueryWorkspace } from './QueryWorkspace';
import { createGraphData, creationStatements, reconcileCreationStatement } from '../neo4j/creationOperations';
import type { CreationRequest } from '../neo4j/creationOperations';
import { deferred } from '../../tests/connectionFixtures';
import { fixtureConnection, queryDriver, node, relationship, row, summary } from '../../tests/queryFixtures';
import type { StreamCall } from '../../tests/queryFixtures';
import { entityFixture } from '../../tests/entityFixtures';

const source = node('a', ['Person'], { id: 'application-id', name: 'Alice' });
const target = node('b');
const fresh = node('new-node', [], {});

it('clones stored labels and every native property on the server, returning only a new disconnected node', async () => {
  const db = entityFixture(true), service = new ConnectionService(() => db.driver);
  await service.connect(fixtureConnection);
  const scope = service.getSnapshot().scope!, workspace = new QueryWorkspace(service);
  await workspace.run(scope, 'seed', '{}', { nodes: 100, relationships: 1 });
  const original = db.nodes.get('a')!;
  original.labels.push('Odd`Label');
  const request = { kind: 'clone' as const, from: 'a', position: { x: 120, y: 80 } };
  expect(await workspace.create(scope, request)).toBe(true);
  const copy = workspace.getSnapshot().nodes.get('clone:1')!;
  expect(copy.labels).toEqual(original.labels);
  expect(copy.properties).toEqual(original.properties);
  for (const key of ['uuid', 'uuids', 'embedding', 'bytes', 'future', 'exact', 'date', 'point']) expect(copy.properties[key]).toBe(original.properties[key]);
  expect(workspace.getSnapshot().selection).toEqual({ kind: 'node', elementId: 'clone:1' });
  expect(workspace.getSnapshot().relationships.size).toBe(1);
  expect(db.edges.size).toBe(2); expect(db.nodes.size).toBe(4);
  expect(workspace.getSnapshot().positions.get('clone:1')).toEqual(request.position);
  expect(db.calls).toEqual([{ text: creationStatements.clone, parameters: { from: 'a' } }]);
  expect(creationStatements.clone).toContain('copy = properties(source)');
  expect(creationStatements.clone).toContain('labels(source)');
  expect(creationStatements.clone).not.toContain('->');
  await service.dispose();
});

it.each(['constraint', 'authorization'] as const)('keeps graph state intact after a rejected clone: %s', async (failure) => {
  const db = entityFixture(true), service = new ConnectionService(() => db.driver);
  await service.connect(fixtureConnection);
  const scope = service.getSnapshot().scope!, workspace = new QueryWorkspace(service);
  await workspace.run(scope, 'seed', '{}', { nodes: 100, relationships: 100 });
  db.controls.failure = failure;
  expect(await workspace.create(scope, { kind: 'clone', from: 'a', position: { x: 0, y: 0 } })).toBe(false);
  expect(workspace.getSnapshot().creation.phase).toBe('error');
  expect(workspace.getSnapshot().nodes.size).toBe(2); expect(db.nodes.size).toBe(3); expect(db.commits).toBe(0);
  expect(db.calls).toHaveLength(1);
  await service.dispose();
});

it('reconciles an uncertain clone by identity without repeating it and rejects a missing source', async () => {
  const db = entityFixture(), service = new ConnectionService(() => db.driver);
  await service.connect(fixtureConnection);
  const scope = service.getSnapshot().scope!, workspace = new QueryWorkspace(service);
  await workspace.run(scope, 'seed', '{}', { nodes: 100, relationships: 100 });
  const request = { kind: 'clone' as const, from: 'a', position: { x: 0, y: 0 } };
  db.controls.failure = 'unknown';
  await workspace.create(scope, request); await workspace.create(scope, request);
  expect(workspace.getSnapshot().creation.phase).toBe('unresolved'); expect(db.commits).toBe(1); expect(db.calls).toHaveLength(1);
  // The generic reconciliation query is supplied by the existing fake stream.
  db.driver.stream = queryDriver(async (_call, consume) => { consume(row(db.nodes.get('clone:1'))); return summary(); }).stream;
  await workspace.reconcileCreation();
  expect(workspace.getSnapshot().selection).toEqual({ kind: 'node', elementId: 'clone:1' });
  expect(db.commits).toBe(1);
  db.driver.stream = queryDriver(async () => summary()).stream;
  await workspace.create(scope, request);
  expect(workspace.getSnapshot().creation.message).toContain('source node was not found');
  await service.dispose();
});

it('clones unlabeled empty nodes and protects dirty drafts before copying committed data', async () => {
  const db = entityFixture(), service = new ConnectionService(() => db.driver);
  await service.connect(fixtureConnection);
  const scope = service.getSnapshot().scope!, workspace = new QueryWorkspace(service);
  await workspace.run(scope, 'seed', '{}', { nodes: 100, relationships: 100 });
  workspace.select({ kind: 'node', elementId: 'a' }); workspace.inspector.begin();
  workspace.inspector.update((draft) => ({ ...draft, rows: draft.rows.map((row) => row.key === 'name' ? { ...row, text: 'Unsaved name' } : row) }));
  const request = { kind: 'clone' as const, from: 'a', position: { x: 1, y: 2 } };
  await workspace.create(scope, request);
  expect(db.calls).toHaveLength(0); expect(workspace.inspector.getSnapshot().navigation).toBe('create graph data');
  await workspace.inspector.resolveNavigation('discard');
  await expect.poll(() => workspace.getSnapshot().selection?.elementId).toBe('clone:1');
  expect(db.nodes.get('clone:1')!.properties.name).toBe('Alice');
  db.nodes.get('b')!.labels.length = 0; delete db.nodes.get('b')!.properties.name;
  await workspace.create(scope, { ...request, from: 'b' });
  expect(db.nodes.get('clone:2')).toMatchObject({ labels: [], properties: {} });
  await service.dispose();
});

it('keeps a late confirmed clone out of a disconnected workspace', async () => {
  const db = entityFixture(), service = new ConnectionService(() => db.driver);
  await service.connect(fixtureConnection);
  const scope = service.getSnapshot().scope!, workspace = new QueryWorkspace(service);
  service.subscribe(workspace.syncConnection);
  await workspace.run(scope, 'seed', '{}', { nodes: 100, relationships: 100 });
  db.controls.delay = 30;
  const pending = workspace.create(scope, { kind: 'clone', from: 'a', position: { x: 1, y: 2 } });
  service.disconnect(); await pending;
  expect(db.commits).toBe(1); expect(workspace.getSnapshot().nodes.size).toBe(0);
  expect(workspace.getSnapshot().scopeNotice).toContain('completed successfully');
  await service.dispose();
});
async function setup(stream: Parameters<typeof queryDriver>[0]) {
  const calls: StreamCall[] = [];
  const service = new ConnectionService(() => queryDriver(async (call, consume) => {
    calls.push(call);
    if (call.text === 'seed') { consume(row(source, target)); return summary(); }
    return stream(call, consume);
  }));
  await service.connect(fixtureConnection);
  const scope = service.getSnapshot().scope; if (!scope) throw new Error('Missing scope');
  const workspace = new QueryWorkspace(service);
  service.subscribe(workspace.syncConnection);
  await workspace.run(scope, 'seed', '{}', { nodes: 1000, relationships: 5000 });
  return { service, scope, workspace, calls };
}

it.each(['relationship', 'connectedNode', 'self'] as const)('uses one atomic parameterized CREATE for %s without merging or changing existing endpoints', async (kind) => {
  const request: CreationRequest = kind === 'connectedNode' ? { kind, from: 'a', position: { x: 12, y: 34 } } : { kind: 'relationship', from: 'a', to: kind === 'self' ? 'a' : 'b' };
  const to = request.kind === 'connectedNode' ? fresh : kind === 'self' ? source : target;
  const edge = relationship('new-edge', 'a', to.elementId, 'UNNAMED');
  const { service, scope, calls } = await setup(async (_call, consume) => {
    consume(row(source, to, edge)); return summary(request.kind === 'connectedNode' ? { nodesCreated: 1, relationshipsCreated: 1 } : { relationshipsCreated: 1 });
  });
  const result = await createGraphData(service, scope, request);
  expect(calls[1]).toMatchObject({ text: creationStatements[request.kind], mode: 'WRITE', parameters: request.kind === 'connectedNode' ? { from: 'a' } : { from: 'a', to: to.elementId } });
  expect(calls[1]?.text).not.toContain('MERGE');
  expect(calls[1]?.text).not.toContain('application-id');
  expect(result.relationships.get('new-edge')).toMatchObject({ startNodeElementId: 'a', endNodeElementId: to.elementId, properties: {}, type: 'UNNAMED' });
  expect(result.nodes.get('a')?.properties).toBe(source.properties);
  expect(calls).toHaveLength(2);
  await service.dispose();
});

it('waits for confirmed completion, serializes duplicate creates and blocks conflicting actions while saving', async () => {
  const gate = deferred<void>();
  const { workspace, service, scope, calls } = await setup(async (_call, consume) => { consume(row(fresh)); await gate.promise; return summary({ nodesCreated: 1 }); });
  const request = { kind: 'node' as const, position: { x: 120, y: -50 } };
  const pending = workspace.create(scope, request);
  expect(workspace.getSnapshot().nodes.size).toBe(2);
  expect(workspace.getSnapshot().creation.phase).toBe('saving');
  await workspace.create(scope, request);
  await workspace.run(scope, 'do not execute', '{}', { nodes: 10, relationships: 10 });
  await workspace.sampleLabel(scope, 'Person');
  await workspace.explore(scope, { kind: 'expand', nodeId: 'a' });
  workspace.dismiss({ kind: 'node', elementId: 'a' });
  expect(calls).toHaveLength(2);
  gate.resolve(); expect(await pending).toBe(true);
  expect(workspace.getSnapshot().selection).toEqual({ kind: 'node', elementId: 'new-node' });
  expect(workspace.getSnapshot().positions.get('new-node')).toEqual(request.position);
  expect(workspace.getSnapshot().nodes.get('new-node')).toMatchObject({ labels: [], properties: {} });
  expect(workspace.getSnapshot().nodes.has('a')).toBe(true);
  await service.dispose();
});

it('does not publish partial entities or an orphan when creation is rejected', async () => {
  const { workspace, scope, service, calls } = await setup(async (_call, consume) => {
    consume(row(source, fresh, relationship('edge', 'a', 'new-node', 'UNNAMED')));
    throw Object.assign(new Error('Constraint rejected creation'), { code: 'Neo.ClientError.Schema.ConstraintValidationFailed' });
  });
  await workspace.create(scope, { kind: 'connectedNode', from: 'a', position: { x: 1, y: 2 } });
  expect(workspace.getSnapshot().creation).toMatchObject({ phase: 'error', problem: { outcome: 'rejected' } });
  expect([...workspace.getSnapshot().nodes.keys()]).toEqual(['a', 'b']);
  expect(workspace.getSnapshot().relationships.size).toBe(0);
  expect(workspace.getSnapshot().positions.size).toBe(0);
  expect(calls).toHaveLength(2);
  await service.dispose();
});

it('treats a missing matched endpoint as a failed creation with no new node', async () => {
  const { workspace, scope, service } = await setup(async () => summary());
  await workspace.create(scope, { kind: 'connectedNode', from: 'a', position: { x: 1, y: 2 } });
  expect(workspace.getSnapshot().creation.message).toContain('endpoint was not found');
  expect(workspace.getSnapshot().creation.problem?.outcome).toBe('rejected');
  expect(workspace.getSnapshot().nodes.size).toBe(2);
  await service.dispose();
});

it('reconciles returned identifiers using only a read after an uncertain save', async () => {
  const edge = relationship('edge', 'a', 'new-node', 'UNNAMED');
  const { workspace, service, scope, calls } = await setup(async (call, consume) => {
    consume(row(source, fresh, edge));
    if (call.mode === 'WRITE') throw Object.assign(new Error('Lost acknowledgement'), { code: 'ServiceUnavailable' });
    expect(call.text).toBe(reconcileCreationStatement);
    expect(call.parameters).toEqual({ nodeIds: ['a', 'new-node'], relationshipIds: ['edge'] });
    return summary();
  });
  const request = { kind: 'connectedNode' as const, from: 'a', position: { x: 1, y: 2 } };
  await workspace.create(scope, request);
  expect(workspace.getSnapshot().creation.phase).toBe('unresolved');
  expect(workspace.getSnapshot().nodes.size).toBe(2);
  await workspace.create(scope, request);
  expect(calls).toHaveLength(2);
  await workspace.reconcileCreation();
  expect(calls).toHaveLength(3);
  expect(calls[2]?.mode).toBe('READ');
  expect(workspace.getSnapshot().relationships.size).toBe(1);
  expect(workspace.getSnapshot().positions.get('new-node')).toEqual(request.position);
  expect(workspace.getSnapshot().creation.phase).toBe('success');
  await service.dispose();
});

it('does not interpret an empty reconciliation read as rollback or automatically retry a write', async () => {
  let reads = 0;
  const { workspace, scope, service, calls } = await setup(async (call) => {
    if (call.mode === 'WRITE') throw new Error('No acknowledgement or identifiers');
    reads++; return summary();
  });
  await workspace.create(scope, { kind: 'node', position: { x: 0, y: 0 } });
  await workspace.reconcileCreation();
  expect(reads).toBe(1);
  expect(workspace.getSnapshot().creation.phase).toBe('unresolved');
  await workspace.create(scope, { kind: 'node', position: { x: 0, y: 0 } });
  expect(calls.filter((call) => call.text === creationStatements.node)).toHaveLength(1);
  workspace.acknowledgeCreation();
  expect(workspace.getSnapshot().creation.phase).toBe('idle');
  expect(calls.filter((call) => call.text === creationStatements.node)).toHaveLength(1);
  await service.dispose();
});

it('retains confirmed commit knowledge when a response is malformed, instead of reporting rollback', async () => {
  const { workspace, scope, service } = await setup(async () => summary({ nodesCreated: 1 }));
  await workspace.create(scope, { kind: 'node', position: { x: 0, y: 0 } });
  expect(workspace.getSnapshot().creation).toMatchObject({ phase: 'unresolved', problem: { outcome: 'committed' } });
  await service.dispose();
});

it('keeps creation paused after a failed verification read and never retries the write', async () => {
  const { workspace, scope, service, calls } = await setup(async (call, consume) => {
    consume(row(fresh));
    throw new Error(call.mode === 'WRITE' ? 'Save acknowledgement lost' : 'Verification read unavailable');
  });
  await workspace.create(scope, { kind: 'node', position: { x: 0, y: 0 } });
  await workspace.reconcileCreation();
  expect(workspace.getSnapshot().creation).toMatchObject({ phase: 'unresolved', message: 'Verification failed: Verification read unavailable' });
  expect(calls.map((call) => call.mode)).toEqual(['WRITE', 'WRITE', 'READ']);
  expect(workspace.getSnapshot().nodes.has('new-node')).toBe(false);
  await service.dispose();
});

it('reports a late confirmed creation without repopulating a disconnected workspace', async () => {
  const gate = deferred<void>();
  const { workspace, service, scope } = await setup(async (_call, consume) => { consume(row(fresh)); await gate.promise; return summary({ nodesCreated: 1 }); });
  const pending = workspace.create(scope, { kind: 'node', position: { x: 10, y: 20 } });
  service.disconnect();
  expect(workspace.getSnapshot().scopeNotice).toContain('may have committed');
  gate.resolve(); await pending;
  expect(workspace.getSnapshot().nodes.size).toBe(0);
  expect(workspace.getSnapshot().positions.size).toBe(0);
  expect(workspace.getSnapshot().scopeNotice).toContain('completed successfully');
  await service.dispose();
});

it('does not restore an older graph when an uncertain creation is confirmed after a later query', async () => {
  const { workspace, scope, service } = await setup(async (call, consume) => {
    consume(row(fresh));
    if (call.mode === 'WRITE') throw new Error('Lost final acknowledgement');
    return summary();
  });
  await workspace.create(scope, { kind: 'node', position: { x: 0, y: 0 } });
  await workspace.run(scope, 'seed', '{}', { nodes: 1000, relationships: 5000 });
  await workspace.reconcileCreation();
  expect(workspace.getSnapshot().nodes.has('new-node')).toBe(false);
  expect(workspace.getSnapshot().creation.message).toContain('newer graph was kept');
  await service.dispose();
});

it('rejects preview endpoints, invalid coordinates and full display budgets before dispatch', async () => {
  const { workspace, scope, service, calls } = await setup(async () => { throw new Error('Must not dispatch'); });
  await workspace.create(scope, { kind: 'relationship', from: 'preview:source', to: 'b' });
  await workspace.create(scope, { kind: 'node', position: { x: NaN, y: 0 } });
  workspace.setExplorationBudget({ nodes: 2, relationships: 1 });
  await workspace.create(scope, { kind: 'connectedNode', from: 'a', position: { x: 0, y: 0 } });
  expect(calls).toHaveLength(1);
  expect(workspace.getSnapshot().creation.message).toContain('display limits');
  await service.dispose();
});

it('keeps creation success after a post-summary cleanup failure', async () => {
  const { service, scope } = await setup(async (_call, consume) => { consume(row(fresh)); return { ...summary({ nodesCreated: 1 }), sessionCleanupFailed: true }; });
  const created = await createGraphData(service, scope, { kind: 'node', position: { x: 0, y: 0 } });
  expect(created.cleanupFailed).toBe(true);
  expect(created.selection.elementId).toBe('new-node');
  await service.dispose();
});

