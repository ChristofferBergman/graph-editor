import { ConnectionService, StaleConnectionError } from './ConnectionService';
import type { ConnectionScope } from './ConnectionService';
import { GraphExtractor } from './extractGraph';
import type { DisplayBudget, QueryOutcome, StatementRequest, StatementSummary } from './queryTypes';
import { isNode } from 'neo4j-driver';

const endpointQuery = 'CYPHER 25 MATCH (n) WHERE elementId(n) IN $elementIds RETURN n';

async function hydrate(service: ConnectionService, scope: ConnectionScope, extractor: GraphExtractor, current: () => boolean) {
  const ids = extractor.missingEndpoints();
  const requested = new Set(ids);
  const notices: string[] = [];
  try {
    for (let offset = 0; offset < ids.length; offset += 250) {
      if (!current() || !service.isCurrent(scope)) throw new StaleConnectionError();
      await service.runStatement(scope, endpointQuery, { elementIds: ids.slice(offset, offset + 250) }, (record) => {
        if (!current() || !service.isCurrent(scope)) return;
        // Only requested canonical nodes may enter the graph from this read.
        record.forEach((value: unknown) => {
          if (isNode(value) && requested.has(value.elementId)) extractor.consume(value);
        });
      }, 'READ');
    }
  } catch (error) {
    if (error instanceof StaleConnectionError || !current() || !service.isCurrent(scope)) throw new StaleConnectionError();
    notices.push('The query succeeded, but loading relationship endpoints failed. Use Refresh endpoints to retry this read.');
  }
  return notices;
}

export async function executeQuery(service: ConnectionService, scope: ConnectionScope, request: StatementRequest, budget: DisplayBudget, current: () => boolean, onSummary: (summary: StatementSummary) => void = () => undefined, mode: 'READ' | 'WRITE' = 'WRITE'): Promise<QueryOutcome> {
  const extractor = new GraphExtractor(budget);
  let records = 0;
  const summary = await service.runStatement(scope, request.text, request.parameters, (record) => {
    records++;
    if (!current() || !service.isCurrent(scope)) return;
    record.forEach((value: unknown) => extractor.consume(value));
  }, mode);
  onSummary(summary);
  if (!current() || !service.isCurrent(scope)) throw new StaleConnectionError();
  const notices = await hydrate(service, scope, extractor, current);
  if (!current() || !service.isCurrent(scope)) throw new StaleConnectionError();
  if (summary.sessionCleanupFailed) notices.push('The query succeeded, but its session reported a cleanup problem.');
  return { ...extractor.finish(), records, summary, notices, budget: { ...budget } };
}

export async function refreshEndpoints(service: ConnectionService, scope: ConnectionScope, previous: QueryOutcome, current: () => boolean): Promise<QueryOutcome> {
  const extractor = new GraphExtractor(previous.budget);
  extractor.restore({ nodes: previous.nodes, relationships: new Map([...previous.relationships, ...previous.pendingRelationships]) });
  extractor.truncated = previous.truncated;
  extractor.omittedValues = previous.omittedValues;
  extractor.hasGraphValues = previous.hasGraphValues;
  const notices = await hydrate(service, scope, extractor, current);
  if (!current() || !service.isCurrent(scope)) throw new StaleConnectionError();
  return { ...previous, ...extractor.finish(), notices };
}
