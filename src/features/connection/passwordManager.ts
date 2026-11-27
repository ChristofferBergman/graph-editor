import type { ConnectionInput } from '../../neo4j/connectionDetails';

// PasswordCredential is a public, optional API absent from TypeScript's DOM lib.
// https://www.w3.org/TR/credential-management-1/#passwordcredential
declare global {
  interface Window {
    PasswordCredential?: new (data: { id: string; password: string; name?: string }) => Credential;
  }
}

/** Called only after verification. The browser owns consent, storage and autofill. */
export async function offerPasswordToManager(input: ConnectionInput): Promise<void> {
  try {
    if (!window.isSecureContext || !window.PasswordCredential || !navigator.credentials?.store) return;
    const credential = new window.PasswordCredential({
      id: input.username, password: input.password,
      name: `${input.username} · ${input.url}${input.database ? ` · ${input.database}` : ''}`,
    });
    await navigator.credentials.store(credential);
  } catch { /* Disabled/declined/unsupported password storage cannot fail a connection. */ }
}
