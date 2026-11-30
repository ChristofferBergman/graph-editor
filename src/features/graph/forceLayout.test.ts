import type { NVL } from '@neo4j-nvl/base';
import { expect, it, vi } from 'vitest';
import { pauseForce, resumeForce } from './forceLayout';

function instance() {
  const positions: ReturnType<NVL['getNodePositions']> = [{ id: 'a', x: 50, y: -80 }, { id: 'b', x: -20, y: 10 }, { id: 'c', x: 90, y: 100 }];
  const nvl = {
    getNodePositions: () => positions, getPan: () => ({ x: 700, y: -500 }),
    setLayout: vi.fn(), setNodePositions: vi.fn(), setPan: vi.fn(), pinNode: vi.fn(), unPinNode: vi.fn(),
  } satisfies Pick<NVL, 'getNodePositions' | 'getPan' | 'setLayout' | 'setNodePositions' | 'setPan' | 'pinNode' | 'unPinNode'>;
  return { nvl, positions };
}

it('restores manual pins after a drawing pause while allowing untouched nodes to move', () => {
  const { nvl, positions } = instance();
  pauseForce(nvl);
  resumeForce(nvl, positions, new Set(['a', 'c']));
  expect(nvl.setLayout.mock.calls).toEqual([['free'], ['d3Force']]);
  expect(nvl.pinNode.mock.calls).toEqual([['a'], ['c']]);
  expect(nvl.unPinNode).toHaveBeenCalledExactlyOnceWith(['b']);
  expect(nvl.setNodePositions).toHaveBeenLastCalledWith([
    { ...positions[0], pinned: true }, { ...positions[1], pinned: false }, { ...positions[2], pinned: true },
  ], true);
  expect(nvl.setPan).toHaveBeenLastCalledWith(700, -500);
});

it('releases only the requested node and wakes the simulation without touching another pin', () => {
  const { nvl, positions } = instance();
  resumeForce(nvl, positions.filter((node) => node.id === 'a'), new Set(['c']));
  expect(nvl.unPinNode).toHaveBeenCalledExactlyOnceWith(['a']);
  expect(nvl.pinNode).not.toHaveBeenCalled();
  expect(nvl.setNodePositions).toHaveBeenCalledExactlyOnceWith([{ id: 'a', x: 50, y: -80, pinned: false }], true);
  expect(nvl.setPan).toHaveBeenCalledWith(700, -500);
});
