import { TextInput } from '@neo4j-ndl/react/text-input';
import { Checkbox } from '@neo4j-ndl/react/checkbox';
import type { PrimitiveType } from './propertyCodec';

/** Shared scalar/list-entry input; all parsing stays in the codec. */
export function PrimitiveInput({ type, text, label, error, disabled, onChange }: {
  type: PrimitiveType; text: string; label: string; error?: string; disabled: boolean; onChange: (text: string) => void;
}) {
  return type === 'Boolean'
    ? <Checkbox label={label} isChecked={text === 'true'} isDisabled={disabled} onChange={(event) => onChange(String(event.target.checked))} />
    : <TextInput label={label} value={text} isFluid size="small" isDisabled={disabled} errorText={error}
      onChange={(event) => onChange(event.target.value)}
      htmlAttributes={{ spellCheck: false, autoComplete: 'off', inputMode: type === 'String' ? 'text' : 'decimal' }}
      helpText={type === 'Integer' ? 'Signed 64-bit integer; entered exactly.' : type === 'Float' ? 'Finite double-precision number.' : undefined} />;
}
