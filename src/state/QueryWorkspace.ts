import type { ConnectionScope } from '../neo4j/ConnectionService';
import { ConnectionService, StaleConnectionError } from '../neo4j/ConnectionService';
import { executeQuery, refreshEndpoints } from '../neo4j/queryOperations';
import { parseParameters } from '../neo4j/parameters';
import type { DisplayBudget, QueryOutcome, StatementSummary } from '../neo4j/queryTypes';
import { validateBudget } from '../neo4j/queryTypes';
import { emptyWorkspace } from './workspace';
import type { WorkspaceState } from './workspace';

export interface QueryProblem { message: string; code?: string; uncertain: boolean }
export interface QueryState extends WorkspaceState {
  phase: 'idle' | 'running' | 'refreshing' | 'success' | 'error';
  outcome: QueryOutcome | null;
  problem: QueryProblem | null;
  scopeNotice: string | null;
  resultVersion: number;
}
export function emptyQueryState(connectionGeneration: number): QueryState {
  return { ...emptyWorkspace(connectionGeneration), phase: 'idle', outcome: null, problem: null, scopeNotice: null, resultVersion: 0 };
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
    this.activeScope = null;
    this.activeSummary = null;
    this.publish({ ...emptyQueryState(generation), scopeNotice: interrupted
      ? source && confirmed ? this.completionNotice(source, confirmed)
        : `The connection changed while a query was running${source ? ` on ${source.url} (database ${source.database})` : ''}. Any writes may have committed. Check that database before running the statement again.`
      : this.state.scopeNotice });
  };
  dispose = () => { this.request++; };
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
    const token = ++this.request;
    this.activeScope = scope;
    this.activeSummary = null;
    const current = () => token === this.request;
    this.publish({ ...this.state, generation: this.state.generation + 1, phase: 'running', problem: null });
    try {
      const outcome = await executeQuery(this.connection, scope, { text, parameters }, { ...budget }, current, (summary) => {
        if (current() && this.connection.isCurrent(scope)) this.activeSummary = summary;
        else this.publish({ ...this.state, scopeNotice: this.completionNotice(scope, summary) });
      });
      if (!current() || !this.connection.isCurrent(scope)) return;
      this.publish({ ...this.state, nodes: outcome.nodes, relationships: outcome.relationships, selection: null,
        outcome, phase: 'success', problem: null, resultVersion: this.state.resultVersion + 1 });
    } catch (error) {
      if (!current() || !this.connection.isCurrent(scope) || error instanceof StaleConnectionError) return;
      this.publish({ ...this.state, phase: 'error', problem: queryProblem(error) });
    } finally {
      if (current()) { this.activeScope = null; this.activeSummary = null; }
    }
  }

  async refresh(scope: ConnectionScope) {
    const previous = this.state.outcome;
    if (this.busy() || !previous || !this.connection.isCurrent(scope)) return;
    const token = ++this.request;
    const current = () => token === this.request;
    this.publish({ ...this.state, generation: this.state.generation + 1, phase: 'refreshing' });
    try {
      const outcome = await refreshEndpoints(this.connection, scope, previous, current);
      if (!current() || !this.connection.isCurrent(scope)) return;
      this.publish({ ...this.state, outcome, nodes: outcome.nodes, relationships: outcome.relationships,
        phase: 'success', problem: null, resultVersion: this.state.resultVersion + 1 });
    } catch (error) {
      if (!current() || !this.connection.isCurrent(scope) || error instanceof StaleConnectionError) return;
      this.publish({ ...this.state, phase: 'error', problem: queryProblem(error) });
    }
  }
}
