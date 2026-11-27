import neo4j from 'neo4j-driver';
import type { DriverConnection } from '../src/neo4j/driverConnection';
import type { RecordConsumer, StatementSummary, QueryParameters } from '../src/neo4j/queryTypes';

// The legacy constructor slots are fixture-only. Application code uses elementId exclusively.
export const node = (id: string, labels = ['Person'], properties: Record<string, unknown> = { name: id }) => new neo4j.types.Node(neo4j.int(99), labels, properties, id);
export const relationship = (id: string, from: string, to: string, type: string = 'KNOWS') => new neo4j.types.Relationship(neo4j.int(98), neo4j.int(99), neo4j.int(99), type, {}, id, from, to);
export const row = (...values: unknown[]) => new neo4j.Record(values.map((_, index) => String(index)), values);
export const summary = (updates: Record<string, number> = {}): StatementSummary => ({ updates, containsUpdates: Object.keys(updates).length > 0, systemUpdates: 0, queryType: Object.keys(updates).length ? 'w' : 'r', sessionCleanupFailed: false });
export interface StreamCall { database: string; text: string; parameters: QueryParameters; mode: 'READ' | 'WRITE' }
export function queryDriver(stream: (call: StreamCall, consume: RecordConsumer) => Promise<StatementSummary>): DriverConnection {
  return {
    verifyConnectivity: async () => undefined,
    inspect: async () => ({ database: 'test-home', server: 'Neo4j/2025.06.2', cypher: '25' }),
    withReadSession: async () => { throw new Error('Use the stream fixture'); },
    mutate: async () => { throw new Error('No mutation configured'); },
    stream: async (database, text, parameters, consume, mode) => stream({ database, text, parameters, mode }, consume),
    close: async () => undefined,
  };
}
export const fixtureConnection = { url: 'bolt://localhost:17687', database: '', username: 'fixture', password: 'fixture-only' };
