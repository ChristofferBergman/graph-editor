import type { GraphNode } from '../../state/workspace';
import { propertyDisplay } from '../inspector/propertyDisplay';

export type Caption = { kind: 'label' } | { kind: 'property'; property: string };
export interface LabelAppearance { label: string; color: string; caption: Caption }
export interface AppearanceSettings { version: 1; priority: string[]; labels: LabelAppearance[] }
export const defaultAppearance: AppearanceSettings = { version: 1, priority: [], labels: [] };
export const validColor = (color: string) => /^#[\da-f]{6}$/i.test(color);
export const labelPalette = ['#a7cbf8', '#80d8cc', '#d8bcf4', '#f4c28d', '#f4aeb7', '#bedc9b'];
const alphabetical = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

export function defaultLabelColor(label: string | undefined) {
  if (!label) return '#cbd5df';
  let hash = 0;
  for (const character of label) hash = (hash * 31 + character.codePointAt(0)!) >>> 0;
  return labelPalette[hash % labelPalette.length] ?? '#cbd5df';
}
export function labelAppearance(label: string, settings = defaultAppearance): LabelAppearance {
  return settings.labels.find((style) => style.label === label) ?? { label, color: defaultLabelColor(label), caption: { kind: 'property', property: 'name' } };
}
export function labelColor(label: string | undefined, settings = defaultAppearance) {
  return label ? labelAppearance(label, settings).color : defaultLabelColor(undefined);
}
/** Choose readable chip text for any accepted custom background. NVL handles its own caption contrast. */
export function labelTextColor(color: string) {
  const luminance = [1, 3, 5].map((offset) => {
    const value = parseInt(color.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return (luminance[0]! * 0.2126 + luminance[1]! * 0.7152 + luminance[2]! * 0.0722) > 0.179 ? '#000000' : '#ffffff';
}
/** Explicit ranks first; newly discovered/unconfigured names follow in code-point order. */
export function orderLabels(labels: Iterable<string>, settings = defaultAppearance) {
  const names = new Set(labels);
  return [...settings.priority.filter((label) => names.delete(label)), ...[...names].sort(alphabetical)];
}
export function nodeAppearance(node: GraphNode, settings = defaultAppearance) {
  const label = orderLabels(node.labels, settings)[0];
  if (!label) return { color: defaultLabelColor(undefined), caption: 'Unlabeled' };
  const style = labelAppearance(label, settings);
  const value = style.caption.kind === 'property' && Object.hasOwn(node.properties, style.caption.property) ? node.properties[style.caption.property] : undefined;
  let caption = label;
  if (typeof value === 'string') { if (value.trim()) caption = value; }
  else if (value !== undefined && value !== null) {
    const display = propertyDisplay(value, 100);
    if (display.type !== 'Unsupported') caption = display.text;
  }
  return { color: style.color, caption: caption.slice(0, 100) };
}
export function setLabelAppearance(settings: AppearanceSettings, style: LabelAppearance): AppearanceSettings {
  return { ...settings, labels: [...settings.labels.filter((entry) => entry.label !== style.label), style] };
}

/** Decode an allowlisted shape. Never retain arbitrary fields from browser storage. */
export function validateAppearance(value: unknown): AppearanceSettings | null {
  const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
  const only = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).every((key) => keys.includes(key));
  const name = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
  if (!object(value) || !only(value, ['version', 'priority', 'labels']) || value.version !== 1 ||
    !Array.isArray(value.priority) || !value.priority.every(name) || new Set(value.priority).size !== value.priority.length || !Array.isArray(value.labels)) return null;
  const labels: LabelAppearance[] = [];
  for (const style of value.labels) {
    if (!object(style) || !only(style, ['label', 'color', 'caption']) || !name(style.label) ||
      typeof style.color !== 'string' || !validColor(style.color) || !object(style.caption)) return null;
    let caption: Caption;
    if (style.caption.kind === 'label' && only(style.caption, ['kind'])) caption = { kind: 'label' };
    else if (style.caption.kind === 'property' && name(style.caption.property) && only(style.caption, ['kind', 'property'])) caption = { kind: 'property', property: style.caption.property };
    else return null;
    labels.push({ label: style.label, color: style.color.toLowerCase(), caption });
  }
  if (new Set(labels.map((style) => style.label)).size !== labels.length) return null;
  return { version: 1, priority: [...value.priority], labels };
}
