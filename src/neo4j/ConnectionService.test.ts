import { describe, expect, it, vi } from 'vitest';
import { ConnectionService, StaleConnectionError } from './ConnectionService';
import { connectionProblem, validateConnection } from './connectionDetails';
import { deferred, fakeDriver } from '../../tests/connectionFixtures';
import type { DatabaseInfo } from './driverConnection';

const input = { url: 'neo4j+s://example.databases.neo4j.io', database: '', username: 'neo4j', password: 'only-in-memory' };

describe('connection ownership and generations', () => {
  it('verifies before ready, resolves blank database, and keeps secrets out of snapshots', async () => {
    const driver = fakeDriver();
    const pending = deferred<DatabaseInfo>();
    vi.spyOn(driver, 'inspect').mockReturnValue(pending.promise);
    const service = new ConnectionService(() => driver);
    const connecting = service.connect(input);
    expect(service.getSnapshot().status).toBe('connecting');
    await vi.waitFor(() => expect(driver.inspect).toHaveBeenCalledWith(undefined));
    expect(service.getSnapshot().scope).toBeNull();
    pending.resolve({ database: 'actual-home', server: 'Neo4j/2025.06.2', cypher: '25' });
    expect(await connecting).toBe(true);
    expect(service.getSnapshot().scope?.database).toBe('actual-home');
    expect(service.getSnapshot().details.database).toBe('');
    expect(JSON.stringify(service.getSnapshot())).not.toContain(input.password);
    await service.dispose();
    expect(driver.close).toHaveBeenCalledTimes(1);
    expect(service.getSnapshot().scope).toBeNull();
  });

  it('closes the old driver on reconnect and ignores its late success', async () => {
    const old = fakeDriver();
    const latest = fakeDriver({ database: 'other', server: 'Neo4j/2026.01', cypher: '25' });
    const waiting = deferred<DatabaseInfo>();
    vi.spyOn(old, 'inspect').mockReturnValue(waiting.promise);
    const factory = vi.fn().mockReturnValueOnce(old).mockReturnValueOnce(latest);
    const service = new ConnectionService(factory);
    const first = service.connect(input);
    await vi.waitFor(() => expect(old.inspect).toHaveBeenCalled());
    await service.connect({ ...input, database: 'other' });
    const current = service.getSnapshot();
    waiting.resolve({ database: 'old-home', server: 'old', cypher: '25' });
    expect(await first).toBe(false);
    expect(service.getSnapshot()).toBe(current);
    expect(old.close).toHaveBeenCalledTimes(1);
    expect(latest.verifyConnectivity).toHaveBeenCalledWith('other');
    await service.dispose();
  });

  it('ignores late failures after disconnect and closes a pending driver once', async () => {
    const driver = fakeDriver();
    const waiting = deferred<void>();
    vi.spyOn(driver, 'verifyConnectivity').mockReturnValue(waiting.promise);
    const service = new ConnectionService(() => driver);
    const first = service.connect(input);
    service.disconnect();
    waiting.reject(new Error(`failed with ${input.password}`));
    expect(await first).toBe(false);
    expect(driver.inspect).not.toHaveBeenCalled();
    expect(service.getSnapshot().status).toBe('disconnected');
    expect(service.getSnapshot().problem).toBeNull();
    await service.dispose();
    expect(driver.close).toHaveBeenCalledTimes(1);
  });

  it('closes failed drivers and redacts password echoes from errors', async () => {
    const driver = fakeDriver();
    vi.spyOn(driver, 'inspect').mockRejectedValue(Object.assign(new Error(`Denied ${input.password}`), { code: 'Neo.ClientError.Security.Unauthorized' }));
    const service = new ConnectionService(() => driver);
    expect(await service.connect(input)).toBe(false);
    expect(service.getSnapshot().status).toBe('failed');
    expect(service.getSnapshot().problem?.message).toBe('Denied [redacted]');
    expect(service.getSnapshot().problem?.hint).toContain('username');
    await service.dispose();
    expect(driver.close).toHaveBeenCalledTimes(1);
  });

  it('reports synchronous driver setup failures without retaining the password', async () => {
    const service = new ConnectionService(() => { throw new Error(`Setup ${input.password}`); });
    expect(await service.connect(input)).toBe(false);
    expect(service.getSnapshot().problem?.message).toBe('Setup [redacted]');
    await service.dispose();
  });

  it('rejects old scopes without opening a session', async () => {
    const driver = fakeDriver();
    const open = vi.spyOn(driver, 'withReadSession');
    const service = new ConnectionService(() => driver);
    await service.connect(input);
    const scope = service.getSnapshot().scope;
    if (!scope) throw new Error('Expected connected scope');
    expect(service.isCurrent(scope)).toBe(true);
    service.disconnect();
    await expect(service.withReadSession(scope, async () => 'value')).rejects.toBeInstanceOf(StaleConnectionError);
    expect(open).not.toHaveBeenCalled();
    await service.dispose();
  });
});

describe('connection validation and error display', () => {
  it.each(['neo4j', 'neo4j+s', 'neo4j+ssc', 'bolt', 'bolt+s', 'bolt+ssc'])('accepts the %s scheme without altering TLS settings', (scheme) => {
    expect(validateConnection({ ...input, url: `${scheme}://localhost:7687`, database: ' MyDb ' }).database).toBe('MyDb');
  });
  it.each(['https://example.com', 'neo4j://user:secret@localhost', 'bolt://localhost/mydb', 'bolt://localhost?token=secret', 'bad url'])('rejects invalid/credential-bearing URL %s', (url) => {
    expect(() => validateConnection({ ...input, url })).toThrow();
  });
  it('preserves password whitespace and requires credentials', () => {
    expect(validateConnection({ ...input, password: ' a ' }).password).toBe(' a ');
    expect(() => validateConnection({ ...input, password: '' })).toThrow('password');
    expect(() => validateConnection({ ...input, username: '' })).toThrow('username');
  });
  it('redacts escaped secrets, URI credentials and codes without rendering raw causes', () => {
    const password = 'a b\\c';
    const problem = connectionProblem(Object.assign(new Error(`Failed ${encodeURIComponent(password)} bolt://user:pass@host`), { code: password, cause: { password } }), password);
    expect(problem.message).toBe('Failed [redacted] bolt://[redacted]@host');
    expect(problem.code).toBe('[redacted]');
    expect(JSON.stringify(problem)).not.toContain(password);
  });
});
