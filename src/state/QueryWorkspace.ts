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
import { CreationFailure, createGraphData, reconcileCreation } from '../neo4j/creationOperations';
import type { CreatedGraph, CreationRequest } from '../neo4j/creationOperations';
import { creationBlocked, creationPending, emptyCreation } from './creation';
import type { CreationState } from './creation';
import { InspectorController, inspectorPending } from './InspectorController';
import type { EntitySelection } from './inspectorDraft';
import type { SavedEntity } from '../neo4j/entityOperations';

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
  creation: CreationState;
  metadataRevision: number;
}
export function emptyQueryState(connectionGeneration: number): QueryState {
  return { ...emptyWorkspace(connectionGeneration), phase: 'idle', outcome: null, problem: null, scopeNotice: null, resultVersion: 0,
    resultSource: null, exploration: emptyExploration(), explorationBudget: { ...defaultDisplayBudget }, creation: emptyCreation(), metadataRevision: 0 };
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
  readonly inspector: InspectorController;
  private state: QueryState;
  private request = 0;
  private explorationRequest = 0;
  private creationRequest = 0;
  private unresolved: { scope: ConnectionScope; generation: number; request: CreationRequest; failure: CreationFailure } | null = null;
  private activeMode: 'READ' | 'WRITE' = 'WRITE';
  private activeSummary: StatementSummary | null = null;
  private activeScope: ConnectionScope | null = null;
  private readonly listeners = new Set<() => void>();
  constructor(private readonly connection: ConnectionService) {
    this.state = emptyQueryState(connection.getSnapshot().generation);
    this.inspector = new InspectorController(connection, {
      snapshot: this.getSnapshot,
      busy: () => this.state.phase === 'running' || this.state.phase === 'refreshing' || creationBlocked(this.state.creation),
      prepare: () => {
        this.explorationRequest++;
        this.publish({ ...this.state, generation: this.state.generation + 1, exploration: emptyExploration() });
        return this.state.generation;
      },
      apply: (saved) => this.applySavedEntity(saved),
      remove: (selection) => { this.removeVisible(selection, `Deleted ${selection.kind} from the database.`); this.publish({ ...this.state, metadataRevision: this.state.metadataRevision + 1 }); },
      notice: (scopeNotice) => this.publish({ ...this.state, scopeNotice }),
    });
  }
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private publish(state: QueryState) { this.state = state; for (const listener of this.listeners) listener(); }
  private busy() { return this.state.phase === 'running' || this.state.phase === 'refreshing' || creationPending(this.state.creation) || inspectorPending(this.inspector.getSnapshot()); }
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
    const inspectorNotice = this.inspector.reset();
    const creationNotice = creationPending(this.state.creation) || this.state.creation.phase === 'unresolved'
      ? `The connection changed while a visual creation was pending or unverified. It may have committed on ${this.unresolved?.scope.url ?? this.connection.getSnapshot().details.url} (database ${this.unresolved?.scope.database ?? 'the previous database'}). Check that database before creating again.` : null;
    this.request++;
    this.explorationRequest++;
    this.creationRequest++;
    this.unresolved = null;
    this.activeScope = null;
    this.activeSummary = null;
    this.publish({ ...emptyQueryState(generation), scopeNotice: inspectorNotice ?? creationNotice ?? (interrupted && this.activeMode === 'READ' ? 'The connection changed; the pending label sample was discarded.' : interrupted
      ? source && confirmed ? this.completionNotice(source, confirmed)
        : `The connection changed while a query was running${source ? ` on ${source.url} (database ${source.database})` : ''}. Any writes may have committed. Check that database before running the statement again.`
      : this.state.scopeNotice) });
  };
  dispose = () => { this.request++; this.explorationRequest++; this.creationRequest++; this.inspector.dispose(); };
  dismissNotice = () => { this.publish({ ...this.state, scopeNotice: null }); };

  select = (requested: WorkspaceState['selection']) => {
    const selection = requested ? this.inspector.resolve(requested) : null;
    if (selection?.kind === this.state.selection?.kind && selection?.elementId === this.state.selection?.elementId) return;
    if (selection && !(selection.kind === 'node' ? this.state.nodes : this.state.relationships).has(selection.elementId)) return;
    if (this.inspector.protect('change selection', () => this.select(requested))) return;
    this.publish({ ...this.state, selection });
  };
  movePositions = (moved: ReadonlyMap<string, { x: number; y: number }>) => {
    const positions = new Map(this.state.positions);
    for (const [id, position] of moved) if (this.state.nodes.has(id) && [position.x, position.y].every(Number.isFinite)) positions.set(id, position);
    this.publish({ ...this.state, positions });
  };

  renameRelationshipType = (id: string) => {
    if (this.busy() || creationBlocked(this.state.creation) || this.inspector.getSnapshot().phase === 'unresolved') return;
    const selection = this.inspector.resolve({ kind: 'relationship', elementId: id });
    if (!this.state.relationships.has(selection.elementId)) return;
    this.inspector.navigate('rename this relationship type', () => {
      const target = this.inspector.resolve(selection);
      if (!this.state.relationships.has(target.elementId)) return;
      this.publish({ ...this.state, selection: target });
      this.inspector.beginTypeRename();
    });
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
    if (this.inspector.protect('run this query', () => { void this.run(scope, text, parameterText, budget); })) return;
    await this.submit(scope, text, parameters, budget, 'WRITE', null);
  }

  sampleLabel = async (scope: ConnectionScope, label: string) => {
    if (this.busy() || !this.connection.isCurrent(scope)) return;
    if (this.inspector.protect('load a label sample', () => { void this.sampleLabel(scope, label); })) return;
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
      this.inspector.graphReplaced();
      this.publish({ ...this.state, nodes: outcome.nodes, relationships: outcome.relationships, selection: null,
        outcome, phase: 'success', problem: null, resultVersion: this.state.resultVersion + 1, resultSource: source, explorationBudget: { ...budget }, positions: new Map() });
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
    if (this.inspector.protect('refresh graph endpoints', () => { void this.refresh(scope); })) return;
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

  dismiss = (requested: NonNullable<WorkspaceState['selection']>) => {
    if (creationPending(this.state.creation) || inspectorPending(this.inspector.getSnapshot())) return;
    const selection = this.inspector.resolve(requested);
    if (!(selection.kind === 'node' ? this.state.nodes : this.state.relationships).has(selection.elementId)) return;
    if (this.inspector.protect('dismiss this entity', () => this.dismiss(requested))) return;
    this.removeVisible(selection, 'Dismissed from this view. No database data was changed.');
  };
  private removeVisible(selection: EntitySelection, message: string) {
    const nodes = new Map(this.state.nodes);
    const relationships = new Map(this.state.relationships);
    const positions = new Map(this.state.positions);
    if (selection.kind === 'node') {
      nodes.delete(selection.elementId);
      positions.delete(selection.elementId);
      for (const [id, edge] of relationships) if ([edge.startNodeElementId, edge.endNodeElementId].includes(selection.elementId)) relationships.delete(id);
    } else relationships.delete(selection.elementId);
    this.explorationRequest++;
    // Also invalidate pending endpoint hydration, so it cannot undo this view action.
    if (this.state.phase === 'refreshing') this.request++;
    const selected = this.state.selection;
    const validSelection = selected && (selected.kind === 'node' ? nodes : relationships).has(selected.elementId) ? selected : null;
    const pendingRelationships = new Map(this.state.outcome?.pendingRelationships);
    for (const [id, edge] of pendingRelationships) if (selection.kind === 'node' ? [edge.startNodeElementId, edge.endNodeElementId].includes(selection.elementId) : id === selection.elementId) pendingRelationships.delete(id);
    this.publish({ ...this.state, nodes, relationships, positions, selection: validSelection, generation: this.state.generation + 1,
      phase: this.state.phase === 'refreshing' ? 'success' : this.state.phase,
      outcome: this.state.outcome ? { ...this.state.outcome, pendingRelationships } : null,
      exploration: { ...emptyExploration(), message } });
  }

  private applySavedEntity(saved: SavedEntity) {
    const nodes = new Map(this.state.nodes); const relationships = new Map(this.state.relationships);
    if (saved.previous.kind === 'relationship' && saved.previous.elementId !== saved.selection.elementId) relationships.delete(saved.previous.elementId);
    for (const [id, node] of saved.graph.nodes) nodes.set(id, node);
    for (const [id, edge] of saved.graph.relationships) relationships.set(id, edge);
    this.publish({ ...this.state, nodes, relationships, selection: saved.selection, metadataRevision: this.state.metadataRevision + 1 });
  }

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
          message: request.kind === 'reveal'
            ? `Added ${addedEdges} relationships. All ${request.nodeId === undefined ? 'relationships between visible nodes' : 'incident relationships with visible endpoints'} are loaded.`
            : `Added ${addedNodes} nodes and ${addedEdges} relationships.${result.hasMore || merged.budgetBlocked ? ' The view is incomplete.' : ' No more relationships found for this scope.'}` } });
    } catch (error) {
      if (!current() || !this.connection.isCurrent(scope) || error instanceof StaleConnectionError) return;
      this.publish({ ...this.state, exploration: { ...emptyExploration(), request, phase: 'error', message: queryProblem(error).message } });
    }
  };

  private applyCreation(created: CreatedGraph, request: CreationRequest) {
    const nodes = new Map(this.state.nodes);
    const relationships = new Map(this.state.relationships);
    const positions = new Map(this.state.positions);
    for (const [id, node] of created.nodes) nodes.set(id, node);
    for (const [id, edge] of created.relationships) relationships.set(id, edge);
    if (created.newNodeId && 'position' in request) positions.set(created.newNodeId, request.position);
    this.publish({ ...this.state, nodes, relationships, positions, selection: created.selection,
      metadataRevision: this.state.metadataRevision + 1,
      creation: { ...emptyCreation(), phase: 'success', message: `Saved ${request.kind === 'clone' ? 'a cloned node without relationships' : request.kind === 'node' ? 'a new unlabeled node' : request.kind === 'relationship' ? 'an outgoing UNNAMED relationship' : 'a new unlabeled node and outgoing UNNAMED relationship'}.${created.cleanupFailed ? ' The save completed, but session cleanup reported a problem.' : ''}` } });
  }

  create = async (scope: ConnectionScope, request: CreationRequest): Promise<boolean> => {
    if (this.busy() || creationBlocked(this.state.creation) || this.inspector.getSnapshot().phase === 'unresolved' || !this.connection.isCurrent(scope)) return false;
    if (this.inspector.protect('create graph data', () => { void this.create(scope, request); })) return false;
    const error = request.kind !== 'node' && (!this.state.nodes.has(request.from) || (request.kind === 'relationship' && !this.state.nodes.has(request.to)))
      ? request.kind === 'clone' ? 'The source node is no longer visible. Refresh the graph before cloning.' : 'A drawing endpoint is no longer visible. Refresh the graph before creating.'
      : 'position' in request && ![request.position.x, request.position.y].every(Number.isFinite) ? 'The canvas position is invalid.'
        : (request.kind !== 'relationship' && this.state.nodes.size + 1 > this.state.explorationBudget.nodes) ||
          ((request.kind === 'relationship' || request.kind === 'connectedNode') && this.state.relationships.size + 1 > this.state.explorationBudget.relationships)
          ? 'There is no room within the exploration display limits. Increase them before creating.' : null;
    if (error) { this.publish({ ...this.state, creation: { ...emptyCreation(), phase: 'error', message: error } }); return false; }
    const token = ++this.creationRequest;
    const generation = this.state.generation;
    const current = () => token === this.creationRequest && this.connection.isCurrent(scope);
    this.explorationRequest++;
    // Keep the source scope even before any entity identifiers are returned.
    this.unresolved = { scope, generation, request, failure: new CreationFailure('Creation is still pending.', 'unknown', { nodes: new Map(), relationships: new Map() }) };
    this.publish({ ...this.state, exploration: emptyExploration(), creation: { ...emptyCreation(), phase: 'saving', request, message: 'Saving new graph data…' } });
    try {
      const created = await createGraphData(this.connection, scope, request);
      if (!current() || generation !== this.state.generation) {
        this.publish({ ...this.state, scopeNotice: `Visual creation on ${scope.url} (database ${scope.database}) completed successfully. Its entities were not added to this workspace.` });
        return false;
      }
      this.unresolved = null;
      this.applyCreation(created, request);
      return true;
    } catch (error) {
      const failure = error instanceof CreationFailure ? error : new CreationFailure(queryProblem(error).message, 'unknown', { nodes: new Map(), relationships: new Map() });
      if (!current()) {
        this.publish({ ...this.state, scopeNotice: `Visual creation on ${scope.url} (database ${scope.database}) ${failure.outcome === 'rejected' ? 'was rejected' : failure.outcome === 'committed' ? 'committed, but its returned entities were unavailable' : 'has an uncertain save outcome'}. Check that database before creating again.` });
        return false;
      }
      this.unresolved = failure.outcome === 'rejected' ? null : { scope, generation, request, failure };
      this.publish({ ...this.state, creation: { phase: failure.outcome === 'rejected' ? 'error' : 'unresolved', problem: failure, request, message: failure.message } });
      return false;
    }
  };

  reconcileCreation = async () => {
    const context = this.unresolved;
    if (!context || this.state.creation.phase !== 'unresolved' || !this.connection.isCurrent(context.scope)) return;
    const token = this.creationRequest;
    this.publish({ ...this.state, creation: { ...this.state.creation, phase: 'checking', message: 'Checking returned entity identifiers with a read…' } });
    try {
      const created = await reconcileCreation(this.connection, context.scope, context.request, context.failure.candidates);
      if (token !== this.creationRequest || !this.connection.isCurrent(context.scope)) return;
      if (created) {
        this.unresolved = null;
        if (context.generation === this.state.generation) this.applyCreation(created, context.request);
        else this.publish({ ...this.state, creation: { ...emptyCreation(), phase: 'success', message: 'Saved entities were found. The newer graph was kept; no creation was repeated.' } });
        return true;
      } else this.publish({ ...this.state, creation: { ...this.state.creation, phase: 'unresolved', message: 'The read could not confirm the saved entities. This does not prove rollback. Check the database before creating again.' } });
    } catch (error) {
      if (token === this.creationRequest && this.connection.isCurrent(context.scope)) this.publish({ ...this.state, creation: { ...this.state.creation, phase: 'unresolved', message: `Verification failed: ${queryProblem(error).message}` } });
    }
  };

  acknowledgeCreation = () => {
    if (!['unresolved', 'error', 'success'].includes(this.state.creation.phase)) return;
    this.unresolved = null;
    this.publish({ ...this.state, creation: emptyCreation() });
  };
}
