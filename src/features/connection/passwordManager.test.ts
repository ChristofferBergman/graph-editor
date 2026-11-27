// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { offerPasswordToManager } from './passwordManager';

const input = { url: 'bolt://localhost:7687', database: 'example', username: 'user', password: 'fixture-secret' };
function supported() {
  vi.stubGlobal('isSecureContext', true);
  const construct = vi.fn();
  class TestCredential implements Credential {
    readonly id: string; readonly type = 'password'; readonly password: string;
    constructor(data: { id: string; password: string; name?: string }) { construct(data); this.id = data.id; this.password = data.password; }
  }
  vi.stubGlobal('PasswordCredential', TestCredential);
  const store = vi.fn(async (credential: Credential) => credential);
  vi.stubGlobal('navigator', { credentials: { store } });
  return { store, construct };
}
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); sessionStorage.clear(); });
it('offers the username/password only to the browser-managed credential store', async () => {
  const { store, construct } = supported(); await offerPasswordToManager(input);
  expect(construct).toHaveBeenCalledExactlyOnceWith({ id: 'user', password: input.password, name: 'user · bolt://localhost:7687 · example' });
  expect(store).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'user', type: 'password' }));
  expect(localStorage.length).toBe(0); expect(sessionStorage.length).toBe(0);
});
it('falls back to native login hints without an API or a secure context', async () => {
  const { store } = supported(); vi.stubGlobal('PasswordCredential', undefined);
  await offerPasswordToManager(input); expect(store).not.toHaveBeenCalled();
  supported(); vi.stubGlobal('isSecureContext', false); await offerPasswordToManager(input);
  expect(navigator.credentials.store).not.toHaveBeenCalled();
});
it('treats denial and synchronous browser-policy errors as optional', async () => {
  const { store } = supported(); store.mockRejectedValueOnce(new DOMException('declined', 'NotAllowedError'));
  await expect(offerPasswordToManager(input)).resolves.toBeUndefined();
  store.mockImplementationOnce(() => { throw new Error('disabled'); });
  await expect(offerPasswordToManager(input)).resolves.toBeUndefined();
});
