import { validateConnectionTarget } from '../../neo4j/connectionDetails';
import type { ConnectionScope } from '../../neo4j/ConnectionService';
import { defaultAppearance, validateAppearance } from './appearance';
import type { AppearanceSettings } from './appearance';

export const appearancePreferencePrefix = 'neo4j-visual-editor.appearance.v1:';
export function appearanceStorageKey(scope: Pick<ConnectionScope, 'url' | 'database'>) {
  const target = validateConnectionTarget(scope);
  if (!target.database) throw new Error('Appearance preferences require a resolved database.');
  const url = new URL(target.url);
  const normalized = `${url.protocol}//${url.hostname.toLowerCase()}:${url.port || '7687'}`;
  return `${appearancePreferencePrefix}${encodeURIComponent(JSON.stringify([normalized, target.database]))}`;
}
interface Snapshot { settings: AppearanceSettings; notice: string | null }
type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem'>;
const unavailable = 'Browser storage is unavailable. Appearance changes apply for this connection only.';

/** Local presentation state only; has no access to graph entities or database operations. */
export class AppearancePreferences {
  private readonly listeners = new Set<() => void>();
  private state: Snapshot;
  constructor(private readonly key: string | null, private readonly storage: () => PreferenceStorage = () => window.localStorage) {
    let raw: string | null;
    try { raw = key ? storage().getItem(key) : null; }
    catch { this.state = { settings: defaultAppearance, notice: unavailable }; return; }
    if (raw === null) { this.state = { settings: defaultAppearance, notice: null }; return; }
    let settings: AppearanceSettings | null = null;
    try { settings = validateAppearance(JSON.parse(raw)); } catch { /* Corrupt preferences use safe defaults. */ }
    this.state = { settings: settings ?? defaultAppearance, notice: settings ? null : 'Saved appearance settings could not be restored. Defaults are in use.' };
  }
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  update = (value: AppearanceSettings) => {
    if (!this.key) return;
    const settings = validateAppearance(value);
    if (!settings) return;
    let notice: string | null = null;
    try { this.storage().setItem(this.key, JSON.stringify(settings)); }
    catch { notice = unavailable; }
    this.state = { settings, notice };
    for (const listener of this.listeners) listener();
  };
  reset = () => this.update(defaultAppearance);
}
