import { useCallback, useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { NVL, Node } from '@neo4j-nvl/base';

/** Presentation only: no NVL node updates or per-frame React renders. */
export function useRelationshipDrawingHint(nvl: RefObject<NVL | null>, enabled: boolean, nodes: Node[]) {
  const ring = useRef<HTMLDivElement>(null);
  const frame = useRef<number | null>(null);
  const hovered = useRef<string | null>(null);
  const clearHover = useCallback(() => {
    hovered.current = null;
    if (ring.current) ring.current.hidden = true;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  }, []);
  // Hide stale hints on graph/availability changes and release the frame on unmount.
  useEffect(() => { clearHover(); return clearHover; }, [enabled, nodes, clearHover]);
  const onHover = useCallback((node: Node | null) => {
    if (!enabled || !node || !nodes.some((known) => known.id === node.id)) { clearHover(); return; }
    if (hovered.current === node.id) return;
    clearHover(); hovered.current = node.id;
    function position() {
      const instance = nvl.current;
      const element = ring.current;
      const current = instance?.getNodes().find((candidate) => candidate.id === hovered.current);
      if (!element || !current || !instance) { clearHover(); return; }
      // Match NVL's canvas margin radius in CSS pixels, including Retina.
      // clientPosition already includes the viewport and device pixel ratio.
      const radius = (current.size ?? 25) * instance.getScale() + 4;
      element.style.left = `${current.clientPosition.x}px`;
      element.style.top = `${current.clientPosition.y}px`;
      element.style.width = element.style.height = `${radius * 2}px`;
      element.hidden = false;
      frame.current = requestAnimationFrame(position);
    }
    position();
  }, [enabled, nodes, nvl, clearHover]);
  return { ring, onHover, clearHover };
}
