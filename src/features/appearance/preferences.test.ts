import { expect, it } from 'vitest';
import { AppearancePreferences, appearanceStorageKey } from './preferences';
import { defaultAppearance } from './appearance';
import type { AppearanceSettings } from './appearance';

const settings: AppearanceSettings = { version: 1, priority: ['Person'], labels: [{ label: 'Person', color: '#123456', caption: { kind: 'property', property: 'title' } }] };
const scope = { url: 'neo4j://LOCALHOST/', database: 'resolved-home' };
function memory() {
  const values = new Map<string, string>();
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
}

it('normalizes equivalent endpoints and scopes preferences to the resolved database without credentials', () => {
  expect(appearanceStorageKey(scope)).toBe(appearanceStorageKey({ ...scope, url: 'neo4j://localhost:7687' }));
  expect(appearanceStorageKey(scope)).not.toBe(appearanceStorageKey({ ...scope, database: 'other' }));
  expect(appearanceStorageKey(scope)).not.toBe(appearanceStorageKey({ ...scope, url: 'neo4j://other-host' }));
  expect(() => appearanceStorageKey({ ...scope, database: '' })).toThrow('resolved database');
  expect(() => appearanceStorageKey({ ...scope, url: 'neo4j://user:password@host' })).toThrow();
});

it('restores only this database’s settings and resets only this scope', () => {
  const storage = memory();
  const key = appearanceStorageKey(scope), other = appearanceStorageKey({ ...scope, database: 'other' });
  const first = new AppearancePreferences(key, () => storage);
  expect(storage.values.size).toBe(0);
  first.update(settings);
  expect(new AppearancePreferences(key, () => storage).getSnapshot().settings).toEqual(settings);
  expect(new AppearancePreferences(other, () => storage).getSnapshot().settings).toEqual(defaultAppearance);
  new AppearancePreferences(other, () => storage).update({ ...settings, priority: ['Other'] });
  first.reset();
  expect(new AppearancePreferences(key, () => storage).getSnapshot().settings).toEqual(defaultAppearance);
  expect(new AppearancePreferences(other, () => storage).getSnapshot().settings.priority).toEqual(['Other']);
});

it.each(['{bad json', JSON.stringify({ ...settings, version: 9 }), JSON.stringify({ ...settings, properties: { secret: 'entity-value' } })])('resets corrupt/unsupported shapes safely: %s', (raw) => {
  const storage = memory(); storage.setItem('scope', raw);
  const preferences = new AppearancePreferences('scope', () => storage);
  expect(preferences.getSnapshot().settings).toEqual(defaultAppearance);
  expect(preferences.getSnapshot().notice).toContain('could not be restored');
  preferences.update(settings);
  expect(preferences.getSnapshot().notice).toBeNull();
  expect(JSON.parse(storage.getItem('scope')!)).toEqual(settings);
});

it('keeps working in memory if storage is blocked or runs out of space', () => {
  const blocked = new AppearancePreferences('scope', () => { throw new Error('SecurityError'); });
  expect(blocked.getSnapshot().notice).toContain('unavailable');
  blocked.update(settings);
  expect(blocked.getSnapshot().settings).toEqual(settings);
  const full = new AppearancePreferences('scope', () => ({ getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } }));
  full.update(settings);
  expect(full.getSnapshot().settings).toEqual(settings);
  expect(full.getSnapshot().notice).toContain('this connection only');
});

it('writes only validated presentation fields, never arbitrary snapshots, and does not persist while disconnected', () => {
  const storage = memory(); const preferences = new AppearancePreferences('scope', () => storage);
  preferences.update(Object.assign({}, settings, { password: 'secret', elementId: 'node:a', properties: { name: 'private-name' } }));
  expect(storage.values.size).toBe(0);
  preferences.update(settings);
  expect(storage.getItem('scope')).toBe(JSON.stringify(settings));
  new AppearancePreferences(null, () => storage).update(settings);
  expect(storage.values.size).toBe(1);
});
