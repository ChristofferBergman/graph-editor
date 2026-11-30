import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';
import type { CatalogState } from '../../state/Catalog';
import type { CatalogKind } from '../../neo4j/catalogOperations';
import { defaultAppearance, labelColor, labelTextColor } from '../appearance/appearance';
import type { AppearanceSettings } from '../appearance/appearance';

export function CatalogPanel({ state, connected, busy, onRefresh, onLabel, appearance = defaultAppearance }: {
  state: CatalogState; connected: boolean; busy: boolean; onRefresh: (kind: CatalogKind) => void; onLabel: (label: string) => void;
  appearance?: AppearanceSettings;
}) {
  return <><h2>Database information</h2>{(['labels', 'relationshipTypes'] as const).map((kind) => {
    const section = state[kind];
    const title = kind === 'labels' ? 'Node labels' : 'Relationship types';
    return <section key={kind} aria-label={title} aria-busy={section.phase === 'loading'}>
      <div className="catalog-heading"><h3>{title}</h3><OutlinedButton size="small" isDisabled={!connected || section.phase === 'loading'} htmlAttributes={{ 'aria-label': `Refresh ${title.toLowerCase()}` }} onClick={() => onRefresh(kind)}>↻</OutlinedButton></div>
      {!connected ? <p>Connect to see your database {kind === 'labels' ? 'labels' : 'relationship types'}.</p> : <>
        {section.phase === 'loading' && <p role="status">Loading {title.toLowerCase()}…</p>}
        {section.error && <p role="alert">Could not load {title.toLowerCase()}: {section.error}</p>}
        {section.phase === 'success' && section.names.length === 0 && <p>No {title.toLowerCase()} reported.</p>}
        <div className="catalog-chips">{section.names.map((name) => kind === 'labels'
          ? <OutlinedButton key={name} size="small" isDisabled={busy || section.phase === 'loading'} style={{ backgroundColor: labelColor(name, appearance), color: labelTextColor(labelColor(name, appearance)) }} onClick={() => onLabel(name)} htmlAttributes={{ title: `Show up to 25 nodes with label ${name}` }}>{name}</OutlinedButton>
          : <span key={name} className="type-chip">{name}</span>)}</div>
      </>}
    </section>;
  })}</>;
}
