import { GraphExtractor } from './extractGraph';
import type { ConnectionService, ConnectionScope } from './ConnectionService';
import type { MutationTransaction } from './mutationTypes';
import type { EntityPatch, EntitySelection, GraphEntity, InspectorDraft } from '../state/inspectorDraft';
import { buildPatch } from '../state/inspectorDraft';
import { propertyEqual, containsUnsupportedValue } from '../features/inspector/propertyCodec';
import type { QueryGraph } from './queryTypes';
import { containsUuid } from '../features/inspector/binaryCodec';
import { uuidCapability } from '../features/inspector/uuidCapability';

export const entityStatements = {
  readNode: 'CYPHER 25 MATCH (n) WHERE elementId(n)=$id RETURN n',
  readRelationship: 'CYPHER 25 MATCH (a)-[r]->(b) WHERE elementId(r)=$id RETURN a,r,b',
  saveNode: 'CYPHER 25 MATCH (n) WHERE elementId(n)=$id SET n += $patch FOREACH (key IN $removed | REMOVE n[key]) FOREACH (labelName IN $labelsAdded | SET n:$(labelName)) FOREACH (labelName IN $labelsRemoved | REMOVE n:$(labelName)) RETURN n',
  saveRelationship: 'CYPHER 25 MATCH (a)-[r]->(b) WHERE elementId(r)=$id SET r += $patch FOREACH (key IN $removed | REMOVE r[key]) RETURN a,r,b',
  replaceRelationship: 'CYPHER 25 MATCH (a)-[r]->(b) WHERE elementId(r)=$id CREATE (a)-[replacement:$($type)]->(b) FOREACH (key IN [k IN keys(r) WHERE NOT k IN $removed AND NOT k IN keys($patch)] | SET replacement[key]=r[key]) SET replacement += $patch DELETE r RETURN a,replacement,b',
  deleteNode: 'CYPHER 25 MATCH (n) WHERE elementId(n)=$id DETACH DELETE n RETURN $id AS deletedId',
  deleteRelationship: 'CYPHER 25 MATCH ()-[r]->() WHERE elementId(r)=$id DELETE r RETURN $id AS deletedId',
};
export class EntityConflict extends Error { constructor(message: string) { super(message); } }
export interface SavedEntity { graph: QueryGraph; previous: EntitySelection; selection: EntitySelection }
function extractor() { return new GraphExtractor({ nodes: 2, relationships: 1 }); }
async function graphQuery(tx: MutationTransaction, text: string, parameters: Record<string, unknown>) {
  const result = await tx.run(text, parameters);
  const graph = extractor();
  for (const record of result.records) record.forEach((value: unknown) => graph.consume(value));
  return graph.finish();
}
function requireEntity(graph: QueryGraph, selection: EntitySelection): GraphEntity {
  const entity = (selection.kind === 'node' ? graph.nodes : graph.relationships).get(selection.elementId);
  if (!entity) throw new EntityConflict('This entity no longer exists or is not accessible. Reload the graph to review it.');
  return entity;
}
function checkObservedChanges(original: GraphEntity, current: GraphEntity, delta: EntityPatch) {
  for (const key of [...Object.keys(delta.patch), ...delta.removed]) {
    if (containsUnsupportedValue(original.properties[key]) || containsUnsupportedValue(current.properties[key])) throw new EntityConflict(`Property “${key}” cannot be compared safely because the driver cannot decode its type. Upgrade the driver before changing or removing it.`);
    if (Object.hasOwn(original.properties, key) !== Object.hasOwn(current.properties, key) || !propertyEqual(original.properties[key], current.properties[key])) throw new EntityConflict(`Property “${key}” changed in the database. Reload and review before saving.`);
  }
  if ('labels' in original && 'labels' in current) for (const label of [...delta.labelsAdded, ...delta.labelsRemoved]) {
    if (original.labels.includes(label) !== current.labels.includes(label)) throw new EntityConflict(`Label “${label}” changed in the database. Reload and review before saving.`);
  }
  if ('type' in original && 'type' in current && (original.type !== current.type || original.startNodeElementId !== current.startNodeElementId || original.endNodeElementId !== current.endNodeElementId)) throw new EntityConflict('The relationship type or endpoints changed. Reload and review before saving.');
}
export async function saveEntity(service: ConnectionService, scope: ConnectionScope, draft: InspectorDraft, onPrepared: (saved: SavedEntity) => void = () => undefined) {
  const delta = buildPatch(draft);
  const capability = uuidCapability(scope, draft.original.properties);
  if (!capability.enabled && Object.values(delta.patch).some(containsUuid)) throw new EntityConflict(capability.reason ?? 'Native UUID editing is unavailable on this connection.');
  return service.mutate(scope, async (tx): Promise<SavedEntity> => {
    const previous = draft.selection;
    const before = await graphQuery(tx, previous.kind === 'node' ? entityStatements.readNode : entityStatements.readRelationship, { id: previous.elementId });
    checkObservedChanges(draft.original, requireEntity(before, previous), delta);
    const statement = previous.kind === 'node' ? entityStatements.saveNode : delta.type === null ? entityStatements.saveRelationship : entityStatements.replaceRelationship;
    const graph = await graphQuery(tx, statement, { id: previous.elementId, ...delta });
    const id = previous.kind === 'node' ? previous.elementId : [...graph.relationships.keys()][0];
    if (!id) throw new EntityConflict('The mutation did not return an entity. Nothing was committed.');
    const selection = { kind: previous.kind, elementId: id };
    requireEntity(graph, selection);
    if (previous.kind === 'relationship' && 'type' in draft.original) {
      const edge = graph.relationships.get(id);
      if (!edge || edge.startNodeElementId !== draft.original.startNodeElementId || edge.endNodeElementId !== draft.original.endNodeElementId || edge.type !== (delta.type ?? draft.original.type)) throw new EntityConflict('The returned relationship did not preserve its endpoints, direction and type. Nothing was committed.');
    }
    const saved = { graph, previous, selection };
    onPrepared(saved);
    return saved;
  });
}
export async function deleteEntity(service: ConnectionService, scope: ConnectionScope, target: EntitySelection) {
  return service.mutate(scope, async (tx) => {
    requireEntity(await graphQuery(tx, target.kind === 'node' ? entityStatements.readNode : entityStatements.readRelationship, { id: target.elementId }), target);
    const result = await tx.run(target.kind === 'node' ? entityStatements.deleteNode : entityStatements.deleteRelationship, { id: target.elementId });
    if (result.records.length !== 1) throw new EntityConflict('The entity disappeared before deletion. Nothing was committed by this operation.');
    return target;
  });
}
export async function readEntity(service: ConnectionService, scope: ConnectionScope, target: EntitySelection) {
  const graph = extractor();
  await service.runStatement(scope, target.kind === 'node' ? entityStatements.readNode : entityStatements.readRelationship, { id: target.elementId }, (record) => record.forEach((value: unknown) => graph.consume(value)), 'READ');
  return { graph: graph.finish(), entity: (target.kind === 'node' ? graph.nodes : graph.relationships).get(target.elementId) ?? null };
}
