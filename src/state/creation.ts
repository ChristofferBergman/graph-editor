import type { CreationFailure, CreationRequest } from '../neo4j/creationOperations';
export interface CreationState {
  phase: 'idle' | 'saving' | 'success' | 'error' | 'unresolved' | 'checking';
  message: string | null;
  problem: CreationFailure | null;
  request: CreationRequest | null;
}
export const emptyCreation = (): CreationState => ({ phase: 'idle', message: null, problem: null, request: null });
export function creationPending(state: CreationState) { return state.phase === 'saving' || state.phase === 'checking'; }
export function creationBlocked(state: CreationState) { return creationPending(state) || state.phase === 'unresolved'; }
