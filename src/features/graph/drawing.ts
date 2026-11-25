export interface CandidateRelationship {
  readonly id: string;
  from: string;
  to: string;
}

export type DrawCandidate =
  | { kind: 'existing'; from: string; to: string }
  | { kind: 'new'; from: string };

/** One completion per started gesture. Preview IDs never become application IDs. */
export class DrawingGate {
  private active = false;

  start() { this.active = true; }
  cancel() { this.active = false; }

  finish(
    relationship: CandidateRelationship | null,
    target: { readonly id: string } | null,
    visibleIds: ReadonlySet<string>,
  ): DrawCandidate | null {
    const wasActive = this.active;
    this.active = false;
    if (!wasActive || !relationship || !visibleIds.has(relationship.from)) return null;
    if (target) {
      if (target.id !== relationship.to || visibleIds.has(target.id)) return null;
      return { kind: 'new', from: relationship.from };
    }
    return visibleIds.has(relationship.to)
      ? { kind: 'existing', from: relationship.from, to: relationship.to }
      : null;
  }
}

export function clientToWorld(
  client: { x: number; y: number },
  bounds: { left: number; top: number; width: number; height: number },
  scale: number,
  pan: { x: number; y: number },
) {
  return {
    x: (client.x - bounds.left - bounds.width / 2) / scale + pan.x,
    y: (client.y - bounds.top - bounds.height / 2) / scale + pan.y,
  };
}
