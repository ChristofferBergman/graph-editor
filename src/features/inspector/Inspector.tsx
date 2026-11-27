import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';
import type { WorkspaceState } from '../../state/workspace';
import { labelColor } from '../graph/visualization';
import { propertyDisplay } from './propertyDisplay';

export function Inspector({ workspace, busy, onExpand, onDismiss, dismissDisabled = false }: {
  workspace: WorkspaceState; busy: boolean; onExpand: (id: string) => void; onDismiss: (selection: NonNullable<WorkspaceState['selection']>) => void;
  dismissDisabled?: boolean;
}) {
  const selection = workspace.selection;
  const entity = selection?.kind === 'node' ? workspace.nodes.get(selection.elementId) : selection ? workspace.relationships.get(selection.elementId) : undefined;
  return <section><h2>Inspector</h2>{!entity || !selection ? <p>Select a graph entity to inspect its labels, type and properties.</p> : <>
    <h3 className="inspector-entity-heading">{'labels' in entity ? 'Node details' : 'Relationship details'}</h3>
    {'labels' in entity ? <div className="catalog-chips" aria-label="Labels">{entity.labels.length ? [...entity.labels].sort().map((label) => <span className="label-chip" style={{ backgroundColor: labelColor(label) }} key={label}>{label}</span>) : <span className="label-chip">Unlabeled</span>}</div>
      : <><p>Type: <strong>{entity.type}</strong></p><dl className="entity-fields"><dt>From (elementId)</dt><dd>{entity.startNodeElementId}</dd><dt>To (elementId)</dt><dd>{entity.endNodeElementId}</dd></dl><p>Direction: From → To</p></>}
    <dl className="entity-fields"><dt>elementId</dt><dd>{entity.elementId}</dd></dl>
    <h3>Properties <span className="read-only-note">Read only</span></h3>
    {Object.keys(entity.properties).length === 0 ? <p>No properties.</p> : <dl className="property-fields">{Object.entries(entity.properties).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, value]) => {
      const display = propertyDisplay(value);
      return <div key={key}><dt>{key}<span className="property-type">{display.type}</span></dt><dd>{display.text}</dd></div>;
    })}</dl>}
    <div className="inspector-actions">{selection.kind === 'node' && <OutlinedButton size="small" isDisabled={busy} onClick={() => onExpand(entity.elementId)}>Expand</OutlinedButton>}
      <OutlinedButton size="small" isDisabled={dismissDisabled} onClick={() => onDismiss(selection)}>Dismiss</OutlinedButton></div>
    <p>Dismiss only hides this entity from the view.</p>
  </>}</section>;
}
