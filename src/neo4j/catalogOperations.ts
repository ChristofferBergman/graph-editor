import type { ConnectionScope, ConnectionService } from './ConnectionService';

export type CatalogKind = 'labels' | 'relationshipTypes';
export const catalogStatements = {
  labels: 'CYPHER 25 CALL db.labels() YIELD label RETURN label',
  relationshipTypes: 'CYPHER 25 CALL db.relationshipTypes() YIELD relationshipType RETURN relationshipType',
};
export async function loadCatalog(service: ConnectionService, scope: ConnectionScope, kind: CatalogKind) {
  const names = new Set<string>();
  const key = kind === 'labels' ? 'label' : 'relationshipType';
  await service.runStatement(scope, catalogStatements[kind], {}, (record) => {
    const name: unknown = record.get(key);
    if (typeof name === 'string') names.add(name);
  }, 'READ');
  return [...names].sort();
}
