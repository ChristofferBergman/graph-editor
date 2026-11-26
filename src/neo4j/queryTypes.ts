import type { Record as DriverRecord } from 'neo4j-driver';
import type { GraphNode, GraphRelationship } from '../state/workspace';

export type QueryParameters = Record<string, unknown>;

export interface DisplayBudget { nodes: number; relationships: number }
export const defaultDisplayBudget: DisplayBudget = { nodes: 1000, relationships: 5000 };
export function validateBudget(budget: DisplayBudget) {
  if (![budget.nodes, budget.relationships].every((value) => Number.isSafeInteger(value) && value >= 1)) {
    throw new Error('Display limits must be positive safe integers.');
  }
}
export interface StatementSummary {
  updates: Record<string, number>;
  systemUpdates: number;
  containsUpdates: boolean;
  queryType: string;
  sessionCleanupFailed: boolean;
}
export type RecordConsumer = (record: DriverRecord) => void;
export interface StatementRequest {
  text: string;
  parameters: QueryParameters;
}
export interface QueryGraph {
  nodes: ReadonlyMap<string, GraphNode>;
  relationships: ReadonlyMap<string, GraphRelationship>;
}
export interface ExtractedGraph extends QueryGraph {
  pendingRelationships: ReadonlyMap<string, GraphRelationship>;
  truncated: boolean;
  omittedValues: boolean;
  hasGraphValues: boolean;
}
export interface QueryOutcome extends ExtractedGraph {
  records: number;
  summary: StatementSummary;
  notices: string[];
  budget: DisplayBudget;
}
