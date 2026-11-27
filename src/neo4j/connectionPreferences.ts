import { validateConnectionTarget } from './connectionDetails';
import type { ConnectionTarget } from './connectionDetails';

export const connectionPreferenceKey = 'neo4j-visual-editor.connection.v1';

export function readConnectionTarget(): ConnectionTarget | null {
  try {
    const raw = window.localStorage.getItem(connectionPreferenceKey);
    const value: unknown = raw === null ? null : JSON.parse(raw);
    if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1 ||
      !('url' in value) || typeof value.url !== 'string' || !('database' in value) || typeof value.database !== 'string') return null;
    return validateConnectionTarget({ url: value.url, database: value.database });
  } catch { return null; /* Storage may be blocked, corrupt, or unavailable. */ }
}

/** Deliberate allowlist: never serialize a connection input or service snapshot. */
export function rememberConnectionTarget(input: ConnectionTarget) {
  try {
    const { url, database } = validateConnectionTarget(input);
    window.localStorage.setItem(connectionPreferenceKey, JSON.stringify({ version: 1, url, database }));
  } catch { /* Preferences must not prevent connecting. */ }
}
