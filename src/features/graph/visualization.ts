import type { Node, Relationship } from '@neo4j-nvl/base';
import type { QueryGraph } from '../../neo4j/queryTypes';
import type { WorkspaceState } from '../../state/workspace';

export function labelColor(label: string | undefined) {
  if (!label) return '#cbd5df';
  const palette = ['#a7cbf8', '#80d8cc', '#d8bcf4', '#f4c28d', '#f4aeb7', '#bedc9b'];
  let hash = 0;
  for (const character of label) hash = (hash * 31 + character.codePointAt(0)!) >>> 0;
  return palette[hash % palette.length] ?? '#cbd5df';
}

export function visualizeGraph(graph: QueryGraph, selection: WorkspaceState['selection']) {
  const nodes: Node[] = [...graph.nodes.values()].map((node) => {
    const label = [...node.labels].sort()[0];
    const caption = label ? (typeof node.properties.name === 'string' ? node.properties.name : label) : 'Unlabeled';
    return { id: `node:${node.elementId}`, caption: caption.slice(0, 100), captionSize: 2, size: 32,
      color: labelColor(label), selected: selection?.kind === 'node' && selection.elementId === node.elementId };
  });
  const relationships: Relationship[] = [...graph.relationships.values()].map((relationship) => ({
    id: `relationship:${relationship.elementId}`, from: `node:${relationship.startNodeElementId}`, to: `node:${relationship.endNodeElementId}`,
    caption: relationship.type, captionSize: 1.6,
    selected: selection?.kind === 'relationship' && selection.elementId === relationship.elementId,
  }));
  return { nodes, relationships };
}
