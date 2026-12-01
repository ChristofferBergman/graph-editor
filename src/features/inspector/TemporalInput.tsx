import { useState } from 'react';
import { DatePicker } from '@neo4j-ndl/react/date-picker';
import { TextInput } from '@neo4j-ndl/react/text-input';
import { Combobox } from '@neo4j-ndl/react/combobox';
import { calendarDate, calendarText, hasDate, hasZone, offsetOptions, temporalFields, temporalText } from './temporalFields';
import type { CalendarType, TemporalFields } from './temporalFields';
import { temporalHelp } from './temporalCodec';

export function TemporalInput({ type, text, label, error, disabled, onChange }: {
  type: CalendarType; text: string; label: string; error?: string; disabled: boolean; onChange: (text: string) => void;
}) {
  const [exact, setExact] = useState(false);
  const fields = temporalFields(type, text);
  const subject = label.replace(/^Value for /, '');
  function change(patch: Partial<TemporalFields>) {
    onChange(temporalText(type, { ...fields, clock: fields.clock || (text.trim() ? '' : '00:00:00'), ...patch }));
  }
  const date = calendarDate(fields.date);
  const offsets = offsetOptions.some((option) => option.value === fields.offset) ? offsetOptions : [...offsetOptions, { value: fields.offset, label: `UTC${fields.offset}` }];
  return <div className="temporal-input">
    {hasDate(type) && <DatePicker isDisabled={disabled}
      textInputProps={{ label: `Date for ${subject}`, size: 'small', isFluid: true, htmlAttributes: { readOnly: true, 'aria-label': `Date for ${subject}` } }}
      reactDatePickerProps={{ selected: date, onChange: (value) => { if (value) change({ date: calendarText(value) }); }, dateFormat: 'yyyy-MM-dd',
        minDate: calendarDate('0001-01-01')!, maxDate: calendarDate('9999-12-31')!, portalId: 'temporal-calendar-portal', popperProps: { strategy: 'fixed' } }} />}
    {type !== 'Date' && <TextInput label={`Time for ${subject}`} value={fields.clock} size="small" isFluid isDisabled={disabled}
      htmlAttributes={{ type: 'time', step: 1 }} onChange={(event) => change({ clock: event.target.value })}
      helpText={fields.fraction ? `Fractional seconds .${fields.fraction} are retained. Change precision under Exact value.` : undefined} />}
    {hasZone(type) && <Combobox label={`UTC offset for ${subject}`} options={offsets} value={offsets.find((option) => option.value === fields.offset)} isMulti={false} isSearchable isFluid size="small" isDisabled={disabled}
      onChange={(option) => { if (option) change({ offset: option.value }); }} />}
    {fields.zone && <p className="property-type">Timezone: {fields.zone}. The chosen offset must match this zone on the selected date.</p>}
    {fields.date && !date && <p>Use Exact value for this date; the calendar supports years 0001–9999.</p>}
    <details className="temporal-exact" open={exact || !!error} onToggle={(event) => { const open = event.currentTarget.open; if (open !== exact) setExact(open); }}>
      <summary aria-label={`Exact value for ${subject}`}>Exact value</summary>
      <TextInput label={label} value={text} errorText={error} size="small" isFluid isDisabled={disabled} onChange={(event) => onChange(event.target.value)}
        htmlAttributes={{ spellCheck: false, autoComplete: 'off' }} helpText={temporalHelp[type]} />
    </details>
  </div>;
}
