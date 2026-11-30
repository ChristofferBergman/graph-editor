import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { NVL, Node, Relationship } from '@neo4j-nvl/base';
import type { MouseEventCallbacks } from '@neo4j-nvl/react';
import type { CreationRequest } from '../../neo4j/creationOperations';
import type { GraphPosition } from '../../state/workspace';
import { clientToWorld, DrawingGate } from './drawing';
import { pauseForce, resumeForce } from './forceLayout';
import { useRelationshipDrawingHint } from './useRelationshipDrawingHint';

/** Keep temporary NVL entities out of canonical state and all database commands. */
export function useCreationDrawing({ nvl, nodes, relationships, enabled, onCreate, onTakeControl, onMove, onLayoutState, pinnedIds }: {
  nvl: RefObject<NVL | null>; nodes: Node[]; relationships: Relationship[]; enabled: boolean;
  onCreate: (request: CreationRequest) => void; onTakeControl: () => void;
  onMove: (positions: ReadonlyMap<string, GraphPosition>) => void;
  onLayoutState: (state: 'moving' | 'paused') => void;
  pinnedIds: RefObject<Set<string>>;
}) {
  const gate = useRef(new DrawingGate());
  const active = useRef(false);
  const canonical = useRef({ nodes, relationships });
  const instanceRef = useRef<NVL | null>(null);
  const [gesture, setGesture] = useState<'idle' | 'drawing' | 'moving'>('idle');
  const [drawingEnabled, setDrawingEnabled] = useState(true);
  const allowed = enabled && drawingEnabled;
  const { ring, onHover, clearHover } = useRelationshipDrawingHint(nvl, allowed && gesture === 'idle', nodes);
  const resetFrame = useRef<number | null>(null);
  const moveStart = useRef<ReadonlyMap<string, GraphPosition> | null>(null);
  const lifetime = useRef(0);
  useLayoutEffect(() => {
    canonical.current = { nodes, relationships }; instanceRef.current = nvl.current;
    return () => { instanceRef.current = null; };
  }, [nvl, nodes, relationships]);

  const clearPreview = useCallback(() => {
    const instance = instanceRef.current;
    if (!instance) return;
    const knownNodes = new Set(canonical.current.nodes.map((node) => node.id));
    const knownEdges = new Set(canonical.current.relationships.map((edge) => edge.id));
    const previewNodes = instance.getNodes().filter((node) => !knownNodes.has(node.id)).map((node) => node.id);
    const previewEdges = instance.getRelationships().filter((edge) => !knownEdges.has(edge.id)).map((edge) => edge.id);
    const currentLifetime = lifetime.current;
    // NVL's draw event still touches its temporary graph after the callback returns.
    queueMicrotask(() => {
      // React may replace the imperative wrapper handle without replacing NVL.
      if (lifetime.current !== currentLifetime) return;
      instanceRef.current?.removeRelationshipsWithIds(previewEdges);
      instanceRef.current?.removeNodesWithIds(previewNodes);
      if (instanceRef.current) { onLayoutState('moving'); resumeForce(instanceRef.current, instanceRef.current.getNodePositions().filter((node) => knownNodes.has(node.id)), pinnedIds.current); }
    });
  }, [onLayoutState, pinnedIds]);
  const cancel = useCallback(() => {
    clearHover();
    gate.current.cancel(); active.current = false;
    clearPreview(); setGesture('idle'); setDrawingEnabled(false);
    if (resetFrame.current !== null) cancelAnimationFrame(resetFrame.current);
    resetFrame.current = requestAnimationFrame(() => { resetFrame.current = null; setDrawingEnabled(true); });
  }, [clearPreview, clearHover]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape' && active.current) cancel(); };
    const blur = () => { clearHover(); if (active.current) cancel(); };
    const release = () => { queueMicrotask(() => { if (active.current) cancel(); }); };
    document.addEventListener('keydown', key);
    window.addEventListener('blur', blur);
    window.addEventListener('mouseup', release);
    const currentGate = gate.current;
    const currentActive = active;
    const currentLifetime = lifetime;
    return () => {
      currentLifetime.current++;
      document.removeEventListener('keydown', key); window.removeEventListener('blur', blur); window.removeEventListener('mouseup', release);
      currentGate.cancel(); currentActive.current = false;
      if (resetFrame.current !== null) cancelAnimationFrame(resetFrame.current);
    };
  }, [cancel, clearHover]);
  useEffect(() => { if (!enabled && active.current) cancel(); }, [enabled, cancel]);

  const callbacks: MouseEventCallbacks = {
    onHoverNodeMargin: allowed ? onHover : false,
    onDragStart: (dragged) => {
      clearHover();
      onTakeControl(); setGesture('moving');
      const ids = new Set(dragged.map((node) => node.id));
      moveStart.current = new Map(nvl.current?.getNodePositions().filter((node) => ids.has(node.id)).map((node) => [node.id, { x: node.x ?? 0, y: node.y ?? 0 }]));
    },
    onDragEnd: (dragged) => {
      setGesture('idle');
      const started = moveStart.current; moveStart.current = null;
      if (!started) return;
      const known = new Set(canonical.current.nodes.map((node) => node.id));
      // NVL emits onDragEnd only after an actual body drag, never for a click.
      for (const node of dragged) if (known.has(node.id)) pinnedIds.current.add(node.id);
      const positions = nvl.current?.getNodePositions().filter((node) => {
        const before = started.get(node.id);
        return known.has(node.id) && before && node.x !== undefined && node.y !== undefined && (before.x !== node.x || before.y !== node.y);
      })
        .map((node) => [node.id.slice('node:'.length), { x: node.x ?? 0, y: node.y ?? 0 }] as const);
      if (positions?.length) onMove(new Map(positions));
      const instance = nvl.current;
      if (instance) {
        onLayoutState('moving');
        const ids = new Set(dragged.map((node) => node.id));
        resumeForce(instance, instance.getNodePositions().filter((node) => ids.has(node.id)), pinnedIds.current);
      }
    },
    onDrawStarted: allowed ? () => { clearHover(); gate.current.start(); active.current = true; onTakeControl(); if (nvl.current) pauseForce(nvl.current); onLayoutState('paused'); setGesture('drawing'); } : false,
    onDrawEnded: allowed ? (edge, target, event) => {
      const candidate = gate.current.finish(edge, target, new Set(canonical.current.nodes.map((node) => node.id)));
      active.current = false; setGesture('idle'); clearPreview();
      const instance = nvl.current;
      if (!candidate || !instance) return;
      const from = candidate.from.slice('node:'.length);
      if (candidate.kind === 'existing') onCreate({ kind: 'relationship', from, to: candidate.to.slice('node:'.length) });
      else onCreate({ kind: 'connectedNode', from, position: clientToWorld({ x: event.clientX, y: event.clientY },
        instance.getContainer().getBoundingClientRect(), instance.getScale() / window.devicePixelRatio, instance.getPan()) });
    } : false,
  };
  return { callbacks, gesture, active, canonical, cancel, ring, clearHover };
}
