export interface ConnectionDetails {
  url: string;
  database: string;
  username: string;
}

export interface ConnectionInput extends ConnectionDetails {
  password: string;
}

export const defaultConnectionDetails: ConnectionDetails = {
  url: 'neo4j://localhost:7687', database: '', username: 'neo4j',
};

const schemes = new Set(['neo4j:', 'neo4j+s:', 'neo4j+ssc:', 'bolt:', 'bolt+s:', 'bolt+ssc:']);

export type ConnectionTarget = Pick<ConnectionDetails, 'url' | 'database'>;

/** Also used to reject credentials or malformed URLs in browser preferences. */
export function validateConnectionTarget(input: ConnectionTarget): ConnectionTarget {
  let url: URL;
  try { url = new URL(input.url.trim()); }
  catch { throw new Error('Enter a connection URL such as neo4j://localhost:7687 or neo4j+s://your-instance.databases.neo4j.io.'); }
  if (!schemes.has(url.protocol) || !input.url.trim().startsWith(`${url.protocol}//`) || !url.hostname) {
    throw new Error('Use a neo4j:// or bolt:// URL, optionally with +s or +ssc for TLS.');
  }
  if (url.username || url.password) throw new Error('Enter credentials in the username and password fields, not in the URL.');
  if ((url.pathname && url.pathname !== '/') || url.search || url.hash) {
    throw new Error('Use a connection URL containing only the scheme, host and optional port. Enter the database in its own field.');
  }
  return { url: input.url.trim().replace(/\/$/, ''), database: input.database.trim() };
}

/** Validate before creating a driver or putting an address into visible state. */
export function validateConnection(input: ConnectionInput): ConnectionInput {
  const target = validateConnectionTarget(input);
  if (!input.username.trim()) throw new Error('Enter a username.');
  if (!input.password) throw new Error('Enter a password.');
  return {
    ...target, username: input.username.trim(), password: input.password,
  };
}

export interface ConnectionProblem { message: string; code?: string; hint: string }

/** Never put a raw driver error or its cause in React state or the console. */
export function connectionProblem(error: unknown, password: string): ConnectionProblem {
  const redact = (value: string) => {
    let safe = value;
    if (password) {
      for (const secret of new Set([password, encodeURIComponent(password), JSON.stringify(password).slice(1, -1)])) {
        safe = safe.replaceAll(secret, '[redacted]');
      }
    }
    return safe.replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, '$1[redacted]@').slice(0, 2000);
  };
  const message = error instanceof Error ? error.message : 'The connection could not be verified.';
  const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    ? redact(error.code) : undefined;
  const hint = code?.includes('Security')
    ? 'Check your username, password and access to the selected database.'
    : code?.includes('Statement.SyntaxError')
      ? 'This app targets Neo4j 2025.06 or newer with Cypher 25. Check the server version.'
      : 'Check the URL, database and server availability. The browser must reach the advertised Bolt WebSocket endpoint; TLS, certificates and local-network permissions can also affect access.';
  return { message: redact(message), code, hint };
}
