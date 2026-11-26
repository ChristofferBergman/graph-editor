import { describe, expect, it } from 'vitest';
import neo4j from 'neo4j-driver';
import { GraphExtractor } from './extractGraph';
import { node, relationship } from '../../tests/queryFixtures';
import { parseParameters } from './parameters';
import { visualizeGraph } from '../features/graph/visualization';

describe('native graph extraction', () => {
  it('walks nested lists/maps and paths, deduplicates by kind/elementId, and preserves native values', () => {
    const precise = neo4j.int('9223372036854775807');
    const date = new neo4j.types.Date(2025, 6, 1);
    const point = new neo4j.types.Point(4326, 18.06, 59.33);
    const properties = { precise, date, point, list: [precise], id: 'application-id' };
    const alice = node('a', ['Person'], properties);
    const bob = node('b');
    const edge = relationship('a', 'a', 'b'); // Same text ID across entity kinds.
    const path = new neo4j.types.Path(alice, bob, [new neo4j.types.PathSegment(alice, edge, bob)]);
    const extractor = new GraphExtractor({ nodes: 10, relationships: 10 });
    extractor.consume({ nested: [alice, { path }, edge, [bob]], scalar: precise, nullValue: null });
    const graph = extractor.finish();
    expect([...graph.nodes.keys()]).toEqual(['a', 'b']);
    expect([...graph.relationships.keys()]).toEqual(['a']);
    expect(graph.nodes.get('a')?.properties).toBe(properties);
    expect(graph.nodes.get('a')?.properties.precise).toBe(precise);
    expect(graph.nodes.get('a')?.properties.date).toBe(date);
    expect(graph.nodes.get('a')?.properties.point).toBe(point);
    expect(graph.omittedValues).toBe(true);
    expect(graph.nodes.has('99')).toBe(false);
    const visual = visualizeGraph(graph, null);
    expect(visual.nodes[0]?.id).toBe('node:a');
    expect(visual.relationships[0]).toMatchObject({ id: 'relationship:a', from: 'node:a', to: 'node:b' });
  });

  it('retains self-loops/parallel edges and updates duplicate canonical entities', () => {
    const extractor = new GraphExtractor({ nodes: 1, relationships: 3 });
    extractor.consume([node('a'), relationship('loop', 'a', 'a'), relationship('parallel', 'a', 'a'), node('a', ['Updated'], { changed: false })]);
    expect(extractor.nodes.get('a')?.labels).toEqual(['Updated']);
    expect(extractor.finish().relationships.size).toBe(2);
    expect(extractor.truncated).toBe(false);
  });

  it('keeps bounded entities, reserves endpoint capacity, and never fabricates endpoint nodes', () => {
    const extractor = new GraphExtractor({ nodes: 2, relationships: 2 });
    extractor.consume([relationship('ab', 'a', 'b'), relationship('cd', 'c', 'd'), relationship('extra', 'e', 'f')]);
    expect(extractor.missingEndpoints()).toEqual(['a', 'b']);
    expect(extractor.nodes.size).toBe(0);
    expect(extractor.finish().pendingRelationships.size).toBe(1);
    extractor.consume([node('a'), node('b'), node('overflow')]);
    expect(extractor.finish().relationships.size).toBe(1);
    expect(extractor.nodes.size).toBe(2);
    expect(extractor.truncated).toBe(true);
  });

  it('treats native values as atomic, tolerates empty containers/cycles, and separates null', () => {
    const cycle: unknown[] = [];
    cycle.push(cycle, null, []);
    const extractor = new GraphExtractor({ nodes: 3, relationships: 3 });
    extractor.consume(cycle);
    expect(extractor.omittedValues).toBe(false);
    extractor.consume(new neo4j.types.Point(4326, 1, 2));
    expect(extractor.nodes.size).toBe(0);
    expect(extractor.omittedValues).toBe(true);
    expect(extractor.hasGraphValues).toBe(false);
  });
});

describe('JSON parameter validation', () => {
  it.each(['{"n":9007199254740993}', '{"nested":[-9007199254740993]}', '{"n":1e20}', '{"n":1e400}'])('rejects unsafe numeric input %s', (text) => {
    expect(() => parseParameters(text)).toThrow('safe range');
  });
  it.each(['null', '[]', '2', '"text"', '{broken'])('requires an object: %s', (text) => {
    expect(() => parseParameters(text)).toThrow('JSON object');
  });
  it('preserves ordinary values, null, safe boundaries, and numeric-looking strings', () => {
    expect(parseParameters('{"max":9007199254740991,"big":"9223372036854775807","no":false,"zero":0,"blank":"","nil":null}'))
      .toEqual({ max: Number.MAX_SAFE_INTEGER, big: '9223372036854775807', no: false, zero: 0, blank: '', nil: null });
    expect(parseParameters('')).toEqual({});
  });
});
