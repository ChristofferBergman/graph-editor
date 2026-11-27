import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';
import type { CreationState } from '../../state/creation';
import { canReconcile } from '../../neo4j/creationOperations';

export function CreationStatus({ state, onCheck, onAcknowledge }: { state: CreationState; onCheck: () => void; onAcknowledge: () => void }) {
  if (!state.message) return null;
  const unresolved = state.phase === 'unresolved';
  return <div className="creation-feedback" role={state.phase === 'error' || unresolved ? 'alert' : 'status'}>
    <p>{state.message}</p>{state.problem?.code && <p className="error-code">{state.problem.code}</p>}
    {unresolved && <>
      <p>{state.problem?.outcome === 'committed' ? 'The statement committed; its displayed result needs verification.' : 'The save outcome is uncertain. The data may already exist.'} Creation is paused until you verify the database. No write was retried.</p>
      {state.problem && <p className="entity-id">Returned elementIds: {[...state.problem.candidates.nodes.keys(), ...state.problem.candidates.relationships.keys()].join(', ') || 'none received'}</p>}
      <OutlinedButton size="small" isDisabled={!state.request || !state.problem || !canReconcile(state.request, state.problem.candidates)} onClick={onCheck}>Check saved entities</OutlinedButton>
      <OutlinedButton size="small" onClick={onAcknowledge}>I checked the database</OutlinedButton>
      <p>If the read cannot confirm the result, run a safe read against the database before acknowledging. A missing result does not prove rollback.</p>
    </>}
    {(state.phase === 'error' || state.phase === 'success') && <OutlinedButton size="small" onClick={onAcknowledge}>Dismiss creation notice</OutlinedButton>}
  </div>;
}
