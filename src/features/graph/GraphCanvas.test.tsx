// @vitest-environment jsdom
import { useImperativeHandle } from 'react';
import type { Ref } from 'react';
import type { NVL } from '@neo4j-nvl/base';
import type { InteractiveNvlWrapperProps } from '@neo4j-nvl/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { emptyWorkspace } from '../../state/workspace';
import { GraphCanvas } from './GraphCanvas';

const mock = vi.hoisted(() => ({
  render: vi.fn<(props: InteractiveNvlWrapperProps) => void>(),
  nvl: { fit: vi.fn(), setZoom: vi.fn(), setLayout: vi.fn(), pinNode: vi.fn(), unPinNode: vi.fn(), setNodePositions: vi.fn(), getPan: () => ({ x: 0, y: 0 }), setPan: vi.fn(), getNodeById: (id: string) => ({ id }), getScale: () => 1, isLayoutMoving: () => false, getNodePositions: () => [{ id: 'node:a', x: 0, y: 0 }], getNodes: () => [{ id: 'node:a', size: 32, clientPosition: { x: 120, y: 90 } }] },
}));
// Adapter policies are tested here; real NVL gestures run in Chrome.
vi.mock('@neo4j-nvl/react', () => ({
  InteractiveNvlWrapper: ({ ref, ...props }: InteractiveNvlWrapperProps & { ref: Ref<Pick<NVL, 'fit' | 'setZoom' | 'getScale'>> }) => {
    useImperativeHandle(ref, () => mock.nvl);
    mock.render(props);
    return null;
  },
}));
let frames: Map<number, FrameRequestCallback>;
beforeEach(() => {
  vi.clearAllMocks();
  frames = new Map();
  let nextFrame = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(++nextFrame, callback); return nextFrame; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function setup() {
  const workspace = { ...emptyWorkspace(1), nodes: new Map([['a', { elementId: 'a', labels: ['Person'], properties: {} }]]) };
  return render(<GraphCanvas connected onConnect={vi.fn()} workspace={workspace} onSelect={vi.fn()} />);
}
function callbacks() {
  const props = mock.render.mock.lastCall?.[0];
  if (!props) throw new Error('NVL was not rendered');
  return props;
}
function finishLayout() { act(() => { callbacks().nvlCallbacks?.onLayoutDone?.(); }); }
function flushFrames() {
  act(() => {
    const pending = [...frames.values()]; frames.clear();
    pending.forEach((callback) => callback(0));
  });
}

it('fits the initial graph once, even when the force layout finishes repeatedly', () => {
  setup();
  finishLayout(); finishLayout(); flushFrames();
  expect(mock.nvl.fit).toHaveBeenCalledExactlyOnceWith(['node:a'], { animated: false });
  expect(screen.getByTestId('workspace-canvas').getAttribute('aria-busy')).toBe('false');
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
  finishLayout(); flushFrames();
  expect(mock.nvl.setZoom).toHaveBeenCalledWith(1.25);
  expect(mock.nvl.fit).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Fit graph' }));
  expect(mock.nvl.fit).toHaveBeenCalledTimes(2);
});

it.each(['Zoom in', 'wheel', 'pan', 'drag', 'Fit graph'])('respects %s before a queued initial fit', (action) => {
  setup(); finishLayout();
  const mouse = callbacks().mouseEventCallbacks;
  act(() => {
    if (action === 'wheel' && typeof mouse?.onZoomAndPan === 'function') mouse.onZoomAndPan(1.2, 0, 0, new WheelEvent('wheel'));
    else if (action === 'pan' && typeof mouse?.onPan === 'function') mouse.onPan({ x: 20, y: 30 }, new MouseEvent('mousemove'));
    else if (action === 'drag' && typeof mouse?.onDrag === 'function') mouse.onDrag([{ id: 'node:a' }], new MouseEvent('mousemove'));
    else fireEvent.click(screen.getByRole('button', { name: action }));
  });
  flushFrames(); finishLayout(); flushFrames();
  expect(mock.nvl.fit).toHaveBeenCalledTimes(action === 'Fit graph' ? 1 : 0);
  expect(screen.getByTestId('workspace-canvas').getAttribute('aria-busy')).toBe('false');
});

it('cancels a queued fit when the query result is removed', () => {
  const view = setup(); finishLayout();
  view.unmount(); flushFrames();
  expect(mock.nvl.fit).not.toHaveBeenCalled();
});

it('seeds new nodes once without pinning them or replaying saved coordinates on later renders', () => {
  const workspace = { ...emptyWorkspace(1), nodes: new Map([['a', { elementId: 'a', labels: [], properties: {} }]]), positions: new Map([['a', { x: 120, y: -80 }]]) };
  const onSelect = vi.fn();
  const view = render(<GraphCanvas connected onConnect={vi.fn()} workspace={workspace} onSelect={onSelect} />);
  flushFrames();
  expect(mock.nvl.setNodePositions).toHaveBeenCalledExactlyOnceWith([{ id: 'node:a', x: 120, y: -80, pinned: false }], true);
  expect(mock.nvl.unPinNode).toHaveBeenCalledWith(['node:a']);
  view.rerender(<GraphCanvas connected onConnect={vi.fn()} workspace={{ ...workspace, selection: { kind: 'node', elementId: 'a' }, positions: new Map([['a', { x: 400, y: 200 }]]) }} onSelect={onSelect} />);
  flushFrames();
  expect(mock.nvl.setNodePositions).toHaveBeenCalledTimes(1);
  expect(callbacks().positions).toBeUndefined();
  expect(callbacks().nodes[0]?.pinned).not.toBe(true);
});

it('clears the edge hover cue when creation locks and waits for a fresh hover when unlocked', () => {
  const workspace = { ...emptyWorkspace(1), nodes: new Map([['a', { elementId: 'a', labels: [], properties: {} }]]) };
  const props = { connected: true, onConnect: vi.fn(), workspace, onSelect: vi.fn() };
  const view = render(<GraphCanvas {...props} />);
  finishLayout(); flushFrames();
  const hover = callbacks().mouseEventCallbacks?.onHoverNodeMargin;
  if (typeof hover !== 'function') throw new Error('Missing margin hover callback');
  act(() => hover({ id: 'node:a' }, new MouseEvent('mousemove')));
  const ring = screen.getByTestId('relationship-drawing-hint');
  expect(ring.hidden).toBe(false);
  view.rerender(<GraphCanvas {...props} creationLocked />);
  expect(ring.hidden).toBe(true);
  expect(callbacks().mouseEventCallbacks?.onHoverNodeMargin).toBe(false);
  view.rerender(<GraphCanvas {...props} />);
  expect(ring.hidden).toBe(true);
  expect(mock.nvl.setNodePositions).not.toHaveBeenCalled();
});
