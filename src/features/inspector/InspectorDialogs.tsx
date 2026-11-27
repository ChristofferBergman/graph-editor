import { Dialog } from '@neo4j-ndl/react/dialog';
import { FilledButton } from '@neo4j-ndl/react/filled-button';
import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';
import type { InspectorController, InspectorState } from '../../state/InspectorController';
import { inspectorPending } from '../../state/InspectorController';
import { RelationshipTypeDialog } from './RelationshipTypeDialog';

export function InspectorDialogs({ state, controller, typeNames = [] }: { state: InspectorState; controller: InspectorController; typeNames?: string[] }) {
  const busy = inspectorPending(state);
  return <><RelationshipTypeDialog state={state} controller={controller} names={typeNames} />{state.navigation && <Dialog isOpen size="small" onClose={() => { if (!busy) void controller.resolveNavigation('cancel'); }}>
    <Dialog.Header>Unsaved inspector changes</Dialog.Header>
    <Dialog.Description>Save or discard your draft before you {state.navigation}, or cancel that action.</Dialog.Description>
    <Dialog.Content>{state.message && (state.phase === 'error' || state.phase === 'unresolved') && <p role="alert">{state.message}</p>}</Dialog.Content>
    <Dialog.Actions><OutlinedButton isDisabled={busy} onClick={() => { void controller.resolveNavigation('cancel'); }}>Cancel action</OutlinedButton>
      <OutlinedButton isDisabled={busy} onClick={() => { void controller.resolveNavigation('discard'); }}>Discard changes</OutlinedButton>
      <FilledButton isDisabled={busy || state.phase === 'unresolved'} isLoading={state.phase === 'saving'} onClick={() => { void controller.resolveNavigation('save'); }}>Save changes</FilledButton></Dialog.Actions>
  </Dialog>}
    {state.deleteTarget && !state.navigation && <Dialog isOpen size="small" onClose={controller.cancelDelete}>
      <Dialog.Header>Delete {state.deleteTarget.kind}</Dialog.Header>
      <Dialog.Description>{state.deleteTarget.kind === 'node' ? 'Delete this node and all its relationships, including relationships outside this view. Neighboring nodes will remain.' : 'Delete only this relationship. Both endpoint nodes will remain.'} This cannot be undone in the app.</Dialog.Description>
      <Dialog.Content><p className="entity-id">elementId: {state.deleteTarget.elementId}</p></Dialog.Content>
      <Dialog.Actions><OutlinedButton isDisabled={busy} onClick={controller.cancelDelete}>Cancel deletion</OutlinedButton>
        <FilledButton isDisabled={busy} isLoading={state.phase === 'deleting'} onClick={() => { void controller.confirmDelete(); }}>Delete {state.deleteTarget.kind}</FilledButton></Dialog.Actions>
    </Dialog>}
  </>;
}
