import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { NVL, NvlOptions } from '@neo4j-nvl/base';
import { InteractiveNvlWrapper } from '@neo4j-nvl/react';
import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';
import type { WorkspaceState } from '../../state/workspace';
import { visualizeGraph } from './visualization';
import { GraphContextMenu } from './GraphContextMenu';
import type { ContextTarget } from './GraphContextMenu';
import type { ExplorationRequest } from '../../neo4j/explorationOperations';
import type { CreationRequest } from '../../neo4j/creationOperations';
import type { GraphPosition } from '../../state/workspace';
import { clientToWorld } from './drawing';
import { useCreationDrawing } from './useCreationDrawing';
import { resumeForce } from './forceLayout';
import { defaultAppearance } from '../appearance/appearance';
import type { AppearanceSettings } from '../appearance/appearance';

const options: NvlOptions = { instanceId: 'workspace', renderer: 'canvas', layout: 'd3Force', disableWebGL: true, disableTelemetry: true, maxZoom: 2 };
const interactions = { selectOnClick: false, selectOnRelease: false, excludeNodeMargin: true, drawShadowOnHover: true,
  ghostGraphStyling: { node: { color: '#cbd5df', size: 32 }, relationship: { color: '#a3afbc', width: 2 } } };

/** NVL gets a visual projection only; canonical native properties stay in graph state. */
export function GraphCanvas({ connected, onConnect, workspace, onSelect, busy = false, onExplore = () => undefined, onDismiss = () => undefined,
  onCreate = () => undefined, onMove = () => undefined, creationLocked = false, mutationPending = false, children, onDelete, deleteDisabled = false, onRenameRelationship, appearance = defaultAppearance }: {
  connected: boolean; onConnect: () => void; workspace: WorkspaceState; onSelect: (selection: WorkspaceState['selection']) => void;
  busy?: boolean; onExplore?: (request: ExplorationRequest) => void; onDismiss?: (selection: NonNullable<WorkspaceState['selection']>) => void;
  onCreate?: (request: CreationRequest) => void; onMove?: (positions: ReadonlyMap<string, GraphPosition>) => void; creationLocked?: boolean; mutationPending?: boolean;
  children?: ReactNode;
  onDelete?: (selection: NonNullable<WorkspaceState['selection']>) => void; deleteDisabled?: boolean;
  onRenameRelationship?: (id: string) => void;
  appearance?: AppearanceSettings;
}) {
  const nvl = useRef<NVL>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<ContextTarget | null>(null);
  const initialFit = useRef(true);
  const fitFrame = useRef<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(workspace.nodes.size === 0);
  const { nodes, relationships } = useMemo(() => visualizeGraph(workspace, workspace.selection, appearance), [workspace, appearance]);
  const topologyKey = useMemo(() => JSON.stringify([[...workspace.nodes.keys()], [...workspace.relationships.values()].map(({ elementId, startNodeElementId, endNodeElementId }) => [elementId, startNodeElementId, endNodeElementId])]), [workspace.nodes, workspace.relationships]);
  const positioned = useRef(new Set<string>());
  const pinnedIds = useRef(new Set<string>());
  const topology = useRef('');
  const seedFrame = useRef<number | null>(null);
  const onLayoutState = useCallback((state: 'moving' | 'paused') => { stage.current?.setAttribute('data-layout-state', state); }, []);
  const { ring: drawingHint, ...drawing } = useCreationDrawing({ nvl, nodes, relationships, enabled: connected && ready && !busy && !creationLocked, onCreate, onTakeControl: takeControl, onMove, onLayoutState, pinnedIds });
  // NVL's draw-handler constructor selects free layout. Restore d3 after the
  // child interaction effects, without restarting/reheating on ordinary renders.
  useEffect(() => {
    const instance = nvl.current;
    if (!instance || drawing.active.current) return;
    instance.setLayout('d3Force');
    if (topology.current !== topologyKey) { topology.current = topologyKey; onLayoutState('moving'); }
    const known = new Set(nodes.map((node) => node.id));
    for (const id of positioned.current) if (!known.has(id)) positioned.current.delete(id);
    for (const id of pinnedIds.current) if (!known.has(id)) pinnedIds.current.delete(id);
    const seeds = nodes.filter((node) => !positioned.current.has(node.id)).flatMap((node) => {
      const position = workspace.positions.get(node.id.slice('node:'.length));
      return position ? [{ id: node.id, ...position }] : [];
    });
    for (const id of known) positioned.current.add(id);
    if (seeds.length) {
      // Let NVL consume newly added entities before applying their initial drop
      // positions. These are seeds, never permanent pins or repeated overrides.
      if (seedFrame.current !== null) cancelAnimationFrame(seedFrame.current);
      seedFrame.current = requestAnimationFrame(() => {
        seedFrame.current = null;
        const current = nvl.current;
        if (current) { onLayoutState('moving'); resumeForce(current, seeds.filter((node) => current.getNodeById(node.id)), pinnedIds.current); }
      });
    }
  });
  useEffect(() => () => {
    if (fitFrame.current !== null) cancelAnimationFrame(fitFrame.current);
    fitFrame.current = null;
    if (seedFrame.current !== null) cancelAnimationFrame(seedFrame.current);
  }, []);
  function takeControl() {
    initialFit.current = false;
    drawing.clearHover();
  }
  function onLayoutDone() {
    if (drawing.active.current) return;
    if (fitFrame.current !== null) return;
    fitFrame.current = requestAnimationFrame(() => {
      fitFrame.current = null;
      if (nvl.current?.isLayoutMoving()) return;
      stage.current?.setAttribute('data-layout-state', 'settled');
      if (initialFit.current && nvl.current) {
        initialFit.current = false;
        // Fit once, without an animation that could compete with the next gesture.
        nvl.current.fit(nodes.map((node) => node.id), { animated: false });
      }
      setReady(true);
    });
  }
  function openMenu(selection: WorkspaceState['selection'], event: MouseEvent) {
    event.preventDefault();
    drawing.clearHover();
    if (drawing.active.current) drawing.cancel();
    onSelect(selection);
    setMenu({ x: event.clientX, y: event.clientY, selection });
  }
  const callbacks = {
    ...drawing.callbacks,
    onPan: takeControl, onZoomAndPan: takeControl, onDrag: () => { takeControl(); stage.current?.setAttribute('data-layout-state', 'moving'); },
    onNodeClick: (node: { id: string }) => onSelect({ kind: 'node', elementId: node.id.slice('node:'.length) }),
    onRelationshipClick: (relationship: { id: string }) => onSelect({ kind: 'relationship', elementId: relationship.id.slice('relationship:'.length) }),
    onCanvasClick: () => onSelect(null),
    onNodeDoubleClick: (node: { id: string }) => { if (!busy) onExplore({ kind: 'expand', nodeId: node.id.slice('node:'.length) }); },
    onRelationshipDoubleClick: (relationship: { id: string }) => { if (!busy && !deleteDisabled) onRenameRelationship?.(relationship.id.slice('relationship:'.length)); },
    onNodeRightClick: (node: { id: string }, _hits: unknown, event: MouseEvent) => openMenu({ kind: 'node', elementId: node.id.slice('node:'.length) }, event),
    onRelationshipRightClick: (relationship: { id: string }, _hits: unknown, event: MouseEvent) => openMenu({ kind: 'relationship', elementId: relationship.id.slice('relationship:'.length) }, event),
    onCanvasRightClick: (event: MouseEvent) => openMenu(null, event),
  };
  function zoom(factor: number) {
    takeControl();
    if (nvl.current) nvl.current.setZoom(nvl.current.getScale() * factor);
  }
  return <section className="canvas-panel" aria-label="Graph workspace">
    <div className="graph-heading"><h2>Graph workspace</h2><span>{nodes.length} {nodes.length === 1 ? 'node' : 'nodes'} · {relationships.length} {relationships.length === 1 ? 'relationship' : 'relationships'}</span></div>
    <div ref={stage} className="empty-graph-stage" data-testid="workspace-canvas" data-gesture={drawing.gesture} aria-busy={!ready} tabIndex={0}
      onMouseLeave={drawing.clearHover}
      aria-label="Graph canvas; press Shift+F10 for actions" onContextMenu={(event) => event.preventDefault()}
      onKeyDownCapture={(event) => {
        if (event.key === 'Escape' && menu) {
          event.preventDefault(); event.stopPropagation(); setMenu(null); stage.current?.focus();
        }
      }}
      onKeyDown={(event) => {
        if ((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu') {
          event.preventDefault();
          drawing.clearHover();
          if (drawing.active.current) drawing.cancel();
          const rect = event.currentTarget.getBoundingClientRect();
          setMenu({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, selection: workspace.selection });
        }
      }}>
      <InteractiveNvlWrapper ref={nvl} nodes={nodes} rels={relationships} nvlOptions={options}
        mouseEventCallbacks={callbacks} interactionOptions={interactions}
        nvlCallbacks={{ onLayoutDone }}
        onInitializationError={(cause) => { setError(String(cause)); setReady(true); }} />
      <div ref={drawingHint} className="relationship-drawing-hint" data-testid="relationship-drawing-hint" hidden aria-hidden="true" />
      {nodes.length === 0 && <div className="canvas-empty">
        <span className="empty-graph-symbol" aria-hidden="true">◉</span>
        <h3>{connected ? 'Your workspace is ready' : 'Connect to start exploring'}</h3>
        <p>{connected ? 'Run a Cypher statement that returns nodes, relationships or paths.' : 'Use your Neo4j connection details to open a database.'}</p>
        {!connected && <OutlinedButton onClick={onConnect}>Connect to Neo4j</OutlinedButton>}
      </div>}
      <div className="graph-controls" role="group" aria-label="Graph view controls" onMouseEnter={drawing.clearHover}>
        <OutlinedButton size="small" htmlAttributes={{ 'aria-label': 'Zoom in' }} onClick={() => zoom(1.25)}>+</OutlinedButton>
        <OutlinedButton size="small" htmlAttributes={{ 'aria-label': 'Zoom out' }} onClick={() => zoom(0.8)}>−</OutlinedButton>
        <OutlinedButton size="small" isDisabled={nodes.length === 0} onClick={() => { takeControl(); nvl.current?.fit(nodes.map((node) => node.id), { animated: false }); }}>Fit graph</OutlinedButton>
      </div>
      {drawing.gesture === 'drawing' && <span className="drawing-indicator">Drawing outgoing relationship · Esc to cancel</span>}
      {children}
      {menu && <GraphContextMenu target={menu} busy={busy} hasNodes={nodes.length > 0} onExplore={onExplore} onDismiss={onDismiss}
        cloneDisabled={!connected || !ready || busy || deleteDisabled}
        onClone={(nodeId) => {
          const instance = nvl.current;
          const source = instance?.getNodePositions().find((node) => node.id === `node:${nodeId}`);
          if (!instance || !source || source.x === undefined || source.y === undefined) return;
          takeControl();
          const offset = 100 * window.devicePixelRatio / instance.getScale();
          const pan = instance.getPan();
          onCreate({ kind: 'clone', from: nodeId, position: {
            x: source.x + (source.x > pan.x ? -offset : offset), y: source.y + (source.y > pan.y ? -offset / 2 : offset / 2),
          } });
        }}
        onUnpin={(nodeId) => {
          const instance = nvl.current;
          const id = `node:${nodeId}`;
          if (instance && workspace.nodes.has(nodeId)) {
            pinnedIds.current.delete(id); takeControl(); onLayoutState('moving');
            resumeForce(instance, instance.getNodePositions().filter((node) => node.id === id), pinnedIds.current);
          }
          setMenu(null); stage.current?.focus();
        }}
        onDelete={onDelete} deleteDisabled={deleteDisabled}
        canCreate={connected && ready && !busy && !creationLocked} dismissDisabled={mutationPending} onCreate={() => {
          const instance = nvl.current;
          if (!instance) return;
          takeControl();
          onCreate({ kind: 'node', position: clientToWorld(menu, instance.getContainer().getBoundingClientRect(), instance.getScale() / window.devicePixelRatio, instance.getPan()) });
        }}
        onClose={() => { setMenu(null); stage.current?.focus(); }} />}
    </div>
    {error && <p role="alert">Graph error: {error}</p>}
  </section>;
}
