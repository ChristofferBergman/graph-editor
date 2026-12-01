export interface UuidCapability { enabled: boolean; reason?: string }
export const uuidRequirements = 'Native UUID editing requires Neo4j 2026.08+ with block storage (Enterprise or supported Aura) and UUID-capable Bolt.';
export function uuidServerVersion(server: string): boolean {
  const version = /Neo4j\/(\d{4})\.(\d{1,2})/.exec(server);
  return !!version && (Number(version[1]) > 2026 || Number(version[1]) === 2026 && Number(version[2]) >= 8);
}
export const uuidProbe = "CYPHER 25 RETURN uuid('00000000-0000-0000-0000-000000000000') AS value";
export const storeProbe = 'SHOW DATABASES YIELD name, store WHERE name = $database RETURN store';
