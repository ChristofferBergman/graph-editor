import { Combobox } from '@neo4j-ndl/react/combobox';
import { useRef, useState } from 'react';

export function NamePicker({ label, names, excluded = [], value = null, disabled, onPick, onAccept, initiallyOpen = false, onEscape, onTextChange }: {
  label: string; names: string[]; excluded?: string[]; value?: string | null; disabled: boolean; onPick: (name: string) => void;
  onAccept?: (name: string) => void; initiallyOpen?: boolean; onEscape?: () => void;
  onTextChange?: (name: string) => void;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const [search, setSearch] = useState(initiallyOpen ? value ?? '' : '');
  const selectInitialText = useRef(initiallyOpen);
  const enterSelection = useRef<string | null>(null);
  const [initialValue] = useState(value);
  const selectedName = onTextChange ? initialValue : value;
  const all = [...new Set([...names, ...(selectedName === null ? [] : [selectedName])])];
  const options = all.filter((name) => !excluded.includes(name)).sort().map((name) => ({ value: name, label: name }));
  function pick(name: string) { onPick(name); setSearch(''); setOpen(false); }
  return <div onChangeCapture={(event) => {
    if (!disabled && event.target instanceof HTMLInputElement && event.target.getAttribute('role') === 'combobox') onTextChange?.(event.target.value);
  }} onFocusCapture={(event) => {
    if (selectInitialText.current && event.target instanceof HTMLInputElement) { event.target.select(); selectInitialText.current = false; }
  }} onKeyDownCapture={(event) => {
    if ((event.key === 'Enter' || event.key === 'Escape') && (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)) { event.stopPropagation(); return; }
    if (event.key === 'Escape' && onEscape) { event.preventDefault(); event.stopPropagation(); onEscape(); return; }
    if (event.key !== 'Enter') return;
    enterSelection.current = null;
    if (event.repeat || disabled) { event.stopPropagation(); event.preventDefault(); return; }
    if (event.target instanceof HTMLInputElement) {
      // Needle handles a highlighted suggestion. Without one, accept the exact
      // typed spelling instead of requiring an extra arrow key or mouse click.
      if (event.target.getAttribute('aria-activedescendant')) return;
      event.preventDefault(); event.stopPropagation();
      const name = search || value;
      if (name && !excluded.includes(name)) { pick(name); onAccept?.(name); }
    } else if (!open && onAccept && value) {
      event.preventDefault(); event.stopPropagation(); onAccept(value);
    }
  }} onKeyDown={(event) => {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement && !event.nativeEvent.isComposing) {
      event.preventDefault(); event.stopPropagation();
      // onChange runs synchronously before this bubble handler; accepting an
      // already selected suggestion may not emit onChange, so retain value.
      const name = enterSelection.current ?? value;
      enterSelection.current = null;
      if (name) onAccept?.(name);
    }
  }}><Combobox label={label} isMulti={false} isFluid size="small" isDisabled={disabled} isClearable={false}
    isOpen={open} onOpenChange={(next) => { setOpen(next); if (!next) setSearch(''); }} searchValue={search} onSearchChange={setSearch}
    options={options} value={value === null ? null : { value, label: value }}
    onChange={(option) => { if (option) { enterSelection.current = option.value; pick(option.value); } }}
    isCreatable searchPlaceholder={`Find or enter ${label.toLowerCase()}`}
    filterOption={(option, query) => option.label.toLowerCase().startsWith(query.toLowerCase())}
    isValidNewOption={(name) => name.length > 0 && !all.includes(name) && !excluded.includes(name)}
    formatCreateLabel={(name) => `Use new name “${name}”`} placeholder="Choose or enter a name" /></div>;
}
