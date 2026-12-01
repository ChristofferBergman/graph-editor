import { int, isPoint, types } from 'neo4j-driver';
import type { Point } from 'neo4j-driver';
import { parseFiniteNumber } from './numberCodec';

export const pointTypes = ['PointCartesian2D', 'PointCartesian3D', 'PointWGS84', 'PointWGS843D'] as const;
export type PointType = typeof pointTypes[number];
export type PointAxis = 'x' | 'y' | 'z';
export interface PointDraft { x: string; y: string; z: string }
export type PointErrors = Partial<Record<PointAxis, string>>;
interface PointSystem { srid: number; crs: string; dimensions: 2 | 3; geographic: boolean; label: string; axes: readonly { key: PointAxis; label: string; unit?: string }[] }
export const pointSystems: Record<PointType, PointSystem> = {
  PointCartesian2D: { srid: 7203, crs: 'cartesian', dimensions: 2, geographic: false, label: 'Point: Cartesian 2D', axes: [{ key: 'x', label: 'X' }, { key: 'y', label: 'Y' }] },
  PointCartesian3D: { srid: 9157, crs: 'cartesian-3d', dimensions: 3, geographic: false, label: 'Point: Cartesian 3D', axes: [{ key: 'x', label: 'X' }, { key: 'y', label: 'Y' }, { key: 'z', label: 'Z' }] },
  PointWGS84: { srid: 4326, crs: 'wgs-84', dimensions: 2, geographic: true, label: 'Point: WGS-84 2D', axes: [{ key: 'x', label: 'Longitude', unit: 'degrees' }, { key: 'y', label: 'Latitude', unit: 'degrees' }] },
  PointWGS843D: { srid: 4979, crs: 'wgs-84-3d', dimensions: 3, geographic: true, label: 'Point: WGS-84 3D', axes: [{ key: 'x', label: 'Longitude', unit: 'degrees' }, { key: 'y', label: 'Latitude', unit: 'degrees' }, { key: 'z', label: 'Height', unit: 'meters' }] },
};
export function isPointType(type: string): type is PointType { return Object.hasOwn(pointSystems, type); }
export function pointType(value: unknown): PointType | null {
  if (!isPoint(value)) return null;
  return pointTypes.find((type) => String(value.srid) === String(pointSystems[type].srid) && (value.z == null ? 2 : 3) === pointSystems[type].dimensions) ?? null;
}
function coordinateText(value: number): string { return Object.is(value, -0) ? '-0' : String(value); }
export function makePointDraft(value?: unknown): PointDraft {
  return isPoint(value) ? { x: coordinateText(value.x), y: coordinateText(value.y), z: value.z == null ? '' : coordinateText(value.z) } : { x: '', y: '', z: '' };
}
export function pointErrors(type: PointType, draft: PointDraft): PointErrors {
  const system = pointSystems[type], errors: PointErrors = {};
  for (const axis of system.axes) {
    try {
      const value = parseFiniteNumber(draft[axis.key]);
      if (system.geographic && axis.key === 'x' && (value < -180 || value > 180)) errors.x = 'Longitude must be between -180 and 180 degrees.';
      if (system.geographic && axis.key === 'y' && (value < -90 || value > 90)) errors.y = 'Latitude must be between -90 and 90 degrees.';
    } catch (error) { errors[axis.key] = error instanceof Error ? error.message : 'Enter a finite coordinate.'; }
  }
  if (system.dimensions === 2 && draft.z !== '') errors.z = 'A 2D point cannot have a third coordinate.';
  return errors;
}
export function parsePoint(type: PointType, draft: PointDraft): Point {
  const errors = pointErrors(type, draft), first = Object.entries(errors)[0];
  if (first) throw new Error(`${pointSystems[type].axes.find((axis) => axis.key === first[0])?.label ?? 'Z'}: ${first[1]}`);
  const system = pointSystems[type];
  return new types.Point(int(system.srid), parseFiniteNumber(draft.x), parseFiniteNumber(draft.y), system.dimensions === 3 ? parseFiniteNumber(draft.z) : undefined);
}
export function pointDraftEqual(first: PointDraft | undefined, second: PointDraft | undefined): boolean {
  return first === second || !!first && !!second && first.x === second.x && first.y === second.y && first.z === second.z;
}
export function pointDisplay(value: unknown): string {
  const type = pointType(value);
  if (!type || !isPoint(value)) return String(value);
  const system = pointSystems[type], draft = makePointDraft(value);
  return `Point{crs=${system.crs}, srid=${system.srid}, ${system.axes.map((axis) => `${axis.label.toLowerCase()}=${draft[axis.key]}`).join(', ')}}`;
}
