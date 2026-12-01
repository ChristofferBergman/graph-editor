import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';
import type { WorkspaceState } from '../../state/workspace';
import { defaultAppearance, labelColor, labelTextColor } from '../appearance/appearance';
import type { AppearanceSettings } from '../appearance/appearance';
import { propertyDisplay } from './propertyDisplay';
import { PropertyValue } from './PropertyValue';
import { InspectorForm } from './InspectorForm';
import type { InspectorController, InspectorState } from '../../state/InspectorController';
import { inspectorPending } from '../../state/InspectorController';
import type { CatalogState } from '../../state/Catalog';

export function Inspector({ workspace, busy, onExpand, onDismiss, dismissDisabled = false, controller, state, catalog, appearance = defaultAppearance }: {
  workspace: WorkspaceState; busy: boolean; onExpand: (id: string) => void; onDismiss: (selection: NonNullable<WorkspaceState['selection']>) => void;
  dismissDisabled?: boolean;
  controller?: InspectorController; state?: InspectorState; catalog?: CatalogState;
  appearance?: AppearanceSettings;
}) {
  const selection = workspace.selection;
  const entity = selection?.kind === 'node' ? workspace.nodes.get(selection.elementId) : selection ? workspace.relationships.get(selection.elementId) : undefined;
  const editing = !!state?.draft && !state.typeRename;
  const locked = !!state && (inspectorPending(state) || state.phase === 'unresolved');
  return <section><h2>Inspector</h2>
    {state?.message && !state.typeRename && <div className="inspector-feedback" role={state.phase === 'error' || state.phase === 'unresolved' ? 'alert' : 'status'}><p>{state.message}</p>{state.code && <p className="error-code">{state.code}</p>}
      {state.phase === 'unresolved' && <><p>The commit outcome is uncertain. Verify the database before another mutation. No write was retried.</p><OutlinedButton size="small" onClick={controller?.acknowledge}>I verified the database</OutlinedButton></>}
      {(state.phase === 'error' || state.phase === 'unresolved') && <OutlinedButton size="small" onClick={() => { void controller?.reload(); }}>Reload entity and discard draft</OutlinedButton>}
    </div>}
    {!entity || !selection ? <p>Select a graph entity to inspect its labels, type and properties.</p> : <>
    <h3 className="inspector-entity-heading">{'labels' in entity ? 'Node details' : 'Relationship details'}</h3>
    {'labels' in entity ? !editing && <div className="catalog-chips" aria-label="Labels">{entity.labels.length ? [...entity.labels].sort().map((label) => <span className="label-chip" style={{ backgroundColor: labelColor(label, appearance), color: labelTextColor(labelColor(label, appearance)) }} key={label}>{label}</span>) : <span className="label-chip">Unlabeled</span>}</div>
      : <>{!editing && <p>Type: <strong>{entity.type}</strong></p>}<dl className="entity-fields"><dt>From (elementId)</dt><dd>{entity.startNodeElementId}</dd><dt>To (elementId)</dt><dd>{entity.endNodeElementId}</dd></dl><p>Direction: From → To</p></>}
    <dl className="entity-fields"><dt>elementId</dt><dd>{entity.elementId}</dd></dl>
    {editing && state && controller && catalog ? <InspectorForm state={state} controller={controller} catalog={catalog} /> : <><h3>Properties</h3>
    {Object.keys(entity.properties).length === 0 ? <p>No properties.</p> : <dl className="property-fields">{Object.entries(entity.properties).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, value]) => {
      return <div key={key}><dt>{key}<span className="property-type">{propertyDisplay(value, 0).type}</span></dt><dd><PropertyValue key={`${selection.kind}:${selection.elementId}:${key}`} value={value} /></dd></div>;
    })}</dl>}</>}
    <div className="inspector-actions">{selection.kind === 'node' && <OutlinedButton size="small" isDisabled={busy} onClick={() => onExpand(entity.elementId)}>Expand</OutlinedButton>}
      {controller && !editing && <OutlinedButton size="small" isDisabled={busy || locked} onClick={controller.begin}>Edit</OutlinedButton>}
      <OutlinedButton size="small" isDisabled={dismissDisabled} onClick={() => onDismiss(selection)}>Dismiss</OutlinedButton>
      {controller && <OutlinedButton size="small" isDisabled={busy || locked} onClick={() => controller.requestDelete(selection)}>Delete</OutlinedButton>}</div>
    <p>Dismiss only hides this entity from the view.</p>
  </>}</section>;
}
