import neo4j, { UnsupportedType } from 'neo4j-driver';
import type { Node, Relationship } from 'neo4j-driver';
import { node, row, summary, queryDriver } from './queryFixtures';
import type { DriverConnection } from '../src/neo4j/driverConnection';
import type { QueryParameters } from '../src/neo4j/queryTypes';
import { entityStatements as statements } from '../src/neo4j/entityOperations';
import { MutationFailure } from '../src/neo4j/mutationTypes';
import { creationStatements } from '../src/neo4j/creationOperations';

export function nativeRelationship(id: string, from = 'a', to = 'b', type = 'KNOWS', properties: Record<string, unknown> = {}) {
  return new neo4j.types.Relationship(neo4j.int(0), neo4j.int(0), neo4j.int(0), type, properties, id, from, to);
}
/** Disposable test double: clones state at BEGIN and publishes it only at COMMIT. No network or real writes. */
export function entityFixture(extended = false) {
  const nativeProperties = extended ? {
    uuid: neo4j.uuid('00112233-4455-6677-8899-aabbccddeeff'), uuids: [neo4j.uuid('00000000-0000-0000-0000-000000000000')],
    uuidString: '00112233-4455-6677-8899-aabbccddeeff', embedding: neo4j.vector(new Float32Array(1536)),
    future: new UnsupportedType('FutureType', 7, 0, undefined), long: 'abcdefghij'.repeat(1000),
  } : {};
  let nodes = new Map<string, Node>([
    ['a', node('a', ['Person'], { name: 'Alice', exact: neo4j.int('9223372036854775807'), flag: false, blank: '', zero: 0,
      date: new neo4j.types.Date(2026, 11, 27), datetime: new neo4j.types.DateTime(2026, 11, 27, 12, 30, 0, 123456789, 3600), point: new neo4j.types.Point(4326, 12.5, 55.5), list: [neo4j.int('9223372036854775807')], bytes: new Int8Array([1, -2]), ...nativeProperties })],
    ['b', node('b', ['Person'], { name: 'Bob' })], ['hidden', node('hidden')],
  ]);
  let edges = new Map<string, Relationship>([
    ['r', nativeRelationship('r', 'a', 'b', 'KNOWS', { exact: neo4j.int('9223372036854775807'), date: new neo4j.types.Date(2026, 11, 27), name: 'edge', ...(extended ? { ...nativeProperties, bytes: new Int8Array([0, -128, -1]) } : {}) })],
    ['hidden-edge', nativeRelationship('hidden-edge', 'a', 'hidden')],
  ]);
  const calls: { text: string; parameters: QueryParameters }[] = [];
  let commits = 0, rollbacks = 0, serial = 0;
  const controls = { failure: null as 'constraint' | 'authorization' | 'unknown' | null, delay: 0, queryDelay: 0, beforeRead: () => {} };
  function read(text: string, parameters: QueryParameters, ns = nodes, rs = edges) {
    const id = String(parameters.id);
    if (text === statements.readNode) return ns.has(id) ? [row(ns.get(id))] : [];
    const rel = rs.get(id);
    return rel ? [row(ns.get(rel.startNodeElementId), rel, ns.get(rel.endNodeElementId))] : [];
  }
  const driver: DriverConnection = {
    ...queryDriver(async (call, consume) => {
      if (call.text === creationStatements.clone) {
        calls.push({ text: call.text, parameters: call.parameters });
        const source = nodes.get(String(call.parameters.from));
        if (!source) return summary();
        if (controls.failure === 'constraint' || controls.failure === 'authorization') throw Object.assign(new Error(`Fixture ${controls.failure} rejected mutation`), { code: controls.failure === 'constraint' ? 'Neo.ClientError.Schema.ConstraintValidationFailed' : 'Neo.ClientError.Security.Forbidden' });
        const copy = node(`clone:${++serial}`, [...source.labels], { ...source.properties });
        if (controls.delay) await new Promise((resolve) => setTimeout(resolve, controls.delay));
        nodes.set(copy.elementId, copy); commits++; consume(row(copy));
        if (controls.failure === 'unknown') throw Object.assign(new Error('Lost clone acknowledgement'), { code: 'ServiceUnavailable' });
        return summary({ nodesCreated: 1 });
      }
      else if (call.text.includes('CALL db.labels()')) { for (const name of new Set(['Person', 'People', 'OtherPerson', ...[...nodes.values()].flatMap((n) => n.labels)])) consume(new neo4j.Record(['label'], [name])); }
      else if (call.text.includes('CALL db.relationshipTypes()')) { for (const name of new Set(['KNOWS', 'Knows', ...[...edges.values()].map((r) => r.type)])) consume(new neo4j.Record(['relationshipType'], [name])); }
      else if (call.text === statements.readNode || call.text === statements.readRelationship) for (const record of read(call.text, call.parameters)) consume(record);
      else {
        if (controls.queryDelay) await new Promise((resolve) => setTimeout(resolve, controls.queryDelay));
        consume(row([...nodes.values()].filter((n) => n.elementId !== 'hidden'), [...edges.values()].filter((r) => r.elementId !== 'hidden-edge')));
      }
      return summary();
    }),
    async mutate(_database, work) {
      controls.beforeRead();
      const ns = new Map(nodes), rs = new Map(edges);
      try {
        const value = await work({ run: async (text, parameters = {}) => {
          calls.push({ text, parameters });
          if (text === statements.readNode || text === statements.readRelationship) return { records: read(text, parameters, ns, rs) };
          if (controls.failure === 'constraint' || controls.failure === 'authorization') throw Object.assign(new Error(`Fixture ${controls.failure} rejected mutation`), { code: controls.failure === 'constraint' ? 'Neo.ClientError.Schema.ConstraintValidationFailed' : 'Neo.ClientError.Security.Forbidden' });
          const id = String(parameters.id);
          if (text === statements.deleteNode || text === statements.deleteRelationship) {
            const found = text === statements.deleteNode ? ns.delete(id) : rs.delete(id);
            if (text === statements.deleteNode) for (const [key, edge] of rs) if ([edge.startNodeElementId, edge.endNodeElementId].includes(id)) rs.delete(key);
            return { records: found ? [row(id)] : [] };
          }
          const patch = parameters.patch as Record<string, unknown>;
          const removed = parameters.removed as string[];
          const original = text === statements.saveNode ? ns.get(id) : rs.get(id);
          if (!original) return { records: [] };
          const properties = { ...original.properties, ...patch };
          for (const key of removed) delete properties[key];
          if (text === statements.saveNode && 'labels' in original) {
            const labels = new Set(original.labels);
            for (const name of parameters.labelsAdded as string[]) labels.add(name);
            for (const name of parameters.labelsRemoved as string[]) labels.delete(name);
            ns.set(id, node(id, [...labels], properties));
            return { records: [row(ns.get(id))] };
          }
          if (!('type' in original)) throw new Error('Expected relationship');
          const replacement = text === statements.replaceRelationship;
          const nextId = replacement ? `replacement:${++serial}` : id;
          const edge = nativeRelationship(nextId, original.startNodeElementId, original.endNodeElementId, replacement ? String(parameters.type) : original.type, properties);
          rs.delete(id); rs.set(nextId, edge);
          return { records: [row(ns.get(edge.startNodeElementId), edge, ns.get(edge.endNodeElementId))] };
        } });
        if (controls.delay) await new Promise((resolve) => setTimeout(resolve, controls.delay));
        nodes = ns; edges = rs; commits++;
        if (controls.failure === 'unknown') throw new MutationFailure('Fixture lost commit acknowledgement', 'unknown', 'ServiceUnavailable', value);
        return { value, cleanupFailed: false };
      } catch (error) { if (!(error instanceof MutationFailure && error.outcome === 'unknown')) rollbacks++; throw error; }
    },
  };
  if (extended) driver.inspect = async () => ({ database: 'test-home', server: 'Neo4j/2026.10', cypher: '25', uuid: { enabled: true } });
  return { driver, controls, calls, get nodes() { return nodes; }, get edges() { return edges; }, get commits() { return commits; }, get rollbacks() { return rollbacks; } };
}
