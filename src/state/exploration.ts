import type { QueryGraph, DisplayBudget } from '../neo4j/queryTypes';
import type { ExplorationRequest } from '../neo4j/explorationOperations';
import type { WorkspaceState } from './workspace';

export interface ExplorationState {
  phase: 'idle' | 'loading' | 'success' | 'error';
  request: ExplorationRequest | null;
  message: string | null;
  hasMore: boolean;
  budgetBlocked: boolean;
  budgetError?: string | null;
}
export const emptyExploration = (): ExplorationState => ({ phase: 'idle', request: null, message: null, hasMore: false, budgetBlocked: false });

/** Add complete edges with their endpoints together; never create dangling visual edges. */
export function mergeExploration(current: WorkspaceState, incoming: QueryGraph, request: ExplorationRequest, budget: DisplayBudget) {
  const nodes = new Map(current.nodes);
  const relationships = new Map(current.relationships);
  let budgetBlocked = false;
  for (const [id, edge] of incoming.relationships) {
    const endpoints = [edge.startNodeElementId, edge.endNodeElementId];
    if (request.kind === 'expand' && !endpoints.includes(request.nodeId)) continue;
    if (request.kind === 'reveal' && (endpoints.some((endpoint) => !current.nodes.has(endpoint)) || (request.nodeId !== undefined && !endpoints.includes(request.nodeId)))) continue;
    if (endpoints.some((endpoint) => !nodes.has(endpoint) && !incoming.nodes.has(endpoint))) continue;
    const missing = [...new Set(endpoints)].filter((endpoint) => !nodes.has(endpoint));
    if (request.kind === 'expand' && (nodes.size + missing.length > budget.nodes || (!relationships.has(id) && relationships.size >= budget.relationships))) { budgetBlocked = true; continue; }
    for (const endpoint of missing) { const node = incoming.nodes.get(endpoint); if (node) nodes.set(endpoint, node); }
    relationships.set(id, edge);
  }
  return { nodes, relationships, budgetBlocked };
}
