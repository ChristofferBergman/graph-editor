import { FilledButton } from '@neo4j-ndl/react/filled-button';
import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';
import type { ConnectionState } from '../../neo4j/ConnectionService';

export function ConnectionStatus({ state, onConnect, onDisconnect, disabled = false }: {
  state: ConnectionState; onConnect: () => void; onDisconnect: () => void; disabled?: boolean;
}) {
  return <div className="connection-status">
    <div className="connection-summary" role="status">
      <span className={`connection-dot ${state.status}`} aria-hidden="true" />
      <span>{state.status === 'connected' ? 'Connected' : state.status === 'connecting' ? 'Connecting…' : state.status === 'failed' ? 'Connection failed' : 'Disconnected'}</span>
      {state.scope && <span className="connection-target">{state.scope.url} · {state.scope.database} · {state.scope.username}</span>}
    </div>
    <div className="connection-actions">
      {state.status === 'connected' ? <>
        <OutlinedButton size="small" isDisabled={disabled} onClick={onConnect}>Reconnect</OutlinedButton>
        <OutlinedButton size="small" isDisabled={disabled} onClick={onDisconnect}>Disconnect</OutlinedButton>
      </> : state.status === 'connecting'
        ? <OutlinedButton size="small" onClick={onDisconnect}>Cancel connection</OutlinedButton>
        : <FilledButton size="small" onClick={onConnect}>{state.status === 'failed' ? 'Retry connection' : 'Connect'}</FilledButton>}
    </div>
  </div>;
}
