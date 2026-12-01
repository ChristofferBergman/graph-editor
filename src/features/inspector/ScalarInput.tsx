import { TextInput } from '@neo4j-ndl/react/text-input';
import { Checkbox } from '@neo4j-ndl/react/checkbox';
import type { ScalarType } from './propertyCodec';
import { temporalHelp } from './temporalCodec';
import { isCalendarType } from './temporalFields';
import { TemporalInput } from './TemporalInput';
import { isPointType } from './pointCodec';
import type { PointDraft, PointErrors } from './pointCodec';
import { PointEditor } from './PointEditor';
import { TextArea } from '@neo4j-ndl/react/text-area';

/** Shared scalar/list-entry input; all parsing stays in the codec. */
export function ScalarInput({ type, text, point, label, error, pointErrors, disabled, onChange, onPointChange }: {
  type: ScalarType; text: string; point?: PointDraft; label: string; error?: string; pointErrors?: PointErrors; disabled: boolean; onChange: (text: string) => void; onPointChange: (point: PointDraft) => void;
}) {
  if (isPointType(type)) return <PointEditor type={type} point={point} label={label} errors={pointErrors} disabled={disabled} onChange={onPointChange} />;
  if (isCalendarType(type)) return <TemporalInput type={type} text={text} label={label} error={error} disabled={disabled} onChange={onChange} />;
  if (type === 'Bytes') return <TextArea label={label} ariaLabel={label} value={text} errorText={error} isFluid isDisabled={disabled} size="small"
    htmlAttributes={{ onChange: (event) => onChange(event.target.value), spellCheck: false, autoComplete: 'off', rows: 4 }}
    helpText="Hexadecimal byte pairs, for example 00 7f 80 ff. Blank keeps an empty byte array; Remove property deletes it." />;
  return type === 'Boolean'
    ? <Checkbox label={label} isChecked={text === 'true'} isDisabled={disabled} onChange={(event) => onChange(String(event.target.checked))} />
    : <TextInput label={label} value={text} isFluid size="small" isDisabled={disabled} errorText={error}
      onChange={(event) => onChange(event.target.value)}
      htmlAttributes={{ spellCheck: false, autoComplete: 'off', inputMode: type === 'Integer' || type === 'Float' ? 'decimal' : 'text' }}
      helpText={type === 'Integer' ? 'Signed 64-bit integer; entered exactly.' : type === 'Float' ? 'Finite double-precision number.' : type === 'UUID' ? 'Native UUID: 8-4-4-4-12 hexadecimal digits. UUID-looking strings stay strings until explicitly converted.' : type === 'String' ? undefined : temporalHelp[type]} />;
}
