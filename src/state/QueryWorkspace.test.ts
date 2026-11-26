import { describe, expect, it, vi } from 'vitest';
import { ConnectionService } from '../neo4j/ConnectionService';
import { QueryWorkspace } from './QueryWorkspace';
import { deferred } from '../../tests/connectionFixtures';
import { fixtureConnection, node, relationship, row, summary, queryDriver } from '../../tests/queryFixtures';
import type { StatementSummary } from '../neo4j/queryTypes';
import type { StreamCall } from '../../tests/queryFixtures';

const budget = { nodes: 10, relationships: 10 };
async function setup(driver: ReturnType<typeof queryDriver>) {
  const connection = new ConnectionService(() => driver);
  await connection.connect(fixtureConnection);
  const workspace = new QueryWorkspace(connection);
  const unsubscribe = connection.subscribe(workspace.syncConnection);
  const scope = connection.getSnapshot().scope;
  if (!scope) throw new Error('Missing scope');
  return { connection, workspace, scope, close: async () => { unsubscribe(); await connection.dispose(); } };
}

describe('query result ownership', () => {
  it('submits exact text/directives once and serializes duplicate Run events', async () => {
    const pending = deferred<StatementSummary>();
    const stream = vi.fn(async (call: StreamCall) => { expect(call.mode).toBe('WRITE'); return pending.promise; });
    const { workspace, scope, close } = await setup(queryDriver(stream));
    const text = '  CYPHER 5 CREATE (:Example {name: $name})\n';
    const first = workspace.run(scope, text, '{"name":"Alice"}', budget);
    await workspace.run(scope, text, '{"name":"Alice"}', budget);
    expect(stream).toHaveBeenCalledTimes(1);
    expect(stream.mock.calls[0]?.[0]).toMatchObject({ text, mode: 'WRITE', parameters: { name: 'Alice' }, database: 'test-home' });
    pending.resolve(summary({ nodesCreated: 1 }));
    await first;
    expect(workspace.getSnapshot().outcome?.summary.updates.nodesCreated).toBe(1);
    expect(workspace.getSnapshot().phase).toBe('success');
    await close();
  });

  it('retains the previous graph on a partial-stream failure and replaces it on scalar/empty success', async () => {
    let attempt = 0;
    const { workspace, scope, close } = await setup(queryDriver(async (_call, consume) => {
      attempt++;
      if (attempt === 1) consume(row(node('committed')));
      if (attempt === 2) { consume(row(node('partial'))); throw Object.assign(new Error('bad syntax'), { code: 'Neo.ClientError.Statement.SyntaxError' }); }
      if (attempt === 3) consume(row(42));
      return summary();
    }));
    await workspace.run(scope, 'first', '{}', budget);
    await workspace.run(scope, 'failed', '{}', budget);
    expect([...workspace.getSnapshot().nodes.keys()]).toEqual(['committed']);
    expect(workspace.getSnapshot().problem?.code).toContain('SyntaxError');
    await workspace.run(scope, 'scalar', '{}', budget);
    expect(workspace.getSnapshot().nodes.size).toBe(0);
    expect(workspace.getSnapshot().outcome?.records).toBe(1);
    expect(workspace.getSnapshot().outcome?.hasGraphValues).toBe(false);
    await workspace.run(scope, 'empty', '{}', budget);
    expect(workspace.getSnapshot().outcome?.records).toBe(0);
    await close();
  });

  it('hydrates relationship-only results in a separate causal read without repeating the write', async () => {
    const calls: string[] = [];
    const { workspace, scope, close } = await setup(queryDriver(async (call, consume) => {
      calls.push(call.text);
      if (call.mode === 'WRITE') consume(row(relationship('r', 'a', 'b')));
      else { expect(call.parameters).toEqual({ elementIds: ['a', 'b'] }); consume(row(node('a'), node('b'))); }
      return summary(call.mode === 'WRITE' ? { relationshipsCreated: 1 } : {});
    }));
    await workspace.run(scope, 'CREATE ... RETURN r', '{}', budget);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toContain('elementId(n) IN $elementIds');
    expect(workspace.getSnapshot().relationships.size).toBe(1);
    expect(workspace.getSnapshot().nodes.size).toBe(2);
    await close();
  });

  it('retains successful write summaries if hydration fails; Refresh endpoints retries only reads', async () => {
    let reads = 0;
    let writes = 0;
    const { workspace, scope, close } = await setup(queryDriver(async (call, consume) => {
      if (call.mode === 'WRITE') { writes++; consume(row(relationship('r', 'a', 'b'))); }
      else if (++reads === 1) throw new Error('read denied');
      else consume(row(node('a'), node('b')));
      return summary(call.mode === 'WRITE' ? { relationshipsCreated: 1 } : {});
    }));
    await workspace.run(scope, 'write-once', '{}', budget);
    expect(workspace.getSnapshot().phase).toBe('success');
    expect(workspace.getSnapshot().outcome?.pendingRelationships.size).toBe(1);
    expect(workspace.getSnapshot().outcome?.summary.updates.relationshipsCreated).toBe(1);
    await workspace.refresh(scope);
    expect(workspace.getSnapshot().relationships.size).toBe(1);
    expect(writes).toBe(1);
    expect(reads).toBe(2);
    await close();
  });

  it('consumes all records at the display cap and keeps mixed-result notices', async () => {
    let records = 0;
    const { workspace, scope, close } = await setup(queryDriver(async (_call, consume) => {
      for (let index = 0; index < 500; index++) { consume(row({ nested: [node(String(index)), 0] })); records++; }
      return summary({ nodesCreated: 500 });
    }));
    await workspace.run(scope, 'write-large', '{}', { nodes: 2, relationships: 2 });
    expect(records).toBe(500);
    expect(workspace.getSnapshot().nodes.size).toBe(2);
    expect(workspace.getSnapshot().outcome).toMatchObject({ records: 500, truncated: true, omittedValues: true });
    expect(workspace.getSnapshot().outcome?.summary.updates.nodesCreated).toBe(500);
    await close();
  });

  it('does not submit invalid parameters/limits and handles disconnect while a write is pending', async () => {
    const pending = deferred<StatementSummary>();
    const stream = vi.fn(async () => pending.promise);
    const { workspace, connection, scope, close } = await setup(queryDriver(stream));
    await workspace.run(scope, 'query', '{"n":9007199254740993}', budget);
    await workspace.run(scope, 'query', '{}', { nodes: 0, relationships: 2 });
    expect(stream).not.toHaveBeenCalled();
    const running = workspace.run(scope, 'write', '{}', budget);
    connection.disconnect();
    expect(workspace.getSnapshot().scopeNotice).toContain('may have committed');
    pending.resolve(summary({ nodesCreated: 1 }));
    await running;
    expect(workspace.getSnapshot().nodes.size).toBe(0);
    expect(workspace.getSnapshot().phase).toBe('idle');
    expect(workspace.getSnapshot().scopeNotice).toContain('completed successfully');
    expect(workspace.getSnapshot().scopeNotice).toContain('nodesCreated: 1');
    await close();
  });

  it('keeps a confirmed write outcome when the connection changes during endpoint hydration', async () => {
    const pending = deferred<StatementSummary>();
    const readStarted = vi.fn();
    const { workspace, connection, scope, close } = await setup(queryDriver(async (call, consume) => {
      if (call.mode === 'WRITE') { consume(row(relationship('r', 'a', 'b'))); return summary({ relationshipsCreated: 1 }); }
      readStarted();
      return pending.promise;
    }));
    const running = workspace.run(scope, 'write-returning-r', '{}', budget);
    await vi.waitFor(() => expect(readStarted).toHaveBeenCalled());
    connection.disconnect();
    expect(workspace.getSnapshot().scopeNotice).toContain('completed successfully');
    expect(workspace.getSnapshot().scopeNotice).toContain('relationshipsCreated: 1');
    pending.resolve(summary());
    await running;
    expect(workspace.getSnapshot().nodes.size).toBe(0);
    await close();
  });
});
