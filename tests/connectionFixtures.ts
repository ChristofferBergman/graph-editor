import { vi } from 'vitest';
import type { DriverConnection, DatabaseInfo } from '../src/neo4j/driverConnection';

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

export function fakeDriver(info: DatabaseInfo = { database: 'home', server: 'Neo4j/2025.06.2', cypher: '25' }) {
  const connection: DriverConnection = {
    verifyConnectivity: vi.fn(async () => undefined),
    inspect: vi.fn(async () => info),
    withReadSession: async () => { throw new Error('No query operation configured'); },
    stream: async () => { throw new Error('No query stream configured'); },
    mutate: async () => { throw new Error('No mutation configured'); },
    close: vi.fn(async () => undefined),
  };
  return connection;
}
