import { TextInput } from '@neo4j-ndl/react/text-input';
import { Combobox } from '@neo4j-ndl/react/combobox';
import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';
import { FilledButton } from '@neo4j-ndl/react/filled-button';
import type { InspectorController, InspectorState } from '../../state/InspectorController';
import { inspectorPending } from '../../state/InspectorController';
import { draftDirty, validateDraft } from '../../state/inspectorDraft';
import { useEffect, useRef } from 'react';
import type { CatalogState } from '../../state/Catalog';
import { scalarTypes, containsUnsupportedValue } from './propertyCodec';
import { propertyDisplay } from './propertyDisplay';
import { NamePicker } from './NamePicker';
import { labelColor } from '../graph/visualization';
import { ScalarInput } from './ScalarInput';
import { temporalLabel } from './temporalCodec';
import { ListEditor } from './ListEditor';
import type { EditableType } from './propertyCodec';
import { isPointType, pointSystems } from './pointCodec';
import { PropertyValue } from './PropertyValue';

function typeLabel(type: EditableType) { return isPointType(type) ? pointSystems[type].label : temporalLabel(type); }

export function InspectorForm({ state, controller, catalog }: { state: InspectorState; controller: InspectorController; catalog: CatalogState }) {
  const draft = state.draft;
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.phase !== 'error' || state.navigation) return;
    const invalid = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    const details = invalid?.closest('details');
    if (details) details.open = true;
    invalid?.focus({ preventScroll: true }); invalid?.scrollIntoView?.({ block: 'nearest' });
  }, [state.phase, state.message, state.navigation]);
  if (!draft) return null;
  const errors = validateDraft(draft);
  const pending = inspectorPending(state);
  const disabled = pending || state.phase === 'unresolved';
  const uuid = controller.getUuidCapability();
  return <form ref={form} className="inspector-form" aria-label="Entity draft" onSubmit={(event) => { event.preventDefault(); void controller.save(); }}>
    <p>Changes stay in this draft until Save.</p>
    {!uuid.enabled && <p className="property-type">{uuid.reason}</p>}
    {'labels' in draft.original ? <>
      <h3>Node labels</h3><div className="draft-labels">{draft.labels.map((name) => <span className="label-chip" style={{ backgroundColor: labelColor(name) }} key={name}>{name}
        <OutlinedButton size="small" isDisabled={disabled} htmlAttributes={{ 'aria-label': `Remove label ${name}` }} onClick={() => controller.update((current) => ({ ...current, labels: current.labels.filter((label) => label !== name) }))}>×</OutlinedButton></span>)}</div>
      <NamePicker label="Add label" names={catalog.labels.names} excluded={draft.labels} disabled={disabled} onPick={(name) => controller.update((current) => ({ ...current, labels: current.labels.includes(name) ? current.labels : [...current.labels, name] }))} />
    </> : <NamePicker label="Relationship type" names={catalog.relationshipTypes.names} value={draft.type} disabled={disabled} onPick={(type) => controller.update((current) => ({ ...current, type }))} />}
    <h3>Properties</h3>
    {draft.rows.length === 0 && <p>No properties.</p>}
    {draft.rows.map((row) => {
      const name = row.key || `new property ${Number(row.id) + 1}`;
      const native = row.originalKey === null ? undefined : draft.original.properties[row.originalKey];
      const types: EditableType[] = row.type === 'List' && (row.list?.entries.length ?? 0) > 1 ? ['List'] : row.type === 'Bytes' ? scalarTypes : [...scalarTypes, 'List'];
      return <fieldset className="draft-property" key={row.id} data-testid={`draft-property-${row.id}`} disabled={disabled}>
        <legend>{name}{row.removed ? ' · marked for removal' : ''}</legend>
        {!row.removed && <>
          {row.originalKey === null && <TextInput label={`Key for property ${Number(row.id) + 1}`} value={row.key} isFluid size="small" isDisabled={disabled} errorText={errors.properties.get(row.id)?.key} onChange={(event) => controller.property(row.id, { key: event.target.value })} />}
          {row.type === 'Unsupported' ? <><span className="property-type">{propertyDisplay(native, 0).type} · Read only (preserved)</span><PropertyValue value={native} />{containsUnsupportedValue(native) && <p>Changing or removing this property requires a driver upgrade so concurrent changes can be checked.</p>}</>
            : <>
              <Combobox label={`Type for ${name}`} isMulti={false} isSearchable={false} isFluid size="small" isDisabled={disabled}
                options={types.map((type) => ({ value: type, label: typeLabel(type), isDisabled: type === 'UUID' && !uuid.enabled, ...(type === 'UUID' && !uuid.enabled ? { description: uuid.reason } : {}) }))} value={{ value: row.type, label: typeLabel(row.type), isDisabled: false }}
                onChange={(option) => { if (option) controller.propertyType(row.id, option.value); }} />
              {row.type === 'List' && row.list ? <ListEditor name={name} list={row.list} uuid={uuid} errors={errors.properties.get(row.id)} disabled={disabled} onChange={(list) => controller.property(row.id, { list })} />
                : row.type !== 'List' && <ScalarInput type={row.type} text={row.text} point={row.point} label={`Value for ${name}`} error={errors.properties.get(row.id)?.value} pointErrors={errors.properties.get(row.id)?.point} disabled={disabled} onChange={(text) => controller.property(row.id, { text })} onPointChange={(point) => controller.property(row.id, { point })} />}
            </>}
        </>}
        <OutlinedButton size="small" isDisabled={disabled || containsUnsupportedValue(native)} htmlAttributes={{ 'aria-label': row.removed ? `Restore ${name}` : `Remove ${name}` }} onClick={() => row.originalKey === null ? controller.update((current) => ({ ...current, rows: current.rows.filter((item) => item.id !== row.id) })) : controller.property(row.id, { removed: !row.removed })}>{row.removed ? 'Restore property' : 'Remove property'}</OutlinedButton>
      </fieldset>;
    })}
    <OutlinedButton size="small" isDisabled={disabled} onClick={controller.addProperty}>Add property</OutlinedButton>
    <div className="inspector-actions"><FilledButton type="submit" size="small" isDisabled={disabled || !draftDirty(draft)} isLoading={state.phase === 'saving'}>Save</FilledButton>
      <OutlinedButton size="small" isDisabled={pending} onClick={controller.cancel}>Cancel</OutlinedButton></div>
  </form>;
}
