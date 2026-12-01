import { GraphCanvas } from '../features/graph/GraphCanvas';
import type { ConnectionState } from '../neo4j/ConnectionService';
import type { QueryState, QueryWorkspace } from '../state/QueryWorkspace';
import { QueryEditor } from '../features/query/QueryEditor';
import { QueryStatus } from '../features/query/QueryStatus';
import { CatalogPanel } from '../features/catalog/CatalogPanel';
import type { CatalogState } from '../state/Catalog';
import type { CatalogKind } from '../neo4j/catalogOperations';
import { Inspector } from '../features/inspector/Inspector';
import { ExplorationPanel } from '../features/graph/ExplorationPanel';
import type { ExplorationRequest } from '../neo4j/explorationOperations';
import { creationBlocked, creationPending } from '../state/creation';
import { CreationStatus } from '../features/graph/CreationStatus';
import type { CreationRequest } from '../neo4j/creationOperations';
import type { InspectorState } from '../state/InspectorController';
import { inspectorPending } from '../state/InspectorController';
import { useMemo } from 'react';
import { useAppearance } from '../features/appearance/useAppearance';
import { AppearancePanel } from '../features/appearance/AppearancePanel';

export function WorkspaceShell({ connection, workspace, queries, catalog, onRefreshCatalog, onConnect, inspector }: {
  connection: ConnectionState; workspace: QueryState; queries: QueryWorkspace; onConnect: () => void;
  catalog: CatalogState; onRefreshCatalog: (kind: CatalogKind) => void;
  inspector: InspectorState;
}) {
  const connected = connection.status === 'connected';
  const appearance = useAppearance(connection.scope);
  const styleLabels = useMemo(() => [...new Set([...catalog.labels.names, ...[...workspace.nodes.values()].flatMap((node) => node.labels)])], [catalog.labels.names, workspace.nodes]);
  const saving = creationPending(workspace.creation) || inspectorPending(inspector);
  const busy = workspace.phase === 'running' || workspace.phase === 'refreshing' || saving;
  const needsAttention = !!(workspace.problem || workspace.scopeNotice || workspace.outcome?.truncated || workspace.outcome?.notices.length || workspace.outcome?.pendingRelationships.size ||
    workspace.exploration.phase === 'error' || workspace.exploration.hasMore || workspace.exploration.budgetBlocked || workspace.exploration.budgetError);
  const attentionKey = needsAttention ? JSON.stringify([workspace.problem, workspace.scopeNotice, workspace.outcome?.truncated, workspace.outcome?.notices,
    workspace.outcome?.pendingRelationships.size, workspace.exploration.message, workspace.exploration.budgetError]) : '';
  const queryStatus = needsAttention ? 'Needs attention' : workspace.phase === 'running' ? 'Running…' : workspace.phase === 'refreshing' ? 'Loading endpoints…'
    : workspace.exploration.phase === 'loading' ? 'Exploring…' : workspace.outcome ? workspace.outcome.records === 0 ? 'Complete · no records'
      : !workspace.outcome.hasGraphValues ? 'Complete · no graph' : 'Complete' : '';
  const explore = (request: ExplorationRequest) => { if (connection.scope) void queries.explore(connection.scope, request); };
  const create = (request: CreationRequest) => {
    if (connection.scope) void queries.create(connection.scope, request);
  };
  return <main className="editor-shell" data-workspace-generation={workspace.generation}>
    <aside className="catalog-panel" aria-label="Database catalog">
      <CatalogPanel state={catalog} connected={connected} busy={busy} onRefresh={onRefreshCatalog} appearance={appearance.settings} onLabel={(label) => { if (connection.scope) void queries.sampleLabel(connection.scope, label); }} />
      {connection.scope && <section className="database-info"><h3>Connection details</h3><dl>
        <dt>Database</dt><dd>{connection.scope.database}</dd>
        <dt>Server</dt><dd>{connection.scope.server}</dd>
        <dt>Query language</dt><dd>Cypher {connection.scope.cypher}</dd>
      </dl></section>}
    </aside>
    <div className="query-and-graph">
      <QueryEditor connected={connected} busy={busy}
        needsAttention={needsAttention} attentionKey={attentionKey} status={queryStatus}
        onRun={(text, parameters, budget) => { if (connection.scope) void queries.run(connection.scope, text, parameters, budget); }}>
        <QueryStatus state={workspace} onRefresh={() => { if (connection.scope) void queries.refresh(connection.scope); }} onDismissNotice={queries.dismissNotice} />
        <ExplorationPanel key={`limits:${workspace.connectionGeneration}:${workspace.resultVersion}`} state={workspace} connected={connected} onExplore={explore} onBudget={queries.setExplorationBudget} />
      </QueryEditor>
      <GraphCanvas key={`${workspace.connectionGeneration}:${workspace.resultVersion}`} connected={connected} onConnect={onConnect}
        appearance={appearance.settings}
        workspace={workspace} onSelect={queries.select} busy={busy || workspace.exploration.phase === 'loading'} onExplore={explore} onDismiss={queries.dismiss}
        onCreate={create} onMove={queries.movePositions} creationLocked={creationBlocked(workspace.creation) || !!inspector.draft || inspector.phase === 'unresolved'} mutationPending={saving}
        onDelete={queries.inspector.requestDelete} deleteDisabled={busy || inspector.phase === 'unresolved' || creationBlocked(workspace.creation)} onRenameRelationship={queries.renameRelationshipType}>
        <CreationStatus state={workspace.creation} onCheck={() => { void queries.reconcileCreation(); }} onAcknowledge={queries.acknowledgeCreation} />
      </GraphCanvas>
    </div>
    <aside className="inspector-panel" aria-label="Inspector and appearance">
      <Inspector workspace={workspace} busy={busy || workspace.exploration.phase === 'loading' || creationBlocked(workspace.creation)} dismissDisabled={saving} onExpand={(nodeId) => explore({ kind: 'expand', nodeId })} onDismiss={queries.dismiss}
        controller={queries.inspector} state={inspector} catalog={catalog} appearance={appearance.settings} />
      <AppearancePanel key={appearance.scopeKey ?? 'disconnected'} labels={styleLabels} settings={appearance.settings} notice={appearance.notice} connected={connected} onChange={appearance.update} onReset={appearance.reset} />
    </aside>
  </main>;
}
