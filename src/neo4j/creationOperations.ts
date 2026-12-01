import type { ConnectionScope, ConnectionService } from './ConnectionService';
import { StaleConnectionError } from './ConnectionService';
import { GraphExtractor } from './extractGraph';
import type { QueryGraph, StatementSummary } from './queryTypes';
import type { GraphPosition, WorkspaceState } from '../state/workspace';

export type CreationRequest = { kind: 'node'; position: GraphPosition }
  | { kind: 'clone'; from: string; position: GraphPosition }
  | { kind: 'relationship'; from: string; to: string }
  | { kind: 'connectedNode'; from: string; position: GraphPosition };
export const creationStatements = {
  node: 'CYPHER 25 CREATE (n) RETURN n',
  clone: 'CYPHER 25 MATCH (source) WHERE elementId(source) = $from CREATE (copy) SET copy = properties(source) FOREACH (labelName IN labels(source) | SET copy:$(labelName)) RETURN copy',
  relationship: 'CYPHER 25 MATCH (source), (target) WHERE elementId(source) = $from AND elementId(target) = $to CREATE (source)-[r:UNNAMED]->(target) RETURN source, target, r',
  connectedNode: 'CYPHER 25 MATCH (source) WHERE elementId(source) = $from CREATE (target), (source)-[r:UNNAMED]->(target) RETURN source, target, r',
};
export const reconcileCreationStatement = 'CYPHER 25 MATCH (n) WHERE elementId(n) IN $nodeIds RETURN n UNION ALL MATCH (a)-[r]->(b) WHERE elementId(r) IN $relationshipIds RETURN [a,r,b] AS n';

export class CreationFailure extends Error {
  constructor(message: string, readonly outcome: 'rejected' | 'unknown' | 'committed', readonly candidates: QueryGraph, readonly code?: string) { super(message); }
}
export interface CreatedGraph extends QueryGraph {
  selection: NonNullable<WorkspaceState['selection']>;
  newNodeId: string | null;
  cleanupFailed: boolean;
}
export function canReconcile(request: CreationRequest, graph: QueryGraph) {
  return request.kind === 'node' || request.kind === 'clone' ? graph.nodes.size === 1 : graph.relationships.size === 1;
}
function resultGraph(request: CreationRequest, graph: QueryGraph, checkEmpty: boolean): Omit<CreatedGraph, 'cleanupFailed'> | null {
  if (request.kind === 'node' || request.kind === 'clone') {
    const node = [...graph.nodes.values()][0];
    if (!node || graph.nodes.size !== 1 || graph.relationships.size || (request.kind === 'clone' && node.elementId === request.from) || (request.kind === 'node' && checkEmpty && (node.labels.length || Object.keys(node.properties).length))) return null;
    return { ...graph, selection: { kind: 'node', elementId: node.elementId }, newNodeId: node.elementId };
  }
  const edge = [...graph.relationships.values()][0];
  if (!edge || graph.relationships.size !== 1 || edge.type !== 'UNNAMED' || edge.startNodeElementId !== request.from ||
    (request.kind === 'relationship' ? edge.endNodeElementId !== request.to : edge.endNodeElementId === request.from) ||
    !graph.nodes.has(edge.startNodeElementId) || !graph.nodes.has(edge.endNodeElementId) ||
    graph.nodes.size !== new Set([edge.startNodeElementId, edge.endNodeElementId]).size || (checkEmpty && Object.keys(edge.properties).length)) return null;
  const target = graph.nodes.get(edge.endNodeElementId);
  if (request.kind === 'connectedNode' && checkEmpty && target && (target.labels.length || Object.keys(target.properties).length)) return null;
  return { ...graph, selection: { kind: 'relationship', elementId: edge.elementId }, newNodeId: request.kind === 'connectedNode' ? edge.endNodeElementId : null };
}

/** One auto-commit transaction per fixed statement; retries are disabled in the driver. */
export async function createGraphData(service: ConnectionService, scope: ConnectionScope, request: CreationRequest): Promise<CreatedGraph> {
  const extractor = new GraphExtractor({ nodes: 2, relationships: 1 });
  let summary: StatementSummary;
  try {
    summary = await service.runStatement(scope, creationStatements[request.kind], request.kind === 'node' ? {} :
      request.kind === 'relationship' ? { from: request.from, to: request.to } : { from: request.from },
    (record) => record.forEach((value: unknown) => extractor.consume(value)), 'WRITE');
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : undefined;
    throw new CreationFailure(error instanceof Error ? error.message : 'Creation could not be completed.',
      error instanceof StaleConnectionError || code?.startsWith('Neo.ClientError.') ? 'rejected' : 'unknown', extractor.finish(), code);
  }
  const graph = extractor.finish();
  if (!summary.containsUpdates && !graph.nodes.size && !graph.relationships.size) throw new CreationFailure(request.kind === 'clone' ? 'The source node was not found. Refresh the graph before cloning.' : 'An endpoint was not found. Refresh the graph before creating this relationship.', 'rejected', graph);
  const created = resultGraph(request, graph, true);
  if (!created || extractor.truncated || !summary.containsUpdates) throw new CreationFailure('The statement completed, but its created entities could not be verified from the response. Check the saved result before creating again.', 'committed', graph);
  return { ...created, cleanupFailed: summary.sessionCleanupFailed };
}

/** Positive identity confirmation only. Missing entities never justify retrying a write. */
export async function reconcileCreation(service: ConnectionService, scope: ConnectionScope, request: CreationRequest, candidates: QueryGraph): Promise<CreatedGraph | null> {
  const extractor = new GraphExtractor({ nodes: 2, relationships: 1 });
  await service.runStatement(scope, reconcileCreationStatement,
    { nodeIds: [...candidates.nodes.keys()], relationshipIds: [...candidates.relationships.keys()] },
    (record) => record.forEach((value: unknown) => extractor.consume(value)), 'READ');
  const result = resultGraph(request, extractor.finish(), false);
  if (!result || [...candidates.nodes.keys()].some((id) => !result.nodes.has(id)) || [...candidates.relationships.keys()].some((id) => !result.relationships.has(id))) return null;
  return { ...result, cleanupFailed: false };
}
