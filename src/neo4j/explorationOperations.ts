import { int } from 'neo4j-driver';
import { StaleConnectionError } from './ConnectionService';
import type { ConnectionService, ConnectionScope } from './ConnectionService';
import { GraphExtractor } from './extractGraph';
import type { QueryGraph } from './queryTypes';

export type ExplorationRequest = { kind: 'expand'; nodeId: string } | { kind: 'reveal'; nodeId?: string };
export const explorationPageSize = 25;
export const sampleLabelStatement = 'CYPHER 25 MATCH (n:$($label)) RETURN n LIMIT 25';
export const expandStatement = 'CYPHER 25 MATCH (source)-[r]-(neighbor) WHERE elementId(source) = $nodeId AND NOT elementId(r) IN $excludedIds RETURN DISTINCT r, startNode(r) AS a, endNode(r) AS b ORDER BY elementId(r) LIMIT $limit';
export const revealStatement = 'CYPHER 25 MATCH (a)-[r]->(b) WHERE elementId(a) IN $visibleIds AND elementId(b) IN $visibleIds AND NOT elementId(r) IN $excludedIds AND ($nodeId IS NULL OR elementId(a) = $nodeId OR elementId(b) = $nodeId) RETURN r, a, b';

export async function exploreGraph(service: ConnectionService, scope: ConnectionScope, request: ExplorationRequest, graph: QueryGraph, current: () => boolean) {
  const expanding = request.kind === 'expand';
  const extractor = new GraphExtractor(expanding ? { nodes: explorationPageSize * 2, relationships: explorationPageSize } : null);
  let count = 0;
  const parameters = { nodeId: request.nodeId ?? null, excludedIds: [...graph.relationships.keys()],
    visibleIds: [...graph.nodes.keys()], ...(expanding ? { limit: int(explorationPageSize + 1) } : {}) };
  await service.runStatement(scope, request.kind === 'expand' ? expandStatement : revealStatement, parameters, (record) => {
    if (!current() || !service.isCurrent(scope)) return;
    count++;
    if (expanding && count > explorationPageSize) return;
    record.forEach((value: unknown) => extractor.consume(value));
  }, 'READ');
  if (!current() || !service.isCurrent(scope)) throw new StaleConnectionError();
  return { ...extractor.finish(), hasMore: expanding && count > explorationPageSize };
}
