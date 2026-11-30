import neo4j from 'neo4j-driver';
import { expect, it } from 'vitest';
import { defaultAppearance, defaultLabelColor, labelColor, labelTextColor, nodeAppearance, orderLabels, setLabelAppearance, validateAppearance } from './appearance';
import type { AppearanceSettings } from './appearance';

const settings: AppearanceSettings = { version: 1, priority: ['Zebra', 'Ant'], labels: [
  { label: 'Zebra', color: '#123456', caption: { kind: 'property', property: 'title' } },
  { label: 'Ant', color: '#abcdef', caption: { kind: 'label' } },
] };
const node = { elementId: 'not-a-preference', labels: ['Ant', 'Zebra'], properties: { title: 'Chosen caption', name: 'Default name' } };

it('uses explicit priority for both color and caption independent of label/metadata ordering', () => {
  expect(nodeAppearance(node, settings)).toEqual({ color: '#123456', caption: 'Chosen caption' });
  expect(nodeAppearance({ ...node, labels: ['Zebra', 'Ant'] }, settings)).toEqual(nodeAppearance(node, settings));
  expect(nodeAppearance(node, { ...settings, priority: ['Ant', 'Zebra'] })).toEqual({ color: '#abcdef', caption: 'Ant' });
  expect(nodeAppearance(node)).toEqual({ color: defaultLabelColor('Ant'), caption: 'Default name' });
});

it('orders newly discovered and unconfigured labels deterministically after explicit ranks', () => {
  expect(orderLabels(['X', 'Ant', 'New', 'Zebra', 'Apple', 'X'], settings)).toEqual(['Zebra', 'Ant', 'Apple', 'New', 'X']);
  expect(orderLabels(['New', 'Ant', 'Apple'])).toEqual(['Ant', 'Apple', 'New']);
  expect(labelColor('New', settings)).toBe(defaultLabelColor('New'));
  expect(labelColor('Zebra', settings)).toBe('#123456');
});

it('falls back to the controlling label for missing/empty/unsupported captions and keeps unlabeled nodes neutral', () => {
  for (const title of [undefined, null, '', '  ', { nested: 'not a scalar property' }]) {
    expect(nodeAppearance({ ...node, properties: { title } }, settings).caption).toBe('Zebra');
  }
  expect(nodeAppearance({ ...node, labels: [] }, settings)).toEqual({ color: '#cbd5df', caption: 'Unlabeled' });
});

it('formats false, zero and driver-native captions without changing or rounding native properties', () => {
  const exact = neo4j.int('9223372036854775807');
  const properties = { title: exact };
  expect(nodeAppearance({ ...node, properties }, settings).caption).toBe('9223372036854775807');
  expect(properties.title).toBe(exact);
  expect(nodeAppearance({ ...node, properties: { title: false } }, settings).caption).toBe('false');
  expect(nodeAppearance({ ...node, properties: { title: 0 } }, settings).caption).toBe('0');
  expect(nodeAppearance({ ...node, properties: { title: new neo4j.types.Date(2026, 11, 30) } }, settings).caption).toBe('2026-11-30');
});

it('supports exact unusual names safely and updates styles without mutating settings or node data', () => {
  const changed = setLabelAppearance(defaultAppearance, { label: '__proto__', color: '#112233', caption: { kind: 'property', property: 'a` key' } });
  expect(validateAppearance(changed)).toEqual(changed);
  expect(nodeAppearance({ ...node, labels: ['__proto__'], properties: { 'a` key': 'Exact key' } }, changed).caption).toBe('Exact key');
  expect(defaultAppearance.labels).toEqual([]);
  expect(node.properties).toEqual({ title: 'Chosen caption', name: 'Default name' });
  expect(nodeAppearance({ ...node, properties: { title: 'x'.repeat(200) } }, settings).caption).toHaveLength(100);
});

it('validates colors and selects contrasting chip text for dark and light backgrounds', () => {
  expect(labelTextColor('#000000')).toBe('#ffffff');
  expect(labelTextColor('#ffffff')).toBe('#000000');
  expect(validateAppearance({ ...settings, labels: [{ ...settings.labels[0], color: '#ABCDEF' }] })?.labels[0]?.color).toBe('#abcdef');
});

it.each([
  null, [], { ...settings, version: 2 }, { ...settings, priority: ['Ant', 'Ant'] },
  { ...settings, priority: [1] }, { ...settings, password: 'never retain arbitrary fields' },
  { ...settings, labels: [...settings.labels, settings.labels[0]] },
  { ...settings, labels: [{ label: 'A', color: 'url(https://example.test)', caption: { kind: 'label' } }] },
  { ...settings, labels: [{ label: 'A', color: '#123456', caption: { kind: 'property', property: '' } }] },
  { ...settings, labels: [{ label: 'A', color: '#123456', caption: { kind: 'label', properties: { id: 'entity' } } }] },
])('rejects invalid or unexpected preference data: %j', (value) => {
  expect(validateAppearance(value)).toBeNull();
});
