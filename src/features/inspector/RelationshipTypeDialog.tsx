import { Dialog } from '@neo4j-ndl/react/dialog';
import { FilledButton } from '@neo4j-ndl/react/filled-button';
import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';
import type { InspectorController, InspectorState } from '../../state/InspectorController';
import { inspectorPending } from '../../state/InspectorController';
import { NamePicker } from './NamePicker';

export function RelationshipTypeDialog({ state, controller, names }: { state: InspectorState; controller: InspectorController; names: string[] }) {
  const draft = state.draft;
  if (!state.typeRename || !draft || state.navigation) return null;
  const pending = inspectorPending(state), disabled = pending || state.phase === 'unresolved';
  return <Dialog isOpen size="small" onClose={controller.cancel}>
    <Dialog.Header>Rename relationship type</Dialog.Header>
    <Dialog.Description>Enter saves the selected relationship’s type. Escape cancels.</Dialog.Description>
    <Dialog.Content className="relationship-type-content">
      <p>Current type: <strong>{'type' in draft.original ? draft.original.type : ''}</strong></p>
      <NamePicker key={draft.selection.elementId} label="Relationship type" value={draft.type} names={names} disabled={disabled} initiallyOpen
        onTextChange={(type) => controller.update((current) => ({ ...current, type }))}
        onPick={(type) => controller.update((current) => ({ ...current, type }))} onAccept={(type) => { void controller.saveType(type); }} onEscape={controller.cancel} />
      {state.message && <div role={state.phase === 'error' || state.phase === 'unresolved' ? 'alert' : 'status'}><p>{state.message}</p>{state.code && <p className="error-code">{state.code}</p>}</div>}
      {(state.phase === 'error' || state.phase === 'unresolved') && <OutlinedButton size="small" onClick={() => { void controller.reload(); }}>Reload entity and discard draft</OutlinedButton>}
      {state.phase === 'unresolved' && <><p>The commit outcome is uncertain. Verify the database before another mutation.</p><OutlinedButton size="small" onClick={controller.acknowledge}>I verified the database</OutlinedButton></>}
    </Dialog.Content>
    <Dialog.Actions><OutlinedButton isDisabled={pending} onClick={controller.cancel}>Cancel rename</OutlinedButton>
      <FilledButton isDisabled={disabled} isLoading={state.phase === 'saving'} onClick={() => { void controller.saveType(draft.type); }}>Save type</FilledButton></Dialog.Actions>
  </Dialog>;
}
