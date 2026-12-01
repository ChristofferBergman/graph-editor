import { useRef } from 'react';
import { Menu } from '@neo4j-ndl/react/menu';
import type { WorkspaceState } from '../../state/workspace';
import type { ExplorationRequest } from '../../neo4j/explorationOperations';

export interface ContextTarget { x: number; y: number; selection: WorkspaceState['selection'] }
export function GraphContextMenu({ target, busy, hasNodes, onExplore, onDismiss, onClose, onCreate, canCreate, dismissDisabled, onDelete, deleteDisabled, onUnpin, onClone, cloneDisabled }: {
  target: ContextTarget; busy: boolean; hasNodes: boolean; onExplore: (request: ExplorationRequest) => void;
  onDismiss: (selection: NonNullable<WorkspaceState['selection']>) => void; onClose: () => void;
  onCreate: () => void; canCreate: boolean; dismissDisabled: boolean;
  onDelete?: (selection: NonNullable<WorkspaceState['selection']>) => void; deleteDisabled: boolean;
  onUnpin: (nodeId: string) => void;
  onClone: (nodeId: string) => void; cloneDisabled: boolean;
}) {
  const anchor = useRef<HTMLSpanElement>(null);
  const selection = target.selection;
  return <><span ref={anchor} className="context-anchor" style={{ left: target.x, top: target.y }} />
    <Menu isOpen anchorRef={anchor} strategy="fixed" placement="bottom-start-top-start" minWidth={225} onClose={onClose} htmlAttributes={{ 'aria-label': `${selection?.kind ?? 'Canvas'} actions` }}>
      {selection?.kind === 'node' && <Menu.Item title="Expand" isDisabled={busy} onClick={() => onExplore({ kind: 'expand', nodeId: selection.elementId })} />}
      {selection && <Menu.Item title="Dismiss" description="Hide from this view" isDisabled={dismissDisabled} onClick={() => onDismiss(selection)} />}
      {selection?.kind === 'node' && <Menu.Item title="Unpin" onClick={() => onUnpin(selection.elementId)} />}
      {selection?.kind !== 'relationship' && <Menu.Item title="Show all relationships" isDisabled={busy || !hasNodes} onClick={() => onExplore({ kind: 'reveal', ...(selection ? { nodeId: selection.elementId } : {}) })} />}
      {selection ? <>
        <Menu.Divider />
        {selection.kind === 'node' && <Menu.Item title="Clone" description="Copy labels and properties only" isDisabled={cloneDisabled} onClick={() => onClone(selection.elementId)} />}
        <Menu.Item className="destructive-menu-item" title="Delete" description="Delete from the database…" isDisabled={deleteDisabled || !onDelete} onClick={() => onDelete?.(selection)} />
      </> : <><Menu.Divider /><Menu.Item title="Create new node" description="Save an unlabeled node immediately" isDisabled={!canCreate} onClick={onCreate} /></>}
    </Menu>
  </>;
}
