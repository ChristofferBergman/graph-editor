import neo4j from 'neo4j-driver';
import { expect, it } from 'vitest';
import { propertyDisplay } from './propertyDisplay';

it('distinguishes blank strings, false, zero and exact 64-bit integers without altering values', () => {
  expect(propertyDisplay('')).toEqual({ type: 'String', text: '""' });
  expect(propertyDisplay(false)).toEqual({ type: 'Boolean', text: 'false' });
  expect(propertyDisplay(0)).toEqual({ type: 'Float', text: '0' });
  const integer = neo4j.int('9223372036854775807');
  expect(propertyDisplay(integer)).toEqual({ type: 'Integer', text: '9223372036854775807' });
  expect(integer.toString()).toBe('9223372036854775807');
  expect(propertyDisplay([integer])).toEqual({ type: 'List<Integer>', text: '[9223372036854775807]' });
});

it('formats native temporal, spatial, list and byte values, preserving unknown values', () => {
  const date = new neo4j.types.Date(2026, 11, 26);
  const point = new neo4j.types.Point(4326, 12.5, 55.5);
  expect(propertyDisplay(date)).toEqual({ type: 'Date', text: '2026-11-26' });
  expect(propertyDisplay(point)).toEqual({ type: 'Point', text: 'Point{crs=wgs-84, srid=4326, longitude=12.5, latitude=55.5}' });
  expect(propertyDisplay(new Int8Array([-1, 0, 127]))).toEqual({ type: 'Bytes', text: '3 bytes · ff 00 7f' });
  expect(propertyDisplay([])).toEqual({ type: 'List', text: '[]' });
  expect(propertyDisplay(Object.freeze({ native: true })).type).toBe('Unsupported');
});
