import neo4j from 'neo4j-driver';
import type { Session } from 'neo4j-driver';
import type { ConnectionInput } from './connectionDetails';
import type { StatementSummary, RecordConsumer, QueryParameters } from './queryTypes';
import { MutationFailure, errorCode, errorMessage } from './mutationTypes';
import type { MutationResult, MutationTransaction } from './mutationTypes';
import { storeProbe, uuidProbe, uuidRequirements, uuidServerVersion } from './propertyCapabilities';
import type { UuidCapability } from './propertyCapabilities';

export interface DatabaseInfo {
  database: string;
  server: string;
  cypher: '25';
  uuid?: UuidCapability;
}

/** A narrow seam for lifecycle tests; all real database access stays here. */
export interface DriverConnection {
  verifyConnectivity(database?: string): Promise<void>;
  inspect(database?: string): Promise<DatabaseInfo>;
  withReadSession<T>(database: string, work: (session: Session) => Promise<T>): Promise<T>;
  stream(database: string, text: string, parameters: QueryParameters, consume: RecordConsumer, mode: 'READ' | 'WRITE'): Promise<StatementSummary>;
  mutate<T>(database: string, work: (tx: MutationTransaction) => Promise<T>): Promise<MutationResult<T>>;
  close(): Promise<void>;
}

export type DriverFactory = (input: ConnectionInput) => DriverConnection;

export const createDriverConnection: DriverFactory = (input) => {
  const driver = neo4j.driver(input.url, neo4j.auth.basic(input.username, input.password), {
    connectionTimeout: 10_000,
    connectionAcquisitionTimeout: 15_000,
    maxTransactionRetryTime: 0,
    disableAutoCommitRetries: true,
    telemetryDisabled: true,
    logging: { level: 'error', logger: () => undefined },
    userAgent: 'neo4j-visual-editor/0.1.0',
  });
  const bookmarks = neo4j.bookmarkManager();

  async function withReadSession<T>(database: string | undefined, work: (session: Session) => Promise<T>) {
    const session = driver.session({ database, defaultAccessMode: neo4j.session.READ, bookmarkManager: bookmarks, disableAutoCommitRetries: true });
    try { return await work(session); }
    finally { await session.close(); }
  }

  return {
    verifyConnectivity: async (database) => { await driver.verifyConnectivity({ database }); },
    inspect: async (database) => {
      // Read routing allows read-only accounts; this probe never changes graph data.
      const session = driver.session({ database, defaultAccessMode: neo4j.session.READ, bookmarkManager: bookmarks, disableAutoCommitRetries: true });
      try {
        const { summary } = await session.run('CYPHER 25 RETURN 1 AS connected');
        const resolved = summary.database.name;
        if (!resolved) throw new Error('The server did not report the selected database. Enter an explicit database name and retry.');
        const server = summary.server.agent ?? 'Neo4j (version not reported)';
        // Optional capability reads must never prevent an otherwise valid connection.
        let uuid: UuidCapability | undefined;
        if (uuidServerVersion(server)) {
          try {
            const storage = await session.run(storeProbe, { database: resolved });
            const store: unknown = storage.records[0]?.get('store');
            if (typeof store !== 'string' || !store.startsWith('block-')) uuid = { enabled: false, reason: 'UUID storage requires block format for this database.' };
            else {
              const probe = await session.run(uuidProbe);
              uuid = neo4j.isUUID(probe.records[0]?.get('value')) ? { enabled: true } : { enabled: false, reason: 'The connection did not return a native UUID. Check driver/Bolt support.' };
            }
          } catch { uuid = { enabled: false, reason: `UUID support could not be verified with read-only metadata queries. ${uuidRequirements}` }; }
        }
        return { database: resolved, server, cypher: '25', ...(uuid ? { uuid } : {}) };
      } finally { await session.close(); }
    },
    withReadSession,
    mutate: async (database, work) => {
      const session = driver.session({ database, defaultAccessMode: neo4j.session.WRITE, bookmarkManager: bookmarks, disableAutoCommitRetries: true });
      let tx;
      let value;
      let committing = false;
      try {
        tx = await session.beginTransaction();
        value = await work(tx);
        committing = true;
        await tx.commit();
      } catch (error) {
        if (tx && !committing) { try { await tx.rollback(); } catch { /* No commit was requested. */ } }
        try { await session.close(); } catch { /* Keep the mutation failure. */ }
        if (!committing) throw error;
        throw new MutationFailure(errorMessage(error), errorCode(error)?.startsWith('Neo.ClientError.') ? 'rejected' : 'unknown', errorCode(error), value);
      }
      let cleanupFailed = false;
      try { await session.close(); } catch { cleanupFailed = true; }
      return { value, cleanupFailed };
    },
    stream: async (database, text, parameters, consume, mode) => {
      const session = driver.session({ database, defaultAccessMode: mode, bookmarkManager: bookmarks, disableAutoCommitRetries: true, fetchSize: 250 });
      let completion: StatementSummary;
      try {
        const result = session.run(text, parameters);
        for await (const record of result) consume(record);
        const summary = await result.summary();
        completion = {
          updates: Object.fromEntries(Object.entries(summary.counters.updates()).filter(([, count]) => count !== 0)),
          systemUpdates: summary.counters.systemUpdates(), containsUpdates: summary.counters.containsUpdates(),
          queryType: summary.queryType, sessionCleanupFailed: false,
        };
      } catch (error) {
        try { await session.close(); } catch { /* Keep the execution error. */ }
        throw error;
      }
      // A final summary confirms success even if session cleanup subsequently fails.
      try { await session.close(); } catch { completion.sessionCleanupFailed = true; }
      return completion;
    },
    close: () => driver.close(),
  };
};
