import type { GraphNode, GraphRelationship, WorkspaceState } from './workspace';
import { editableType, editText, makeListDraft, makeScalarDraft, parseList, parseProperty, propertyEqual } from '../features/inspector/propertyCodec';
import type { EditableType, ListDraft } from '../features/inspector/propertyCodec';
import { isPointType, makePointDraft, pointDraftEqual, pointErrors } from '../features/inspector/pointCodec';
import type { PointDraft, PointErrors } from '../features/inspector/pointCodec';

export type EntitySelection = NonNullable<WorkspaceState['selection']>;
export type GraphEntity = GraphNode | GraphRelationship;
export interface PropertyDraft { id: string; originalKey: string | null; key: string; type: EditableType | 'Unsupported'; text: string; point?: PointDraft; list?: ListDraft; removed: boolean }
export interface InspectorDraft { selection: EntitySelection; original: GraphEntity; labels: string[]; type: string; rows: PropertyDraft[]; nextRow: number }
export interface EntityPatch { patch: Record<string, unknown>; removed: string[]; labelsAdded: string[]; labelsRemoved: string[]; type: string | null }
export interface PropertyErrors { key?: string; value?: string; point?: PointErrors; entries?: Map<string, string>; entryPoints?: Map<string, PointErrors> }
export function draftValue(row: PropertyDraft): unknown {
  if (row.type === 'List') {
    if (!row.list) throw new Error('Choose a list element type.');
    return parseList(row.list);
  }
  if (row.type === 'Unsupported') throw new Error('Choose a supported type for new values.');
  return parseProperty(row.type, row.text, row.point);
}
export function validateDraft(draft: InspectorDraft) {
  const properties = new Map<string, PropertyErrors>();
  const seen = new Set<string>();
  for (const row of draft.rows) {
    if (row.removed) continue;
    const errors: PropertyErrors = {};
    if (!row.key.length) errors.key = 'Property keys cannot be empty.';
    else if (row.originalKey !== null && row.key !== row.originalKey) errors.key = 'Remove and add a property to change its key.';
    else if (seen.has(row.key)) errors.key = `Duplicate property key: ${row.key}`;
    seen.add(row.key);
    if (row.type === 'Unsupported') {
      if (row.originalKey === null || editableType(draft.original.properties[row.originalKey]) !== 'Unsupported') errors.value = 'Choose a supported type for new values.';
    } else if (!propertyUnchanged(row, draft)) {
      try { draftValue(row); } catch (error) { errors.value = error instanceof Error ? error.message : 'Check this value.'; }
      if (isPointType(row.type)) errors.point = pointErrors(row.type, row.point ?? makePointDraft());
      if (row.type === 'List' && row.list) {
        errors.entries = new Map();
        errors.entryPoints = new Map();
        for (const entry of row.list.entries) {
          try { parseProperty(row.list.elementType, entry.text, entry.point); }
          catch (error) { errors.entries.set(entry.id, error instanceof Error ? error.message : 'Check this value.'); }
          if (isPointType(row.list.elementType)) errors.entryPoints.set(entry.id, pointErrors(row.list.elementType, entry.point ?? makePointDraft()));
        }
      }
    }
    if (errors.key || errors.value) properties.set(row.id, errors);
  }
  return { properties, type: 'type' in draft.original && !draft.type.length ? 'A relationship must have one non-empty type.' : undefined,
    labels: draft.labels.some((label) => !label.length) ? 'Labels cannot be empty.' : undefined };
}
export function makeDraft(selection: EntitySelection, entity: GraphEntity): InspectorDraft {
  const entries = Object.entries(entity.properties).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  return { selection, original: entity, labels: 'labels' in entity ? [...entity.labels] : [], type: 'type' in entity ? entity.type : '',
    rows: entries.map(([key, value], index) => ({ id: String(index), originalKey: key, key, ...makeScalarDraft(value), type: editableType(value),
      ...(Array.isArray(value) && editableType(value) === 'List' ? { list: makeListDraft(value) } : {}), removed: false })), nextRow: entries.length };
}
export function draftDirty(draft: InspectorDraft | null): boolean {
  if (!draft) return false;
  if ('labels' in draft.original ? draft.labels.length !== draft.original.labels.length || draft.labels.some((label) => !('labels' in draft.original) || !draft.original.labels.includes(label)) : draft.type !== draft.original.type) return true;
  return draft.rows.some((row) => row.removed ? row.originalKey !== null : !propertyUnchanged(row, draft));
}
function propertyUnchanged(row: PropertyDraft, draft: InspectorDraft): boolean {
  if (row.originalKey === null || row.key !== row.originalKey) return false;
  const original = draft.original.properties[row.originalKey];
  return row.type === editableType(original) && (row.type === 'List' ? !listDirty(row, original) : isPointType(row.type) ? pointDraftEqual(row.point, makePointDraft(original)) : row.type === 'Unsupported' || row.text === editText(original));
}
function listDirty(row: PropertyDraft, original: unknown) {
  if (!Array.isArray(original) || !row.list) return true;
  const previous = makeListDraft(original);
  return (row.list.entries.length > 0 && previous.elementType !== row.list.elementType) || previous.entries.length !== row.list.entries.length || previous.entries.some((entry, i) => isPointType(row.list!.elementType) ? !pointDraftEqual(entry.point, row.list?.entries[i]?.point) : entry.text !== row.list?.entries[i]?.text);
}
export function buildPatch(draft: InspectorDraft): EntityPatch {
  const errors = validateDraft(draft);
  for (const problem of errors.properties.values()) throw new Error(problem.key ?? problem.value);
  if (errors.type || errors.labels) throw new Error(errors.type ?? errors.labels);
  const patch: Record<string, unknown> = Object.create(null);
  const keys = new Set<string>();
  const removed = new Set<string>();
  for (const row of draft.rows) {
    if (row.removed) { if (row.originalKey !== null) removed.add(row.originalKey); continue; }
    keys.add(row.key);
    // Leave untouched native values alone, including valid driver values whose
    // full server syntax is broader than the explicit formats this editor accepts.
    if (row.type === 'Unsupported' || propertyUnchanged(row, draft)) continue;
    const value = draftValue(row);
    if (!Object.hasOwn(draft.original.properties, row.key) || !propertyEqual(value, draft.original.properties[row.key])) patch[row.key] = value;
  }
  for (const key of keys) removed.delete(key);
  const previousLabels = 'labels' in draft.original ? draft.original.labels : [];
  return { patch, removed: [...removed], labelsAdded: draft.labels.filter((label) => !previousLabels.includes(label)), labelsRemoved: previousLabels.filter((label) => !draft.labels.includes(label)), type: 'type' in draft.original && draft.type !== draft.original.type ? draft.type : null };
}
