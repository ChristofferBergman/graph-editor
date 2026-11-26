import { beforeEach, expect, it, vi } from 'vitest';
import { deferred } from '../../tests/connectionFixtures';

const mock = vi.hoisted(() => {
  const run = vi.fn();
  const closeSession = vi.fn(async () => undefined);
  const session = vi.fn(() => ({ run, close: closeSession }));
  const closeDriver = vi.fn(async () => undefined);
  const verify = vi.fn(async () => undefined);
  const driver = vi.fn(() => ({ session, close: closeDriver, verifyConnectivity: verify }));
  return { run, closeSession, session, closeDriver, verify, driver, bookmarks: {} };
});
vi.mock('neo4j-driver', () => ({ default: {
  driver: mock.driver,
  auth: { basic: (username: string, password: string) => ({ username, password }) },
  bookmarkManager: () => mock.bookmarks,
  session: { READ: 'READ' },
} }));

import { createDriverConnection } from './driverConnection';
import { ConnectionService, StaleConnectionError } from './ConnectionService';

const input = { url: 'neo4j+s://example.databases.neo4j.io', username: 'reader', password: 'fixture-only', database: '' };
beforeEach(() => {
  vi.clearAllMocks();
  mock.run.mockResolvedValue({ summary: { database: { name: 'home' }, server: { agent: 'Neo4j/2025.06.2' } } });
});

it('uses the unchanged TLS URL, memory auth, and no automatic transaction/session retries', async () => {
  const connection = createDriverConnection(input);
  expect(mock.driver).toHaveBeenCalledWith(input.url, { username: 'reader', password: input.password }, expect.objectContaining({
    maxTransactionRetryTime: 0, disableAutoCommitRetries: true, telemetryDisabled: true,
  }));
  const config = mock.driver.mock.calls[0];
  expect(config).toBeDefined();
  await connection.verifyConnectivity();
  expect(mock.verify).toHaveBeenCalledWith({ database: undefined });
  const info = await connection.inspect();
  expect(mock.session).toHaveBeenCalledWith({ database: undefined, defaultAccessMode: 'READ', bookmarkManager: mock.bookmarks, disableAutoCommitRetries: true });
  expect(mock.run).toHaveBeenCalledWith('CYPHER 25 RETURN 1 AS connected');
  expect(info).toEqual({ database: 'home', server: 'Neo4j/2025.06.2', cypher: '25' });
  expect(mock.closeSession).toHaveBeenCalledTimes(1);
  await connection.close();
  expect(mock.closeDriver).toHaveBeenCalledTimes(1);
});

it('closes the probe session after a rejected query or missing resolved database', async () => {
  const connection = createDriverConnection(input);
  mock.run.mockRejectedValueOnce(new Error('denied'));
  await expect(connection.inspect('selected')).rejects.toThrow('denied');
  expect(mock.closeSession).toHaveBeenCalledTimes(1);
  mock.run.mockResolvedValueOnce({ summary: { database: { name: undefined } } });
  await expect(connection.inspect()).rejects.toThrow('did not report');
  expect(mock.closeSession).toHaveBeenCalledTimes(2);
  await connection.close();
});

it('binds operation sessions to the resolved database and closes on failure', async () => {
  const connection = createDriverConnection(input);
  await expect(connection.withReadSession('resolved', async () => { throw new Error('query failed'); })).rejects.toThrow('query failed');
  expect(mock.session).toHaveBeenCalledWith({ database: 'resolved', defaultAccessMode: 'READ', bookmarkManager: mock.bookmarks, disableAutoCommitRetries: true });
  expect(mock.closeSession).toHaveBeenCalledTimes(1);
  await connection.close();
});

it('rejects an old operation result after disconnect, still closing its session', async () => {
  const service = new ConnectionService(createDriverConnection);
  await service.connect(input);
  const scope = service.getSnapshot().scope;
  if (!scope) throw new Error('Missing connection scope');
  const pending = deferred<string>();
  const result = service.withReadSession(scope, async () => pending.promise);
  service.disconnect();
  pending.resolve('old graph');
  await expect(result).rejects.toBeInstanceOf(StaleConnectionError);
  expect(mock.closeSession).toHaveBeenCalledTimes(2);
  await service.dispose();
});

it('treats a late read failure as stale after disconnect', async () => {
  const service = new ConnectionService(createDriverConnection);
  await service.connect(input);
  const scope = service.getSnapshot().scope;
  if (!scope) throw new Error('Missing connection scope');
  const pending = deferred<string>();
  const result = service.withReadSession(scope, async () => pending.promise);
  service.disconnect();
  pending.reject(new Error('old database failure'));
  await expect(result).rejects.toBeInstanceOf(StaleConnectionError);
  expect(mock.closeSession).toHaveBeenCalledTimes(2);
  await service.dispose();
});
