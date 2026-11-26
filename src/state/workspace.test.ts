import { expect, it } from 'vitest';
import neo4j from 'neo4j-driver';
import { emptyWorkspace, isWorkspaceCurrent, scopeWorkspace } from './workspace';
import { ConnectionService } from '../neo4j/ConnectionService';

it('clears entities, layout scope and selection when the connection/database changes', () => {
  const connection = new ConnectionService().getSnapshot();
  const workspace = {
    ...emptyWorkspace(0),
    nodes: new Map([['database-node', { elementId: 'database-node', labels: [], properties: { exact: neo4j.int('9223372036854775807') } }]]),
    selection: { kind: 'node', elementId: 'database-node' } as const,
  };
  expect(scopeWorkspace(workspace, connection)).toBe(workspace);
  const cleared = scopeWorkspace(workspace, { ...connection, generation: 1 });
  expect(cleared.nodes.size).toBe(0);
  expect(cleared.relationships.size).toBe(0);
  expect(cleared.selection).toBeNull();
  expect(isWorkspaceCurrent(cleared, workspace)).toBe(false);
  expect(isWorkspaceCurrent(cleared, cleared)).toBe(true);
});
