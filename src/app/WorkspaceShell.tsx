import { useState } from 'react';
import { TextArea } from '@neo4j-ndl/react/text-area';
import { FilledButton } from '@neo4j-ndl/react/filled-button';
import { GraphCanvas } from '../features/graph/GraphCanvas';
import type { ConnectionState } from '../neo4j/ConnectionService';
import type { WorkspaceState } from '../state/workspace';

export function WorkspaceShell({ connection, workspace, onConnect }: {
  connection: ConnectionState; workspace: WorkspaceState; onConnect: () => void;
}) {
  const [query, setQuery] = useState('MATCH (n) RETURN n LIMIT 25');
  const connected = connection.status === 'connected';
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
      <section className="query-panel" aria-label="Cypher editor">
        <div className="query-heading"><h2>Cypher</h2><FilledButton size="small" isDisabled htmlAttributes={{ title: 'Query execution arrives in milestone 3' }}>Run</FilledButton></div>
        <TextArea ariaLabel="Cypher query" value={query} isFluid
          htmlAttributes={{ onChange: (event) => setQuery(event.target.value), spellCheck: false, rows: 3 }} />
        <p>Query execution arrives in milestone 3. You can verify your connection now.</p>
      </section>
      <GraphCanvas key={workspace.generation} connected={connected} onConnect={onConnect} />
    </div>
    <aside className="inspector-panel" aria-label="Inspector and appearance">
      <section><h2>Inspector</h2><p>Select a graph entity to inspect its labels, type and properties.</p></section>
      <section><h3>Appearance</h3><p>Label colors and captions will be configurable when graph results are available.</p></section>
    </aside>
  </main>;
}
