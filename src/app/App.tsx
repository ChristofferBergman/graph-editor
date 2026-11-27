import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { ConnectionService } from '../neo4j/ConnectionService';
import { ConnectionDialog } from '../features/connection/ConnectionDialog';
import { ConnectionStatus } from '../features/connection/ConnectionStatus';
import type { ConnectionInput } from '../neo4j/connectionDetails';
import { QueryWorkspace, emptyQueryState } from '../state/QueryWorkspace';
import { WorkspaceShell } from './WorkspaceShell';
import { Catalog } from '../state/Catalog';
import { InspectorDialogs } from '../features/inspector/InspectorDialogs';
import { inspectorPending } from '../state/InspectorController';
import { draftDirty } from '../state/inspectorDraft';
import { offerPasswordToManager } from '../features/connection/passwordManager';

const DemoApp = lazy(() => import('./DemoApp'));

export function App({ connectionService }: { connectionService?: ConnectionService }) {
  const [service] = useState(() => connectionService ?? new ConnectionService());
  const connection = useSyncExternalStore(service.subscribe, service.getSnapshot);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [queries] = useState(() => new QueryWorkspace(service));
  const [catalog] = useState(() => new Catalog(service));
  const catalogState = useSyncExternalStore(catalog.subscribe, catalog.getSnapshot);
  const queryState = useSyncExternalStore(queries.subscribe, queries.getSnapshot);
  const inspector = useSyncExternalStore(queries.inspector.subscribe, queries.inspector.getSnapshot);
  // A connection update can render before the controller's subscription runs.
  const workspace = queryState.connectionGeneration === connection.generation ? queryState : emptyQueryState(connection.generation);

  useEffect(() => {
    queries.syncConnection();
    const unsubscribe = service.subscribe(queries.syncConnection);
    return () => { unsubscribe(); queries.dispose(); };
  }, [queries, service]);

  useEffect(() => {
    catalog.syncConnection();
    const unsubscribe = service.subscribe(catalog.syncConnection);
    return () => { unsubscribe(); catalog.dispose(); };
  }, [catalog, service]);

  useEffect(() => {
    const close = () => { void service.dispose(); };
    window.addEventListener('pagehide', close);
    return () => { window.removeEventListener('pagehide', close); close(); };
  }, [service]);

  useEffect(() => {
    if (queryState.metadataRevision > 0 && queryState.connectionGeneration === connection.generation) {
      void catalog.refresh('labels'); void catalog.refresh('relationshipTypes');
    }
  }, [catalog, queryState.metadataRevision, queryState.connectionGeneration, connection.generation]);

  useEffect(() => {
    if (!draftDirty(inspector.draft) && !inspectorPending(inspector)) return;
    const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [inspector]);

  const pending = connection.status === 'connecting';
  const openConnection = () => queries.inspector.navigate('change connection', () => setDialogOpen(true));
  const cancelDialog = () => {
    if (pending) service.disconnect();
    setDialogOpen(false);
  };
  const connect = async (input: ConnectionInput) => {
    const connected = await service.connect(input);
    if (connected) { void offerPasswordToManager(input); setDialogOpen(false); }
  };
  if (new URLSearchParams(window.location.search).has('demo')) {
    return <Suspense fallback={<p>Loading gesture demo…</p>}><DemoApp /></Suspense>;
  }
  return (
    <div className="app editor-app">
      <header className="app-header">
        <div className="brand"><span className="brand-symbol" aria-hidden="true">◉</span><h1>Neo4j <span>Visual Editor</span></h1></div>
        <a className="demo-link" href="?demo" onClick={(event) => { event.preventDefault(); queries.inspector.navigate('open the gesture demo', () => window.location.assign('?demo')); }}>Gesture demo</a>
      </header>
      <ConnectionStatus state={connection} disabled={inspectorPending(inspector)} onConnect={openConnection} onDisconnect={() => queries.inspector.navigate('disconnect', service.disconnect)} />
      {connection.status === 'failed' && !dialogOpen && <div className="connection-failure" role="alert">Connection failed. Open Retry connection to review the error and try again.</div>}
      <WorkspaceShell connection={connection} workspace={workspace} queries={queries} catalog={catalogState} onRefreshCatalog={catalog.refresh} onConnect={openConnection} inspector={inspector} />
      <InspectorDialogs state={inspector} controller={queries.inspector} typeNames={catalogState.relationshipTypes.names} />
      {dialogOpen && <ConnectionDialog details={connection.details} pending={pending} problem={connection.problem} onConnect={connect} onCancel={cancelDialog} />}
    </div>
  );
}
