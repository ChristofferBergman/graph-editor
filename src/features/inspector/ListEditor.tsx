import { useEffect, useRef } from 'react';
import { Combobox } from '@neo4j-ndl/react/combobox';
import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';
import type { ListDraft } from './propertyCodec';
import { listElementTypes, changeScalarType } from './propertyCodec';
import { ScalarInput } from './ScalarInput';
import { temporalLabel } from './temporalCodec';
import type { PropertyErrors } from '../../state/inspectorDraft';
import { isPointType, pointSystems } from './pointCodec';
import type { UuidCapability } from '../../neo4j/propertyCapabilities';

export function ListEditor({ name, list, uuid, errors, disabled, onChange }: {
  name: string; list: ListDraft; uuid: UuidCapability; errors?: PropertyErrors; disabled: boolean; onChange: (list: ListDraft) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const previousNext = useRef(list.nextEntry);
  useEffect(() => {
    if (list.nextEntry > previousNext.current) root.current?.querySelector<HTMLElement>('li:last-child input')?.focus();
    previousNext.current = list.nextEntry;
  }, [list.nextEntry]);
  function move(index: number, offset: number) {
    const entries = [...list.entries];
    const [entry] = entries.splice(index, 1);
    if (entry) entries.splice(index + offset, 0, entry);
    onChange({ ...list, entries });
  }
  return <div ref={root} className="list-editor">
    <Combobox label={`Element type for ${name}`} isMulti={false} isSearchable={false} isFluid size="small" isDisabled={disabled}
      options={listElementTypes.map((type) => ({ value: type, label: isPointType(type) ? pointSystems[type].label : temporalLabel(type), isDisabled: type === 'UUID' && !uuid.enabled, ...(type === 'UUID' && !uuid.enabled ? { description: uuid.reason } : {}) }))} value={{ value: list.elementType, label: isPointType(list.elementType) ? pointSystems[list.elementType].label : temporalLabel(list.elementType), isDisabled: false }}
      onChange={(option) => { if (option) onChange({ ...list, elementType: option.value, entries: list.entries.map((entry) => ({ id: entry.id, ...changeScalarType(entry, option.value) })) }); }} />
    {list.entries.length === 0 && <p>Empty list []. Choose an element type, then add entries.</p>}
    {list.entries.length > 1 && <p>All entries use the selected type. Keep at most one entry to switch to a scalar.</p>}
    {errors?.value && !errors.entries?.size && <p role="alert">{errors.value}</p>}
    <ol className="list-entries" aria-label={`Entries for ${name}`}>{list.entries.map((entry, index) => <li key={entry.id}>
      <ScalarInput type={list.elementType} text={entry.text} point={entry.point} label={`Entry ${index + 1} for ${name}`} error={errors?.entries?.get(entry.id)} pointErrors={errors?.entryPoints?.get(entry.id)} disabled={disabled}
        onChange={(text) => onChange({ ...list, entries: list.entries.map((item) => item.id === entry.id ? { ...item, text } : item) })}
        onPointChange={(point) => onChange({ ...list, entries: list.entries.map((item) => item.id === entry.id ? { ...item, point } : item) })} />
      <div className="list-entry-actions">
        <OutlinedButton size="small" isDisabled={disabled || index === 0} htmlAttributes={{ 'aria-label': `Move entry ${index + 1} up in ${name}` }} onClick={() => move(index, -1)}>Up</OutlinedButton>
        <OutlinedButton size="small" isDisabled={disabled || index === list.entries.length - 1} htmlAttributes={{ 'aria-label': `Move entry ${index + 1} down in ${name}` }} onClick={() => move(index, 1)}>Down</OutlinedButton>
        <OutlinedButton size="small" isDisabled={disabled} htmlAttributes={{ 'aria-label': `Remove entry ${index + 1} from ${name}` }} onClick={() => onChange({ ...list, entries: list.entries.filter((item) => item.id !== entry.id) })}>Remove</OutlinedButton>
      </div>
    </li>)}</ol>
    <OutlinedButton size="small" isDisabled={disabled} htmlAttributes={{ 'aria-label': `Add entry to ${name}` }} onClick={() => onChange({ ...list, entries: [...list.entries, { id: String(list.nextEntry), ...changeScalarType({ text: '' }, list.elementType) }], nextEntry: list.nextEntry + 1 })}>Add entry</OutlinedButton>
  </div>;
}
