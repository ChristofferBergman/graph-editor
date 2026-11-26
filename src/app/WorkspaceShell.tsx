import { GraphCanvas } from '../features/graph/GraphCanvas';
import type { ConnectionState } from '../neo4j/ConnectionService';
import type { QueryState, QueryWorkspace } from '../state/QueryWorkspace';
import { QueryEditor } from '../features/query/QueryEditor';
import { QueryStatus } from '../features/query/QueryStatus';

export function WorkspaceShell({ connection, workspace, queries, onConnect }: {
  connection: ConnectionState; workspace: QueryState; queries: QueryWorkspace; onConnect: () => void;
}) {
  const connected = connection.status === 'connected';
  const selected = workspace.selection?.kind === 'node' ? workspace.nodes.get(workspace.selection.elementId)
    : workspace.selection ? workspace.relationships.get(workspace.selection.elementId) : undefined;
  return <main className="editor-shell" data-workspace-generation={workspace.generation}>
    <aside className="catalog-panel" aria-label="Database catalog">
      <h2>Database information</h2>
      <section><h3>Node labels</h3><p>{connected ? 'Label metadata will be available with catalog exploration.' : 'Connect to see your database labels.'}</p></section>
      <section><h3>Relationship types</h3><p>{connected ? 'Relationship metadata will be available with catalog exploration.' : 'Connect to see your relationship types.'}</p></section>
      {connection.scope && <section className="database-info"><h3>Connection details</h3><dl>
        <dt>Database</dt><dd>{connection.scope.database}</dd>
        <dt>Server</dt><dd>{connection.scope.server}</dd>
        <dt>Query language</dt><dd>Cypher {connection.scope.cypher}</dd>
      </dl></section>}
    </aside>
    <div className="query-and-graph">
      <QueryEditor connected={connected} busy={workspace.phase === 'running' || workspace.phase === 'refreshing'}
        onRun={(text, parameters, budget) => { if (connection.scope) void queries.run(connection.scope, text, parameters, budget); }} />
      <QueryStatus state={workspace} onRefresh={() => { if (connection.scope) void queries.refresh(connection.scope); }} onDismissNotice={queries.dismissNotice} />
      <GraphCanvas key={`${workspace.connectionGeneration}:${workspace.resultVersion}`} connected={connected} onConnect={onConnect}
        workspace={workspace} onSelect={queries.select} />
    </div>
    <aside className="inspector-panel" aria-label="Inspector and appearance">
      <section><h2>Inspector</h2>{selected ? <><p>{'labels' in selected ? selected.labels.join(', ') || 'Unlabeled' : selected.type}</p>
        <p>elementId</p><p className="entity-id">{selected.elementId}</p><p>Property inspection and editing follow in the next milestones.</p></>
        : <p>Select a graph entity to inspect its labels, type and properties.</p>}</section>
      <section><h3>Appearance</h3><p>Label colors and captions will be configurable when graph results are available.</p></section>
    </aside>
  </main>;
}
