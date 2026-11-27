import { isNode, isRelationship, isPath } from 'neo4j-driver';
import type { Node, Relationship } from 'neo4j-driver';
import type { GraphNode, GraphRelationship } from '../state/workspace';
import type { DisplayBudget, ExtractedGraph, QueryGraph } from './queryTypes';
import { validateBudget } from './queryTypes';

export class GraphExtractor {
  readonly nodes = new Map<string, GraphNode>();
  readonly relationships = new Map<string, GraphRelationship>();
  truncated = false;
  omittedValues = false;
  hasGraphValues = false;

  /** A null budget is reserved for complete, generated visible-endpoint reads. */
  constructor(readonly budget: DisplayBudget | null) { if (budget) validateBudget(budget); }

  private node(node: Node) {
    this.hasGraphValues = true;
    if (!node.elementId) return;
    if (this.budget && !this.nodes.has(node.elementId) && this.nodes.size >= this.budget.nodes) { this.truncated = true; return; }
    this.nodes.set(node.elementId, { elementId: node.elementId, labels: node.labels, properties: node.properties });
  }
  private relationship(relationship: Relationship) {
    this.hasGraphValues = true;
    if (!relationship.elementId || !relationship.startNodeElementId || !relationship.endNodeElementId) return;
    if (this.budget && !this.relationships.has(relationship.elementId) && this.relationships.size >= this.budget.relationships) { this.truncated = true; return; }
    this.relationships.set(relationship.elementId, {
      elementId: relationship.elementId, type: relationship.type, properties: relationship.properties,
      startNodeElementId: relationship.startNodeElementId, endNodeElementId: relationship.endNodeElementId,
    });
  }

  /** Iterator frames avoid copying large lists; only plain maps/lists are traversed. */
  consume(value: unknown) {
    const visited = new WeakSet<object>();
    const frames: Iterator<unknown>[] = [[value][Symbol.iterator]()];
    while (frames.length) {
      const next = frames[frames.length - 1]?.next();
      if (!next || next.done) { frames.pop(); continue; }
      const item: unknown = next.value;
      if (item === null || item === undefined) continue;
      if (isNode(item)) { this.node(item); continue; }
      if (isRelationship(item)) { this.relationship(item); continue; }
      if (isPath(item)) {
        this.node(item.start); this.node(item.end);
        for (const segment of item.segments) {
          this.node(segment.start); this.node(segment.end); this.relationship(segment.relationship);
        }
        continue;
      }
      if (typeof item === 'object' && (Array.isArray(item) || Object.getPrototypeOf(item) === Object.prototype || Object.getPrototypeOf(item) === null)) {
        if (visited.has(item)) continue;
        visited.add(item);
        frames.push((Array.isArray(item) ? item.values() : Object.values(item).values()));
      } else { this.omittedValues = true; }
    }
  }

  /** Reserve missing endpoints within the same node budget before fetching any. */
  missingEndpoints(): string[] {
    const missing = new Set<string>();
    for (const [id, relationship] of this.relationships) {
      const needed = [...new Set([relationship.startNodeElementId, relationship.endNodeElementId])]
        .filter((endpoint) => !this.nodes.has(endpoint) && !missing.has(endpoint));
      if (this.budget && this.nodes.size + missing.size + needed.length > this.budget.nodes) {
        this.truncated = true;
        this.relationships.delete(id);
      } else { for (const endpoint of needed) missing.add(endpoint); }
    }
    return [...missing];
  }

  restore(graph: QueryGraph) {
    for (const [id, node] of graph.nodes) this.nodes.set(id, node);
    for (const [id, relationship] of graph.relationships) this.relationships.set(id, relationship);
  }

  finish(): ExtractedGraph {
    const relationships = new Map<string, GraphRelationship>();
    const pendingRelationships = new Map<string, GraphRelationship>();
    for (const [id, relationship] of this.relationships) {
      const target = this.nodes.has(relationship.startNodeElementId) && this.nodes.has(relationship.endNodeElementId)
        ? relationships : pendingRelationships;
      target.set(id, relationship);
    }
    return { nodes: this.nodes, relationships, pendingRelationships, truncated: this.truncated, omittedValues: this.omittedValues, hasGraphValues: this.hasGraphValues };
  }
}
