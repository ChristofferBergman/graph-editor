import type { ConnectionState } from '../neo4j/ConnectionService';

export interface GraphNode {
  elementId: string;
  labels: string[];
  properties: Record<string, unknown>;
}
export interface GraphRelationship {
  elementId: string;
  type: string;
  startNodeElementId: string;
  endNodeElementId: string;
  properties: Record<string, unknown>;
}
export interface GraphPosition { x: number; y: number }
export interface WorkspaceState {
  connectionGeneration: number;
  generation: number;
  nodes: ReadonlyMap<string, GraphNode>;
  relationships: ReadonlyMap<string, GraphRelationship>;
  selection: { kind: 'node' | 'relationship'; elementId: string } | null;
  positions: ReadonlyMap<string, GraphPosition>;
}
export function emptyWorkspace(connectionGeneration: number, generation = 0): WorkspaceState {
  return { connectionGeneration, generation, nodes: new Map(), relationships: new Map(), selection: null, positions: new Map() };
}
/** Clear before a new connection can receive graph data. */
export function scopeWorkspace(workspace: WorkspaceState, connection: ConnectionState): WorkspaceState {
  return workspace.connectionGeneration === connection.generation
    ? workspace : emptyWorkspace(connection.generation, workspace.generation + 1);
}
export function isWorkspaceCurrent(current: WorkspaceState, expected: Pick<WorkspaceState, 'generation' | 'connectionGeneration'>) {
  return current.generation === expected.generation && current.connectionGeneration === expected.connectionGeneration;
}
