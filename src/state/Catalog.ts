import type { ConnectionScope, ConnectionService } from '../neo4j/ConnectionService';
import { loadCatalog } from '../neo4j/catalogOperations';
import type { CatalogKind } from '../neo4j/catalogOperations';
import { queryProblem } from './QueryWorkspace';

export interface CatalogSection { phase: 'idle' | 'loading' | 'success' | 'error'; names: string[]; error: string | null }
export interface CatalogState { labels: CatalogSection; relationshipTypes: CatalogSection }
const emptySection = (): CatalogSection => ({ phase: 'idle', names: [], error: null });
const emptyCatalog = (): CatalogState => ({ labels: emptySection(), relationshipTypes: emptySection() });

/** Metadata has its own lifecycle and never replaces the query graph. */
export class Catalog {
  private state = emptyCatalog();
  private scope: ConnectionScope | null = null;
  private tokens = { labels: 0, relationshipTypes: 0 };
  private readonly listeners = new Set<() => void>();
  constructor(private readonly service: ConnectionService) {}
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private publish(state: CatalogState) { this.state = state; for (const listener of this.listeners) listener(); }
  dispose = () => { this.tokens.labels++; this.tokens.relationshipTypes++; this.scope = null; };
  syncConnection = () => {
    const scope = this.service.getSnapshot().scope;
    if (scope === this.scope) return;
    this.dispose(); this.scope = scope; this.publish(emptyCatalog());
    if (scope) { void this.refresh('labels'); void this.refresh('relationshipTypes'); }
  };
  refresh = async (kind: CatalogKind) => {
    const scope = this.scope;
    if (!scope || !this.service.isCurrent(scope)) return;
    const token = ++this.tokens[kind];
    const current = () => this.scope === scope && token === this.tokens[kind] && this.service.isCurrent(scope);
    this.publish({ ...this.state, [kind]: { ...this.state[kind], phase: 'loading', error: null } });
    try {
      const names = await loadCatalog(this.service, scope, kind);
      if (current()) this.publish({ ...this.state, [kind]: { phase: 'success', names, error: null } });
    } catch (error) {
      if (current()) this.publish({ ...this.state, [kind]: { ...this.state[kind], phase: 'error', error: queryProblem(error).message } });
    }
  };
}
