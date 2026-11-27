import { expect, it } from 'vitest';
import { ConnectionService } from '../neo4j/ConnectionService';
import { QueryWorkspace } from './QueryWorkspace';
import { createGraphData, creationStatements, reconcileCreationStatement } from '../neo4j/creationOperations';
import type { CreationRequest } from '../neo4j/creationOperations';
import { deferred } from '../../tests/connectionFixtures';
import { fixtureConnection, queryDriver, node, relationship, row, summary } from '../../tests/queryFixtures';
import type { StreamCall } from '../../tests/queryFixtures';

const source = node('a', ['Person'], { id: 'application-id', name: 'Alice' });
const target = node('b');
const fresh = node('new-node', [], {});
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

