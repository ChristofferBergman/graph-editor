import type { Node, Relationship } from '@neo4j-nvl/base';
import type { QueryGraph } from '../../neo4j/queryTypes';
import type { WorkspaceState } from '../../state/workspace';
import { defaultAppearance, nodeAppearance } from '../appearance/appearance';
import type { AppearanceSettings } from '../appearance/appearance';
export { labelColor } from '../appearance/appearance';

export function visualizeGraph(graph: QueryGraph, selection: WorkspaceState['selection'], appearance: AppearanceSettings = defaultAppearance) {
  const nodes: Node[] = [...graph.nodes.values()].map((node) => {
    return { id: `node:${node.elementId}`, ...nodeAppearance(node, appearance), captionSize: 2, size: 32,
      selected: selection?.kind === 'node' && selection.elementId === node.elementId };
  });
  const relationships: Relationship[] = [...graph.relationships.values()].map((relationship) => ({
    id: `relationship:${relationship.elementId}`, from: `node:${relationship.startNodeElementId}`, to: `node:${relationship.endNodeElementId}`,
    caption: relationship.type, captionSize: 1.6,
    selected: selection?.kind === 'relationship' && selection.elementId === relationship.elementId,
  }));
  return { nodes, relationships };
}
