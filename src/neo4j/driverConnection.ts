import neo4j from 'neo4j-driver';
import type { Session } from 'neo4j-driver';
import type { ConnectionInput } from './connectionDetails';

export interface DatabaseInfo {
  database: string;
  server: string;
  cypher: '25';
}

/** A narrow seam for lifecycle tests; all real database access stays here. */
export interface DriverConnection {
  verifyConnectivity(database?: string): Promise<void>;
  inspect(database?: string): Promise<DatabaseInfo>;
  withReadSession<T>(database: string, work: (session: Session) => Promise<T>): Promise<T>;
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
        return { database: resolved, server: summary.server.agent ?? 'Neo4j (version not reported)', cypher: '25' };
      } finally { await session.close(); }
    },
    withReadSession,
    close: () => driver.close(),
  };
};
