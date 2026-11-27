import { expect, it } from 'vitest';
import { ConnectionService } from '../neo4j/ConnectionService';
import { QueryWorkspace } from './QueryWorkspace';
import { deferred } from '../../tests/connectionFixtures';
import { fixtureConnection, queryDriver, node, relationship, row, summary } from '../../tests/queryFixtures';
import type { StreamCall } from '../../tests/queryFixtures';
import { expandStatement, revealStatement, sampleLabelStatement } from '../neo4j/explorationOperations';
import { isInt } from 'neo4j-driver';

async function setup(stream: Parameters<typeof queryDriver>[0], ids = ['a']) {
  const calls: StreamCall[] = [];
  const service = new ConnectionService(() => queryDriver(async (call, consume) => {
    calls.push(call);
    if (call.mode === 'WRITE') { ids.forEach((id) => consume(row(node(id)))); return summary(); }
    return stream(call, consume);
  }));
  await service.connect(fixtureConnection);
  const scope = service.getSnapshot().scope;
  if (!scope) throw new Error('Missing scope');
  const workspace = new QueryWorkspace(service);
  service.subscribe(workspace.syncConnection);
  await workspace.run(scope, 'seed graph', '{}', { nodes: 1000, relationships: 5000 });
  return { service, scope, workspace, calls };
}

it('expands both directions, self-loops and parallel edges once using full native entities', async () => {
  const incoming = node('c', ['Native'], { untouched: { native: true } });
  const { workspace, scope, service, calls } = await setup(async (call, consume) => {
    expect(call.text).toBe(expandStatement);
    expect(call.parameters.nodeId).toBe('a');
    expect(isInt(call.parameters.limit) && call.parameters.limit.toString()).toBe('26');
    consume(row(node('a'), node('b'), relationship('out', 'a', 'b')));
    consume(row(node('a'), incoming, relationship('in', 'c', 'a')));
    consume(row(node('a'), relationship('self', 'a', 'a')));
    consume(row(node('a'), node('b'), relationship('parallel', 'a', 'b')));
    consume(row(node('a'), node('b'), relationship('out', 'a', 'b')));
    return summary();
  });
  await workspace.explore(scope, { kind: 'expand', nodeId: 'a' });
  expect([...workspace.getSnapshot().nodes.keys()].sort()).toEqual(['a', 'b', 'c']);
  expect(workspace.getSnapshot().relationships.size).toBe(4);
  expect(workspace.getSnapshot().relationships.get('in')).toMatchObject({ startNodeElementId: 'c', endNodeElementId: 'a' });
  expect(workspace.getSnapshot().nodes.get('c')?.properties).toBe(incoming.properties);
  expect(calls.filter((call) => call.mode === 'WRITE')).toHaveLength(1);
  await service.dispose();
});

it('constrains canvas and node reveal to the visible endpoint snapshot', async () => {
  const { workspace, scope, service, calls } = await setup(async (_call, consume) => {
    consume(row(node('a'), node('b'), relationship('ab', 'a', 'b')));
    consume(row(node('a'), relationship('self', 'a', 'a')));
    consume(row(node('b'), node('c'), relationship('bc', 'b', 'c')));
    consume(row(node('a'), node('outside'), relationship('outside', 'a', 'outside')));
    return summary();
  }, ['a', 'b', 'c']);
  await workspace.explore(scope, { kind: 'reveal', nodeId: 'a' });
  expect([...workspace.getSnapshot().relationships.keys()]).toEqual(['ab', 'self']);
  expect(workspace.getSnapshot().nodes.size).toBe(3);
  expect(calls[1]).toMatchObject({ text: revealStatement, mode: 'READ', parameters: { visibleIds: ['a', 'b', 'c'], nodeId: 'a' } });
  await workspace.explore(scope, { kind: 'reveal' });
  expect(workspace.getSnapshot().relationships.size).toBe(3);
  expect(calls[2]?.parameters.nodeId).toBeNull();
  expect(calls[2]?.parameters.excludedIds).toEqual(['ab', 'self']);
  await service.dispose();
});

it('uses a lookahead and excludes already visible relationships when loading another page', async () => {
  const { workspace, scope, service } = await setup(async (call, consume) => {
    const excluded = call.parameters.excludedIds as string[];
    let count = 0;
    for (let index = 0; index < 30 && count < 26; index++) {
      const id = `r${index}`;
      if (excluded.includes(id)) continue;
      consume(row(node('a'), node(`n${index}`), relationship(id, 'a', `n${index}`))); count++;
    }
    return summary();
  });
  await workspace.explore(scope, { kind: 'expand', nodeId: 'a' });
  expect(workspace.getSnapshot().relationships.size).toBe(25);
  expect(workspace.getSnapshot().nodes.has('n25')).toBe(false);
  expect(workspace.getSnapshot().exploration.hasMore).toBe(true);
  await workspace.explore(scope, { kind: 'expand', nodeId: 'a' });
  expect(workspace.getSnapshot().relationships.size).toBe(30);
  expect(workspace.getSnapshot().exploration.hasMore).toBe(false);
  await service.dispose();
});

it('adds edges and missing endpoints atomically within budgets and supports a higher-limit retry', async () => {
  const { workspace, scope, service } = await setup(async (_call, consume) => {
    consume(row(node('a'), node('b'), relationship('ab', 'a', 'b')));
    consume(row(node('a'), node('c'), relationship('ac', 'a', 'c')));
    return summary();
  });
  workspace.setExplorationBudget({ nodes: 1, relationships: 10 });
  await workspace.explore(scope, { kind: 'expand', nodeId: 'a' });
  expect(workspace.getSnapshot().nodes.size).toBe(1);
  expect(workspace.getSnapshot().relationships.size).toBe(0);
  expect(workspace.getSnapshot().exploration.budgetBlocked).toBe(true);
  workspace.setExplorationBudget({ nodes: 0, relationships: 10 });
  expect(workspace.getSnapshot().exploration.budgetError).toContain('positive safe integers');
  expect(workspace.getSnapshot().explorationBudget.nodes).toBe(1);
  workspace.setExplorationBudget({ nodes: 2, relationships: 1 });
  expect(workspace.getSnapshot().exploration.budgetError).toBeNull();
  await workspace.explore(scope, { kind: 'expand', nodeId: 'a' });
  expect([...workspace.getSnapshot().nodes.keys()]).toEqual(['a', 'b']);
  expect(workspace.getSnapshot().nodes.has('c')).toBe(false);
  workspace.setExplorationBudget({ nodes: 3, relationships: 2 });
  await workspace.explore(scope, { kind: 'expand', nodeId: 'a' });
  expect(workspace.getSnapshot().relationships.size).toBe(2);
  await service.dispose();
});

it.each(['expand', 'reveal'] as const)('dismisses only from the view, clears invalid selection and discards late %s', async (kind) => {
  const gate = deferred<void>();
  let delay = false;
  const { workspace, scope, service, calls } = await setup(async (_call, consume) => {
    if (delay) await gate.promise;
    consume(row(node('a'), node('b'), relationship('ab', 'a', 'b'))); return summary();
  }, ['a', 'b']);
  await workspace.explore(scope, { kind, nodeId: 'a' });
  workspace.select({ kind: 'relationship', elementId: 'ab' });
  const count = calls.length;
  workspace.dismiss({ kind: 'relationship', elementId: 'ab' });
  expect(workspace.getSnapshot().nodes.size).toBe(2);
  expect(workspace.getSnapshot().selection).toBeNull();
  expect(calls).toHaveLength(count);
  // A subsequent explicit expansion may reveal a dismissed relationship again.
  await workspace.explore(scope, { kind, nodeId: 'a' });
  expect(workspace.getSnapshot().relationships.size).toBe(1);
  delay = true;
  const pending = workspace.explore(scope, { kind, nodeId: 'a' });
  workspace.dismiss({ kind: 'node', elementId: 'a' });
  gate.resolve(); await pending;
  expect([...workspace.getSnapshot().nodes.keys()]).toEqual(['b']);
  expect(workspace.getSnapshot().relationships.size).toBe(0);
  await service.dispose();
});

it('rejects old exploration after a query starts or the connection changes', async () => {
  const gate = deferred<void>();
  const { workspace, scope, service } = await setup(async (_call, consume) => {
    await gate.promise; consume(row(node('a'), node('late'), relationship('late', 'a', 'late'))); return summary();
  });
  const pending = workspace.explore(scope, { kind: 'expand', nodeId: 'a' });
  await workspace.run(scope, 'next graph', '{}', { nodes: 10, relationships: 10 });
  gate.resolve(); await pending;
  expect(workspace.getSnapshot().nodes.has('late')).toBe(false);
  const next = workspace.explore(scope, { kind: 'expand', nodeId: 'a' });
  service.disconnect(); await next;
  expect(workspace.getSnapshot().nodes.size).toBe(0);
  await service.dispose();
});

it.each(['expand', 'reveal'] as const)('discards partial failed %s reads, keeps query success, and retries only when requested', async (kind) => {
  let attempts = 0;
  const { workspace, scope, service } = await setup(async (_call, consume) => {
    attempts++; consume(row(node('a'), node('b'), relationship('ab', 'a', 'b')));
    if (attempts === 1) throw new Error('Read denied');
    return summary();
  }, ['a', 'b']);
  await workspace.explore(scope, { kind, nodeId: 'a' });
  expect(attempts).toBe(1);
  expect(workspace.getSnapshot()).toMatchObject({ phase: 'success', problem: null, exploration: { phase: 'error', message: 'Read denied' } });
  expect(workspace.getSnapshot().relationships.size).toBe(0);
  await workspace.explore(scope, { kind, nodeId: 'a' });
  expect(workspace.getSnapshot().relationships.size).toBe(1);
  await service.dispose();
});

it('samples an exact hostile label using a dynamic parameter, read routing and LIMIT 25', async () => {
  const label = 'Odd` \\u0060 ) MATCH (all) DETACH DELETE all //';
  const { workspace, scope, service, calls } = await setup(async (call, consume) => {
    expect(call.text).toBe(sampleLabelStatement);
    expect(call.parameters).toEqual({ label }); consume(row(node('sample', [label]))); return summary();
  });
  await workspace.sampleLabel(scope, label);
  expect(calls[1]?.mode).toBe('READ');
  expect([...workspace.getSnapshot().nodes.keys()]).toEqual(['sample']);
  expect(workspace.getSnapshot().resultSource).toContain(label);
  expect(workspace.getSnapshot().resultVersion).toBe(2);
  await service.dispose();
});

it.each(['canvas', 'node'] as const)('loads every %s reveal relationship in one read beyond both page and graph budgets', async (scopeKind) => {
  const visibleIds = ['a', 'b', 'c', ...Array.from({ length: 60 }, (_, index) => `neighbor:${index}`)];
  const { workspace, scope, service, calls } = await setup(async (call, consume) => {
    expect(call.text).toBe(revealStatement); expect(call.text).not.toMatch(/\bLIMIT\b/i);
    expect(call.parameters).not.toHaveProperty('limit');
    // More edges than the old 25-row page and default 5,000-edge display cap.
    for (let index = 0; index < 5100; index++) consume(row(node('a'), node('b'), relationship(`parallel:${index}`, 'a', 'b')));
    for (const id of visibleIds.slice(3)) consume(row(node('a'), node(id), relationship(`star:${id}`, 'a', id)));
    consume(row(node('b'), node('a'), relationship('incoming', 'b', 'a')));
    consume(row(node('a'), relationship('self', 'a', 'a')));
    consume(row(node('b'), node('c'), relationship('other', 'b', 'c')));
    consume(row(node('a'), node('outside'), relationship('outside', 'a', 'outside')));
    return summary();
  }, visibleIds);
  workspace.setExplorationBudget({ nodes: 1, relationships: 1 });
  workspace.select({ kind: 'node', elementId: 'a' });
  workspace.movePositions(new Map([['a', { x: 123, y: 456 }]]));
  const request = scopeKind === 'node' ? { kind: 'reveal' as const, nodeId: 'a' } : { kind: 'reveal' as const };
  const before = workspace.getSnapshot();
  await workspace.explore(scope, request);
  const result = workspace.getSnapshot();
  expect(result.relationships.size).toBe(scopeKind === 'node' ? 5162 : 5163);
  expect([...result.nodes.keys()]).toEqual(visibleIds);
  expect(result.selection).toEqual(before.selection); expect(result.positions).toBe(before.positions);
  expect(result.exploration).toMatchObject({ phase: 'success', hasMore: false, budgetBlocked: false });
  expect(result.exploration.message).toContain('are loaded');
  expect(calls.filter((call) => call.mode === 'READ')).toHaveLength(1);
  await workspace.explore(scope, request);
  expect(workspace.getSnapshot().relationships.size).toBe(result.relationships.size);
  expect(calls.at(-1)?.parameters.excludedIds).toHaveLength(result.relationships.size);
  await service.dispose();
});
