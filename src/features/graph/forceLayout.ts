import type { NVL, Node } from '@neo4j-nvl/base';
type ForceApi = Pick<NVL, 'getNodePositions' | 'getPan' | 'setPan' | 'setLayout' | 'setNodePositions' | 'pinNode' | 'unPinNode'>;

/** Reheat the existing simulation from its current positions; never fit the camera. */
export function resumeForce(nvl: ForceApi, positions: Node[] = nvl.getNodePositions(), pinnedIds: ReadonlySet<string> = new Set()) {
  const pan = nvl.getPan();
  nvl.setLayout('d3Force');
  if (positions.length) {
    for (const { id } of positions) if (pinnedIds.has(id)) nvl.pinNode(id);
    nvl.unPinNode(positions.filter((node) => !pinnedIds.has(node.id)).map((node) => node.id));
    nvl.setNodePositions(positions.map(({ id, x, y }) => ({ id, x, y, pinned: pinnedIds.has(id) })), true);
  }
  // setNodePositions may otherwise recenter a graph wholly outside the viewport.
  nvl.setPan(pan.x, pan.y);
}

/** The built-in drawing preview controls positions while a drawing is active. */
export function pauseForce(nvl: ForceApi) {
  const positions = nvl.getNodePositions();
  nvl.setNodePositions(positions, false);
  nvl.setLayout('free');
}
