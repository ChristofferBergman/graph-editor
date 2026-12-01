import { beforeEach, expect, it, vi } from 'vitest';
import { deferred } from '../../tests/connectionFixtures';

const mock = vi.hoisted(() => {
  const run = vi.fn();
  const closeSession = vi.fn(async () => undefined);
  const commit = vi.fn(async () => undefined), rollback = vi.fn(async () => undefined);
  const beginTransaction = vi.fn(async () => ({ run, commit, rollback }));
  const session = vi.fn(() => ({ run, close: closeSession, beginTransaction }));
  const closeDriver = vi.fn(async () => undefined);
  const verify = vi.fn(async () => undefined);
  const driver = vi.fn(() => ({ session, close: closeDriver, verifyConnectivity: verify }));
  return { run, closeSession, session, closeDriver, verify, driver, commit, rollback, beginTransaction, bookmarks: {} };
});
vi.mock('neo4j-driver', async () => ({ default: {
  isUUID: (await vi.importActual<typeof import('neo4j-driver')>('neo4j-driver')).isUUID,
  driver: mock.driver,
  auth: { basic: (username: string, password: string) => ({ username, password }) },
  bookmarkManager: () => mock.bookmarks,
  session: { READ: 'READ', WRITE: 'WRITE' },
} }));

import { createDriverConnection } from './driverConnection';
import { ConnectionService, StaleConnectionError } from './ConnectionService';
import { storeProbe, uuidProbe, uuidServerVersion } from './propertyCapabilities';

const input = { url: 'neo4j+s://example.databases.neo4j.io', username: 'reader', password: 'fixture-only', database: '' };
beforeEach(() => {
  vi.clearAllMocks();
  mock.run.mockResolvedValue({ summary: { database: { name: 'home' }, server: { agent: 'Neo4j/2025.06.2' } } });
});

it.each([['Neo4j/2026.08', true], ['Neo4j/2026.10.1', true], ['Neo4j/2027.01', true], ['Neo4j/2026.07', false], ['Neo4j/5.26', false], ['unknown', false]])('recognizes UUID server support: %s', (server, supported) => {
  expect(uuidServerVersion(server)).toBe(supported);
});
it('enables UUID only after verifying block storage and native UUID transport without writes', async () => {
  const { uuid, Record } = await vi.importActual<typeof import('neo4j-driver')>('neo4j-driver');
  mock.run.mockResolvedValueOnce({ summary: { database: { name: 'home' }, server: { agent: 'Neo4j/2026.10' } } })
    .mockResolvedValueOnce({ records: [new Record(['store'], ['block-block-1.1'])] })
    .mockResolvedValueOnce({ records: [new Record(['value'], [uuid('00000000-0000-0000-0000-000000000000')])] });
  const result = await createDriverConnection(input).inspect();
  expect(result.uuid).toEqual({ enabled: true });
  expect(mock.run.mock.calls).toEqual([['CYPHER 25 RETURN 1 AS connected'], [storeProbe, { database: 'home' }], [uuidProbe]]);
  expect(mock.session).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ defaultAccessMode: 'READ' }));
  expect(mock.beginTransaction).not.toHaveBeenCalled();
});
it.each(['aligned', 'metadata denied', 'opaque'])('keeps the connection usable when UUID cannot be verified: %s', async (failure) => {
  const { Record, UnsupportedType } = await vi.importActual<typeof import('neo4j-driver')>('neo4j-driver');
  mock.run.mockResolvedValueOnce({ summary: { database: { name: 'home' }, server: { agent: 'Neo4j/2026.10' } } });
  if (failure === 'metadata denied') mock.run.mockRejectedValueOnce(new Error('Forbidden'));
  else mock.run.mockResolvedValueOnce({ records: [new Record(['store'], [failure === 'aligned' ? 'record-aligned-1.1' : 'block-block-1.1'])] });
  if (failure === 'opaque') mock.run.mockResolvedValueOnce({ records: [new Record(['value'], [new UnsupportedType('UUID', 6, 2, undefined)])] });
  const result = await createDriverConnection(input).inspect();
  expect(result).toMatchObject({ database: 'home', uuid: { enabled: false, reason: expect.any(String) } });
  expect(mock.closeSession).toHaveBeenCalledTimes(1);
  expect(mock.run).toHaveBeenCalledTimes(failure === 'opaque' ? 3 : 2);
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

it('streams an arbitrary auto-commit statement unchanged through completion without eager buffering', async () => {
  const neo = await vi.importActual<typeof import('neo4j-driver')>('neo4j-driver');
  let consumed = 0;
  const finalSummary = vi.fn(async () => ({ counters: {
    updates: () => ({ nodesCreated: 1, nodesDeleted: 0 }), containsUpdates: () => true, systemUpdates: () => 0,
  }, queryType: 'w' }));
  const eager = vi.fn(() => { throw new Error('Do not eagerly consume'); });
  mock.run.mockReturnValueOnce({
    async *[Symbol.asyncIterator]() { for (let index = 0; index < 600; index++) { consumed++; yield new neo.Record(['value'], [index]); } },
    summary: finalSummary, then: eager,
  });
  const connection = createDriverConnection(input);
  const text = '  CYPHER 5 CREATE (:Example {name: $name}) RETURN 1\n';
  const consume = vi.fn();
  const result = await connection.stream('resolved', text, { name: 'Alice' }, consume, 'WRITE');
  expect(mock.run).toHaveBeenCalledExactlyOnceWith(text, { name: 'Alice' });
  expect(mock.session).toHaveBeenCalledWith(expect.objectContaining({ database: 'resolved', defaultAccessMode: 'WRITE', disableAutoCommitRetries: true, fetchSize: 250 }));
  expect(consumed).toBe(600);
  expect(consume).toHaveBeenCalledTimes(600);
  expect(finalSummary).toHaveBeenCalledTimes(1);
  expect(eager).not.toHaveBeenCalled();
  expect(result.updates).toEqual({ nodesCreated: 1 });
  expect(mock.closeSession).toHaveBeenCalledTimes(1);
  await connection.close();
});

it('closes after a final-summary error and never retries the statement', async () => {
  mock.run.mockReturnValueOnce({ async *[Symbol.asyncIterator]() { yield { value: 1 }; }, summary: async () => { throw new Error('stream failed at completion'); } });
  const connection = createDriverConnection(input);
  await expect(connection.stream('resolved', 'CREATE ...', {}, () => undefined, 'WRITE')).rejects.toThrow('stream failed at completion');
  expect(mock.run).toHaveBeenCalledTimes(1);
  expect(mock.closeSession).toHaveBeenCalledTimes(1);
  await connection.close();
});

it('keeps confirmed success if closing the session fails after the summary', async () => {
  mock.run.mockReturnValueOnce({ async *[Symbol.asyncIterator]() { /* No records. */ }, summary: async () => ({ counters: {
    updates: () => ({ nodesCreated: 1 }), containsUpdates: () => true, systemUpdates: () => 0,
  }, queryType: 'w' }) });
  mock.closeSession.mockRejectedValueOnce(new Error('cleanup failed'));
  const connection = createDriverConnection(input);
  const result = await connection.stream('resolved', 'CREATE ...', {}, () => undefined, 'WRITE');
  expect(result).toMatchObject({ sessionCleanupFailed: true, updates: { nodesCreated: 1 } });
  expect(mock.run).toHaveBeenCalledTimes(1);
  await connection.close();
});

it('commits an explicit write transaction once and reports cleanup failure as committed success', async () => {
  const connection = createDriverConnection(input);
  mock.closeSession.mockRejectedValueOnce(new Error('cleanup'));
  const work = vi.fn(async () => 'saved');
  await expect(connection.mutate('resolved', work)).resolves.toEqual({ value: 'saved', cleanupFailed: true });
  expect(mock.session).toHaveBeenCalledWith(expect.objectContaining({ database: 'resolved', defaultAccessMode: 'WRITE', disableAutoCommitRetries: true }));
  expect(work).toHaveBeenCalledTimes(1); expect(mock.commit).toHaveBeenCalledTimes(1); expect(mock.rollback).not.toHaveBeenCalled();
});
it('rolls back work failures without requesting commit or retrying', async () => {
  const connection = createDriverConnection(input);
  const work = vi.fn(async () => { throw new Error('conflict'); });
  await expect(connection.mutate('resolved', work)).rejects.toThrow('conflict');
  expect(mock.rollback).toHaveBeenCalledTimes(1); expect(mock.commit).not.toHaveBeenCalled(); expect(work).toHaveBeenCalledTimes(1);
});
it('keeps lost commit acknowledgement uncertain and never repeats the work', async () => {
  const connection = createDriverConnection(input), candidate = { newElementId: 'replacement:1' };
  mock.commit.mockRejectedValueOnce(Object.assign(new Error('lost acknowledgement'), { code: 'ServiceUnavailable' }));
  const work = vi.fn(async () => candidate);
  await expect(connection.mutate('resolved', work)).rejects.toMatchObject({ outcome: 'unknown', candidate, code: 'ServiceUnavailable' });
  expect(work).toHaveBeenCalledTimes(1); expect(mock.commit).toHaveBeenCalledTimes(1); expect(mock.rollback).not.toHaveBeenCalled();
});
it('classifies a server constraint rejection at commit as rejected', async () => {
  const connection = createDriverConnection(input);
  mock.commit.mockRejectedValueOnce(Object.assign(new Error('constraint'), { code: 'Neo.ClientError.Schema.ConstraintValidationFailed' }));
  await expect(connection.mutate('resolved', async () => 'candidate')).rejects.toMatchObject({ outcome: 'rejected' });
  expect(mock.commit).toHaveBeenCalledTimes(1);
});
