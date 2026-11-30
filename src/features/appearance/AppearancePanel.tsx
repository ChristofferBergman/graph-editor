import { useState } from 'react';
import { Combobox } from '@neo4j-ndl/react/combobox';
import { TextInput } from '@neo4j-ndl/react/text-input';
import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';
import { labelAppearance, labelColor, labelPalette, orderLabels, setLabelAppearance, validColor } from './appearance';
import type { AppearanceSettings, LabelAppearance } from './appearance';

export function AppearancePanel({ labels, settings, notice, connected, onChange, onReset }: {
  labels: string[]; settings: AppearanceSettings; notice: string | null; connected: boolean;
  onChange: (settings: AppearanceSettings) => void; onReset: () => void;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const names = orderLabels([...labels, ...settings.priority, ...settings.labels.map((style) => style.label)], settings);
  const label = chosen && names.includes(chosen) ? chosen : names[0];
  function move(index: number, direction: number) {
    const priority = [...names];
    const a = priority[index], b = priority[index + direction];
    if (a === undefined || b === undefined) return;
    [priority[index], priority[index + direction]] = [b, a];
    onChange({ ...settings, priority });
  }
  return <section className="appearance-panel" aria-label="Appearance">
    <h3>Appearance</h3>
    {!connected ? <p>Connect to customize this database’s appearance.</p> : <>
      <p>Changes apply immediately and save in this browser. Graph data stays unchanged.</p>
      {notice && <p className="appearance-notice" role="status">{notice}</p>}
      {names.length === 0 ? <p>Load labels or run a graph query to start styling.</p> : <>
        <details className="appearance-priority" open>
          <summary>Label priority · highest first</summary>
          <p>The first matching label sets a node’s color and caption.</p>
          <ol aria-label="Label priority">{names.map((name, index) => <li key={name}>
            <span className="appearance-swatch" style={{ backgroundColor: labelColor(name, settings) }} aria-hidden="true" />
            <span className="appearance-label">{name}</span>
            <OutlinedButton size="small" isDisabled={index === 0} htmlAttributes={{ 'aria-label': `Raise priority for ${name}` }} onClick={() => move(index, -1)}>↑</OutlinedButton>
            <OutlinedButton size="small" isDisabled={index === names.length - 1} htmlAttributes={{ 'aria-label': `Lower priority for ${name}` }} onClick={() => move(index, 1)}>↓</OutlinedButton>
          </li>)}</ol>
        </details>
        <Combobox label="Style label" size="small" isFluid isMulti={false} isSearchable
          options={names.map((name) => ({ value: name, label: name }))} value={label ? { value: label, label } : null}
          onChange={(option) => { if (option) setChosen(option.value); }} />
        {label && <LabelStyleEditor key={label} label={label} settings={settings} onChange={onChange} />}
      </>}
      <p>Missing or empty captions show the chosen label. Unlabeled nodes stay neutral and show “Unlabeled”.</p>
      <OutlinedButton size="small" onClick={onReset}>Reset appearance</OutlinedButton>
    </>}
  </section>;
}

function LabelStyleEditor({ label, settings, onChange }: {
  label: string; settings: AppearanceSettings; onChange: (settings: AppearanceSettings) => void;
}) {
  const style = labelAppearance(label, settings);
  const [colorDraft, setColorDraft] = useState<{ settings: AppearanceSettings; text: string } | null>(null);
  const [captionDraft, setCaptionDraft] = useState<{ settings: AppearanceSettings; text: string } | null>(null);
  const color = colorDraft?.settings === settings ? colorDraft.text : style.color;
  const property = captionDraft?.settings === settings ? captionDraft.text : style.caption.kind === 'property' ? style.caption.property : 'name';
  const update = (patch: Partial<LabelAppearance>) => onChange(setLabelAppearance(settings, { ...style, ...patch }));
  return <div className="appearance-fields" role="group" aria-label={`Style for ${label}`}>
    <TextInput label="Color" size="small" isFluid value={color} errorText={validColor(color) ? undefined : 'Use a hex color such as #80d8cc.'}
      htmlAttributes={{ 'aria-label': `Color for ${label}`, spellCheck: false, autoComplete: 'off' }}
      onChange={(event) => {
        const text = event.target.value; setColorDraft({ settings, text });
        if (validColor(text)) update({ color: text.toLowerCase() });
      }} />
    <div className="appearance-palette" role="group" aria-label="Color presets">{[...labelPalette, '#1f2937', '#ffffff'].map((color) =>
      <OutlinedButton key={color} size="small" style={{ backgroundColor: color }} htmlAttributes={{ 'aria-label': `Use color ${color}`, 'aria-pressed': style.color === color }}
        onClick={() => { setColorDraft(null); update({ color }); }}><span aria-hidden="true">&nbsp;</span></OutlinedButton>)}</div>
    <Combobox label="Caption" size="small" isFluid isMulti={false} isSearchable={false}
      options={[{ value: 'property', label: 'Property value' }, { value: 'label', label: 'Label name' }]}
      value={style.caption.kind === 'property' ? { value: 'property', label: 'Property value' } : { value: 'label', label: 'Label name' }}
      onChange={(option) => { if (option) { setCaptionDraft(null); update({ caption: option.value === 'label' ? { kind: 'label' } : { kind: 'property', property: 'name' } }); } }} />
    {style.caption.kind === 'property' && <TextInput label="Caption property" size="small" isFluid value={property}
      errorText={property.length ? undefined : 'Enter a property key.'} helpText="Exact property key; missing values fall back to the label."
      htmlAttributes={{ spellCheck: false, autoComplete: 'off' }} onChange={(event) => {
        const text = event.target.value; setCaptionDraft({ settings, text });
        if (text.length) update({ caption: { kind: 'property', property: text } });
      }} />}
    <OutlinedButton size="small" onClick={() => {
      setColorDraft(null); setCaptionDraft(null); onChange({ ...settings, labels: settings.labels.filter((entry) => entry.label !== label) });
    }}>Use default style</OutlinedButton>
  </div>;
}
