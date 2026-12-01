import { TextInput } from '@neo4j-ndl/react/text-input';
import { makePointDraft, pointSystems } from './pointCodec';
import type { PointType, PointDraft, PointErrors } from './pointCodec';

export function PointEditor({ type, point = makePointDraft(), label, errors, disabled, onChange }: {
  type: PointType; point?: PointDraft; label: string; errors?: PointErrors; disabled: boolean; onChange: (point: PointDraft) => void;
}) {
  const system = pointSystems[type];
  return <fieldset className="point-editor" aria-label={label} disabled={disabled}>
    <legend>{label}</legend>
    <p className="property-type">CRS: {system.crs} · SRID {system.srid} · {system.dimensions}D</p>
    {system.axes.map((axis) => <TextInput key={axis.key} label={`${axis.label}${axis.unit ? ` (${axis.unit})` : ''}`} value={point[axis.key]} errorText={errors?.[axis.key]}
      isFluid size="small" isDisabled={disabled} htmlAttributes={{ autoComplete: 'off', spellCheck: false, inputMode: 'decimal' }}
      onChange={(event) => onChange({ ...point, [axis.key]: event.target.value })} />)}
    {errors?.z && system.dimensions === 2 && <p role="alert">{errors.z}</p>}
    <p>{system.geographic ? 'Longitude is east/west; latitude is north/south.' : 'Cartesian coordinates use your data’s units.'} These are stored property coordinates, independent of the graph layout.</p>
    <p>Changing CRS reuses the coordinates without transforming them. Choosing 2D removes the third coordinate on Save.</p>
  </fieldset>;
}
