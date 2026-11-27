import { expect, it } from 'vitest';
import { labelColor, visualizeGraph } from './visualization';
import { emptyWorkspace } from '../../state/workspace';

it('keeps label colors independent of catalog order and chooses a deterministic multi-label style', () => {
  const first = { elementId: 'a', labels: ['Zebra', 'Ant'], properties: { name: 'Caption' } };
  const second = { ...first, elementId: 'b', labels: ['Ant', 'Zebra'] };
  const graph = { ...emptyWorkspace(1), nodes: new Map([['a', first], ['b', second]]) };
  const visual = visualizeGraph(graph, null);
  expect(visual.nodes[0]?.color).toBe(visual.nodes[1]?.color);
  expect(visual.nodes[0]?.color).toBe(labelColor('Ant'));
  expect(visual.nodes[0]?.caption).toBe('Caption');
  expect(visualizeGraph({ ...graph, nodes: new Map([['a', { ...first, labels: [], properties: {} }]]) }, null).nodes[0]).toMatchObject({ caption: 'Unlabeled', color: labelColor(undefined) });
});
