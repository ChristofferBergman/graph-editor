// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import neo4j from 'neo4j-driver';
import { Inspector } from './Inspector';
import { emptyWorkspace } from '../../state/workspace';

afterEach(cleanup);
it('shows read-only typed node properties, keeps native values intact and dismisses the selected elementId', () => {
  const exact = neo4j.int('9223372036854775807');
  const workspace = { ...emptyWorkspace(1), nodes: new Map([['database-id', { elementId: 'database-id', labels: [], properties: { id: 'application-id', exact, blank: '', flag: false } }]]),
    selection: { kind: 'node' as const, elementId: 'database-id' } };
  const onDismiss = vi.fn();
  render(<Inspector workspace={workspace} busy={false} onExpand={vi.fn()} onDismiss={onDismiss} />);
  expect(screen.getByText('Unlabeled')).toBeTruthy();
  expect(screen.getByText('database-id')).toBeTruthy();
  expect(screen.getByText('"application-id"')).toBeTruthy();
  expect(screen.getByText('9223372036854775807')).toBeTruthy();
  expect(screen.getByText('false')).toBeTruthy();
  expect(screen.queryByRole('textbox')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
  expect(onDismiss).toHaveBeenCalledExactlyOnceWith({ kind: 'node', elementId: 'database-id' });
  expect(workspace.nodes.get('database-id')?.properties.exact).toBe(exact);
});

it('shows the relationship type and directed endpoints, including self-loops, with no Expand action', () => {
  const workspace = { ...emptyWorkspace(1), relationships: new Map([['edge-id', { elementId: 'edge-id', type: 'Own Type', startNodeElementId: 'same-node', endNodeElementId: 'same-node', properties: {} }]]),
    selection: { kind: 'relationship' as const, elementId: 'edge-id' } };
  render(<Inspector workspace={workspace} busy={false} onExpand={vi.fn()} onDismiss={vi.fn()} />);
  expect(screen.getByText('Own Type')).toBeTruthy();
  expect(screen.getAllByText('same-node')).toHaveLength(2);
  expect(screen.getByText('Direction: From → To')).toBeTruthy();
  expect(screen.getByText('No properties.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Expand' })).toBeNull();
});

it('expands full non-vector content on request and resets expansion when selection changes', () => {
  const long = 'abc'.repeat(1000);
  const workspace = { ...emptyWorkspace(1), nodes: new Map(['a', 'b'].map((elementId) => [elementId, { elementId, labels: [], properties: { long } }])), selection: { kind: 'node' as const, elementId: 'a' } };
  const props = { workspace, busy: false, onExpand: vi.fn(), onDismiss: vi.fn() };
  const view = render(<Inspector {...props} />);
  expect(screen.queryByText(JSON.stringify(long))).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Show full value' }));
  expect(screen.getByText(JSON.stringify(long))).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Show less' }).getAttribute('aria-expanded')).toBe('true');
  view.rerender(<Inspector {...props} workspace={{ ...workspace, selection: { kind: 'node', elementId: 'b' } }} />);
  expect(screen.queryByText(JSON.stringify(long))).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Show full value' }));
  fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
  expect(screen.queryByText(JSON.stringify(long))).toBeNull();
});
