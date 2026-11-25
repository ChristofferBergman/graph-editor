import { describe, expect, it } from 'vitest';
import { clientToWorld, DrawingGate } from './drawing';

describe('drawing completion boundary', () => {
  const ids = new Set(['demo:node:1', 'demo:node:2']);
  const rel = { id: 'nvl-preview', from: 'demo:node:1', to: 'demo:node:2' };

  it('accepts one completion, including intentional parallel edges on later gestures', () => {
    const gate = new DrawingGate();
    expect(gate.finish(rel, null, ids)).toBeNull();
    gate.start();
    expect(gate.finish(rel, null, ids)).toEqual({ kind: 'existing', from: rel.from, to: rel.to });
    expect(gate.finish(rel, null, ids)).toBeNull();
    gate.start();
    expect(gate.finish(rel, null, ids)?.kind).toBe('existing');
  });

  it('discards cancelled, abandoned and stale-source gestures', () => {
    const gate = new DrawingGate();
    gate.start();
    gate.cancel();
    expect(gate.finish(rel, null, ids)).toBeNull();
    gate.start();
    expect(gate.finish(null, null, ids)).toBeNull();
    gate.start();
    expect(gate.finish({ ...rel, from: 'preview:source' }, null, ids)).toBeNull();
  });

  it('accepts a new target without exporting its preview identity; rejects mismatches', () => {
    const gate = new DrawingGate();
    gate.start();
    expect(gate.finish({ ...rel, to: 'preview:node' }, { id: 'preview:node' }, ids))
      .toEqual({ kind: 'new', from: rel.from });
    gate.start();
    expect(gate.finish(rel, { id: 'preview:other' }, ids)).toBeNull();
    gate.start();
    expect(gate.finish({ ...rel, to: 'missing' }, null, ids)).toBeNull();
  });
});

it('converts viewport coordinates after zoom and pan, including an offset canvas', () => {
  expect(clientToWorld(
    { x: 730, y: 490 },
    { left: 250, top: 100, width: 800, height: 600 },
    2,
    { x: -20, y: 35 },
  )).toEqual({ x: 20, y: 80 });
});
