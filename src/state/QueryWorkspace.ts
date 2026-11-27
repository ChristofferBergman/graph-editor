import type { ConnectionScope } from '../neo4j/ConnectionService';
import { ConnectionService, StaleConnectionError } from '../neo4j/ConnectionService';
import { executeQuery, refreshEndpoints } from '../neo4j/queryOperations';
import { parseParameters } from '../neo4j/parameters';
import type { DisplayBudget, QueryOutcome, StatementSummary, QueryParameters } from '../neo4j/queryTypes';
import { defaultDisplayBudget, validateBudget } from '../neo4j/queryTypes';
import { exploreGraph, sampleLabelStatement } from '../neo4j/explorationOperations';
import type { ExplorationRequest } from '../neo4j/explorationOperations';
import { emptyExploration, mergeExploration } from './exploration';
import type { ExplorationState } from './exploration';
import { emptyWorkspace } from './workspace';
import type { WorkspaceState } from './workspace';

export interface QueryProblem { message: string; code?: string; uncertain: boolean }
export interface QueryState extends WorkspaceState {
  phase: 'idle' | 'running' | 'refreshing' | 'success' | 'error';
  outcome: QueryOutcome | null;
  problem: QueryProblem | null;
  scopeNotice: string | null;
  resultVersion: number;
  resultSource: string | null;
  exploration: ExplorationState;
  explorationBudget: DisplayBudget;
}
export function emptyQueryState(connectionGeneration: number): QueryState {
  return { ...emptyWorkspace(connectionGeneration), phase: 'idle', outcome: null, problem: null, scopeNotice: null, resultVersion: 0,
    resultSource: null, exploration: emptyExploration(), explorationBudget: { ...defaultDisplayBudget } };
}
export function queryProblem(error: unknown): QueryProblem {
  const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : undefined;
  return {
    message: error instanceof Error ? error.message : 'The query could not be completed.', code,
    uncertain: !code || code === 'ServiceUnavailable' || code === 'SessionExpired' || code.includes('DatabaseUnavailable'),
  };
}

/** Owns committed query results; partial records never enter visible graph state. */
export class QueryWorkspace {
  private state: QueryState;
  private request = 0;
  private explorationRequest = 0;
  private activeMode: 'READ' | 'WRITE' = 'WRITE';
  private activeSummary: StatementSummary | null = null;
  private activeScope: ConnectionScope | null = null;
  private readonly listeners = new Set<() => void>();
  constructor(private readonly connection: ConnectionService) {
    this.state = emptyQueryState(connection.getSnapshot().generation);
  }
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private publish(state: QueryState) { this.state = state; for (const listener of this.listeners) listener(); }
  private busy() { return this.state.phase === 'running' || this.state.phase === 'refreshing'; }
  private completionNotice(scope: ConnectionScope, summary: StatementSummary) {
    const counts = Object.entries(summary.updates).map(([name, count]) => `${name}: ${count}`);
    if (summary.systemUpdates) counts.push(`systemUpdates: ${summary.systemUpdates}`);
    return `The previous query on ${scope.url} (database ${scope.database}) completed successfully. Its graph was not applied to this workspace.${counts.length ? ` Updates: ${counts.join(' · ')}.` : ''}`;
  }

  syncConnection = () => {
    const generation = this.connection.getSnapshot().generation;
    if (generation === this.state.connectionGeneration) return;
    const interrupted = this.state.phase === 'running';
    const source = this.activeScope;
    const confirmed = this.activeSummary;
    this.request++;
    this.explorationRequest++;
    this.activeScope = null;
    this.activeSummary = null;
    this.publish({ ...emptyQueryState(generation), scopeNotice: interrupted && this.activeMode === 'READ' ? 'The connection changed; the pending label sample was discarded.' : interrupted
      ? source && confirmed ? this.completionNotice(source, confirmed)
        : `The connection changed while a query was running${source ? ` on ${source.url} (database ${source.database})` : ''}. Any writes may have committed. Check that database before running the statement again.`
      : this.state.scopeNotice });
  };
  dispose = () => { this.request++; this.explorationRequest++; };
  dismissNotice = () => { this.publish({ ...this.state, scopeNotice: null }); };

  select = (selection: WorkspaceState['selection']) => {
    if (selection && !(selection.kind === 'node' ? this.state.nodes : this.state.relationships).has(selection.elementId)) return;
    this.publish({ ...this.state, selection });
  };

  async run(scope: ConnectionScope, text: string, parameterText: string, budget: DisplayBudget) {
    if (this.busy() || !this.connection.isCurrent(scope)) return;
    let parameters;
    try {
      if (!text.trim()) throw new Error('Enter a Cypher statement.');
      parameters = parseParameters(parameterText);
      validateBudget(budget);
    } catch (error) {
      this.publish({ ...this.state, phase: 'error', problem: { ...queryProblem(error), uncertain: false } });
      return;
    }
    await this.submit(scope, text, parameters, budget, 'WRITE', null);
  }

  sampleLabel = async (scope: ConnectionScope, label: string) => {
    if (this.busy() || !this.connection.isCurrent(scope)) return;
    await this.submit(scope, sampleLabelStatement, { label }, this.state.explorationBudget, 'READ', `Label sample: ${label} (up to 25 nodes)`);
  };

  private async submit(scope: ConnectionScope, text: string, parameters: QueryParameters, budget: DisplayBudget, mode: 'READ' | 'WRITE', source: string | null) {
    const token = ++this.request;
    this.explorationRequest++;
    this.activeMode = mode;
    this.activeScope = scope;
    this.activeSummary = null;
    const current = () => token === this.request;
    this.publish({ ...this.state, generation: this.state.generation + 1, phase: 'running', problem: null, exploration: emptyExploration() });
    try {
      const outcome = await executeQuery(this.connection, scope, { text, parameters }, { ...budget }, current, (summary) => {
        if (current() && this.connection.isCurrent(scope)) this.activeSummary = summary;
        else if (mode === 'WRITE') this.publish({ ...this.state, scopeNotice: this.completionNotice(scope, summary) });
      }, mode);
      if (!current() || !this.connection.isCurrent(scope)) return;
      this.publish({ ...this.state, nodes: outcome.nodes, relationships: outcome.relationships, selection: null,
        outcome, phase: 'success', problem: null, resultVersion: this.state.resultVersion + 1, resultSource: source, explorationBudget: { ...budget } });
    } catch (error) {
      if (!current() || !this.connection.isCurrent(scope) || error instanceof StaleConnectionError) return;
      this.publish({ ...this.state, phase: 'error', problem: { ...queryProblem(error), uncertain: mode === 'WRITE' && queryProblem(error).uncertain } });
    } finally {
      if (current()) { this.activeScope = null; this.activeSummary = null; }
    }
  }

  async refresh(scope: ConnectionScope) {
    const previous = this.state.outcome;
    if (this.busy() || !previous || !this.connection.isCurrent(scope)) return;
    const token = ++this.request;
    this.explorationRequest++;
    const current = () => token === this.request;
    this.publish({ ...this.state, generation: this.state.generation + 1, phase: 'refreshing', exploration: emptyExploration() });
    try {
      const outcome = await refreshEndpoints(this.connection, scope, { ...previous, nodes: this.state.nodes, relationships: this.state.relationships }, current);
      if (!current() || !this.connection.isCurrent(scope)) return;
      this.publish({ ...this.state, outcome, nodes: outcome.nodes, relationships: outcome.relationships,
        phase: 'success', problem: null, resultVersion: this.state.resultVersion + 1 });
    } catch (error) {
      if (!current() || !this.connection.isCurrent(scope) || error instanceof StaleConnectionError) return;
      this.publish({ ...this.state, phase: 'error', problem: queryProblem(error) });
    }
  }

  setExplorationBudget = (budget: DisplayBudget) => {
    try {
      validateBudget(budget);
      this.publish({ ...this.state, explorationBudget: { ...budget }, exploration: { ...this.state.exploration, budgetError: null } });
    } catch (error) {
      this.publish({ ...this.state, exploration: { ...this.state.exploration, budgetError: queryProblem(error).message } });
    }
  };

  dismiss = (selection: NonNullable<WorkspaceState['selection']>) => {
    if (!(selection.kind === 'node' ? this.state.nodes : this.state.relationships).has(selection.elementId)) return;
    const nodes = new Map(this.state.nodes);
    const relationships = new Map(this.state.relationships);
    if (selection.kind === 'node') {
      nodes.delete(selection.elementId);
      for (const [id, edge] of relationships) if ([edge.startNodeElementId, edge.endNodeElementId].includes(selection.elementId)) relationships.delete(id);
    } else relationships.delete(selection.elementId);
    this.explorationRequest++;
    // Also invalidate pending endpoint hydration, so it cannot undo this view action.
    if (this.state.phase === 'refreshing') this.request++;
    const selected = this.state.selection;
    const validSelection = selected && (selected.kind === 'node' ? nodes : relationships).has(selected.elementId) ? selected : null;
    const pendingRelationships = new Map(this.state.outcome?.pendingRelationships);
    for (const [id, edge] of pendingRelationships) if (selection.kind === 'node' ? [edge.startNodeElementId, edge.endNodeElementId].includes(selection.elementId) : id === selection.elementId) pendingRelationships.delete(id);
    this.publish({ ...this.state, nodes, relationships, selection: validSelection, generation: this.state.generation + 1,
      phase: this.state.phase === 'refreshing' ? 'success' : this.state.phase,
      outcome: this.state.outcome ? { ...this.state.outcome, pendingRelationships } : null,
      exploration: { ...emptyExploration(), message: 'Dismissed from this view. No database data was changed.' } });
  };

  explore = async (scope: ConnectionScope, request: ExplorationRequest) => {
    if (this.busy() || this.state.exploration.phase === 'loading' || !this.connection.isCurrent(scope) ||
      (request.nodeId !== undefined && !this.state.nodes.has(request.nodeId)) || this.state.nodes.size === 0) return;
    const token = ++this.explorationRequest;
    const generation = this.state.generation;
    const current = () => token === this.explorationRequest && generation === this.state.generation;
    const snapshot = this.state;
    this.publish({ ...this.state, exploration: { ...emptyExploration(), phase: 'loading', request, message: 'Loading relationships…' } });
    try {
      const result = await exploreGraph(this.connection, scope, request, snapshot, current);
      if (!current() || !this.connection.isCurrent(scope)) return;
      const merged = mergeExploration(this.state, result, request, this.state.explorationBudget);
      const addedNodes = merged.nodes.size - this.state.nodes.size;
      const addedEdges = merged.relationships.size - this.state.relationships.size;
      this.publish({ ...this.state, nodes: merged.nodes, relationships: merged.relationships,
        exploration: { phase: 'success', request, hasMore: result.hasMore || merged.budgetBlocked, budgetBlocked: merged.budgetBlocked,
          message: `Added ${addedNodes} nodes and ${addedEdges} relationships.${result.hasMore || merged.budgetBlocked ? ' The view is incomplete.' : ' No more relationships found for this scope.'}` } });
    } catch (error) {
      if (!current() || !this.connection.isCurrent(scope) || error instanceof StaleConnectionError) return;
      this.publish({ ...this.state, exploration: { ...emptyExploration(), request, phase: 'error', message: queryProblem(error).message } });
    }
  };
}
