// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { connectionPreferenceKey, readConnectionTarget, rememberConnectionTarget } from './connectionPreferences';
import { ConnectionService } from './ConnectionService';
import { fakeDriver } from '../../tests/connectionFixtures';

afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });
const input = { url: 'neo4j+s://example.databases.neo4j.io/', database: ' test ', username: 'private-user', password: 'private-password' };
it('remembers only the submitted URL and database and restores them without credentials or autoconnect', async () => {
  const service = new ConnectionService(() => fakeDriver());
  await service.connect(input); service.disconnect();
  expect({ ...localStorage }).toEqual({ [connectionPreferenceKey]: JSON.stringify({ version: 1, url: 'neo4j+s://example.databases.neo4j.io', database: 'test' }) });
  const factory = vi.fn(() => fakeDriver()), restored = new ConnectionService(factory);
  expect(restored.getSnapshot()).toMatchObject({ status: 'disconnected', scope: null, details: { url: 'neo4j+s://example.databases.neo4j.io', database: 'test', username: 'neo4j' } });
  expect(factory).not.toHaveBeenCalled();
  expect(JSON.stringify(restored.getSnapshot())).not.toContain(input.password);
});
it('preserves a blank database choice instead of persisting the resolved home database', async () => {
  const service = new ConnectionService(() => fakeDriver()); await service.connect({ ...input, database: '' });
  expect(service.getSnapshot().scope?.database).toBe('home'); expect(readConnectionTarget()?.database).toBe('');
});
it('ignores corrupt, outdated, mistyped and credential-bearing saved URLs', () => {
  for (const raw of ['broken', 'null', '[]', JSON.stringify({ version: 2, url: input.url, database: '' }), JSON.stringify({ version: 1, url: input.url, database: 42 }), JSON.stringify({ version: 1, url: 'bolt://user:secret@localhost:7687', database: '' }), JSON.stringify({ version: 1, url: 'https://example.org', database: '' })]) {
    localStorage.setItem(connectionPreferenceKey, raw); expect(readConnectionTarget()).toBeNull();
  }
});
it('tolerates unavailable reads/writes without preventing a verified connection', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('blocked', 'SecurityError'); });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  const service = new ConnectionService(() => fakeDriver());
  expect(service.getSnapshot().details.url).toBe('neo4j://localhost:7687');
  expect(await service.connect(input)).toBe(true);
});
it('rejects invalid submissions before persisting and never serializes extra input fields', async () => {
  const service = new ConnectionService(() => fakeDriver());
  await expect(service.connect({ ...input, url: 'bolt://user:secret@localhost:7687' })).rejects.toThrow('credentials');
  expect(localStorage.length).toBe(0);
  rememberConnectionTarget(input);
  expect(Object.keys(JSON.parse(localStorage.getItem(connectionPreferenceKey)!)).sort()).toEqual(['database', 'url', 'version']);
});
