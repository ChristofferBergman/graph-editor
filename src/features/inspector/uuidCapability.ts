import type { ConnectionScope } from '../../neo4j/ConnectionService';
import type { UuidCapability } from '../../neo4j/propertyCapabilities';
import { uuidRequirements } from '../../neo4j/propertyCapabilities';
import { containsUuid } from './binaryCodec';

/** A decoded stored UUID also proves this database/connection supports that value. */
export function uuidCapability(scope: ConnectionScope | null, properties: Record<string, unknown> = {}): UuidCapability {
  if (!scope) return { enabled: false, reason: 'Connect to a database to edit UUID properties.' };
  if (Object.values(properties).some(containsUuid)) return { enabled: true };
  return scope.uuid ?? { enabled: false, reason: uuidRequirements };
}
