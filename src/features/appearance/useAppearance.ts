import { useMemo, useSyncExternalStore } from 'react';
import type { ConnectionScope } from '../../neo4j/ConnectionService';
import { AppearancePreferences, appearanceStorageKey } from './preferences';

export function useAppearance(scope: ConnectionScope | null) {
  const key = scope ? appearanceStorageKey(scope) : null;
  // A new store is read synchronously on scope changes: never flash another database's styles.
  const preferences = useMemo(() => new AppearancePreferences(key), [key]);
  const snapshot = useSyncExternalStore(preferences.subscribe, preferences.getSnapshot);
  return { ...snapshot, scopeKey: key, update: preferences.update, reset: preferences.reset };
}
