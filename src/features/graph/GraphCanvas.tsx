import { useEffect, useMemo, useRef, useState } from 'react';
import type { NVL, NvlOptions } from '@neo4j-nvl/base';
import { InteractiveNvlWrapper } from '@neo4j-nvl/react';
import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';
import type { WorkspaceState } from '../../state/workspace';
import { visualizeGraph } from './visualization';
import { GraphContextMenu } from './GraphContextMenu';
import type { ContextTarget } from './GraphContextMenu';
import type { ExplorationRequest } from '../../neo4j/explorationOperations';

const options: NvlOptions = { instanceId: 'workspace', renderer: 'canvas', layout: 'd3Force', disableWebGL: true, disableTelemetry: true, maxZoom: 2 };
const interactions = { selectOnClick: false, selectOnRelease: false, excludeNodeMargin: true, drawShadowOnHover: true };

/** NVL gets a visual projection only; canonical native properties stay in graph state. */
export function GraphCanvas({ connected, onConnect, workspace, onSelect, busy = false, onExplore = () => undefined, onDismiss = () => undefined }: {
  connected: boolean; onConnect: () => void; workspace: WorkspaceState; onSelect: (selection: WorkspaceState['selection']) => void;
  busy?: boolean; onExplore?: (request: ExplorationRequest) => void; onDismiss?: (selection: NonNullable<WorkspaceState['selection']>) => void;
}) {
  const nvl = useRef<NVL>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<ContextTarget | null>(null);
  const [anchors, setAnchors] = useState<ReadonlySet<string>>(() => new Set());
  const initialFit = useRef(true);
  const fitFrame = useRef<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(workspace.nodes.size === 0);
  const { nodes, relationships } = useMemo(() => {
    const graph = visualizeGraph(workspace, workspace.selection);
    return { ...graph, nodes: graph.nodes.map((node) => ({ ...node, pinned: anchors.has(node.id) })) };
  }, [workspace, anchors]);
  useEffect(() => () => {
    if (fitFrame.current !== null) cancelAnimationFrame(fitFrame.current);
    fitFrame.current = null;
  }, []);
  function takeControl() {
    initialFit.current = false;
  }
  function onLayoutDone() {
    if (fitFrame.current !== null) return;
    fitFrame.current = requestAnimationFrame(() => {
      fitFrame.current = null;
      // Settled nodes anchor subsequent exploration; only new neighbors run freely.
      const ids = new Set(nvl.current?.getNodePositions().map((node) => node.id));
      setAnchors((previous) => previous.size === ids.size && [...ids].every((id) => previous.has(id)) ? previous : ids);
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
    onSelect(selection);
    setMenu({ x: event.clientX, y: event.clientY, selection });
  }
  const callbacks = {
    onPan: takeControl, onZoomAndPan: takeControl, onDrag: takeControl,
    onNodeClick: (node: { id: string }) => onSelect({ kind: 'node', elementId: node.id.slice('node:'.length) }),
    onRelationshipClick: (relationship: { id: string }) => onSelect({ kind: 'relationship', elementId: relationship.id.slice('relationship:'.length) }),
    onCanvasClick: () => onSelect(null),
    onNodeDoubleClick: (node: { id: string }) => { if (!busy) onExplore({ kind: 'expand', nodeId: node.id.slice('node:'.length) }); },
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
    <div ref={stage} className="empty-graph-stage" data-testid="workspace-canvas" aria-busy={!ready} tabIndex={0}
      aria-label="Graph canvas; press Shift+F10 for actions" onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if ((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu') {
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          setMenu({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, selection: workspace.selection });
        }
      }}>
      <InteractiveNvlWrapper ref={nvl} nodes={nodes} rels={relationships} nvlOptions={options}
        mouseEventCallbacks={callbacks} interactionOptions={interactions}
        nvlCallbacks={{ onLayoutDone }}
        onInitializationError={(cause) => { setError(String(cause)); setReady(true); }} />
      {nodes.length === 0 && <div className="canvas-empty">
        <span className="empty-graph-symbol" aria-hidden="true">◉</span>
        <h3>{connected ? 'Your workspace is ready' : 'Connect to start exploring'}</h3>
        <p>{connected ? 'Run a Cypher statement that returns nodes, relationships or paths.' : 'Use your Neo4j connection details to open a database.'}</p>
        {!connected && <OutlinedButton onClick={onConnect}>Connect to Neo4j</OutlinedButton>}
      </div>}
      <div className="graph-controls" role="group" aria-label="Graph view controls">
        <OutlinedButton size="small" htmlAttributes={{ 'aria-label': 'Zoom in' }} onClick={() => zoom(1.25)}>+</OutlinedButton>
        <OutlinedButton size="small" htmlAttributes={{ 'aria-label': 'Zoom out' }} onClick={() => zoom(0.8)}>−</OutlinedButton>
        <OutlinedButton size="small" isDisabled={nodes.length === 0} onClick={() => { takeControl(); nvl.current?.fit(nodes.map((node) => node.id), { animated: false }); }}>Fit graph</OutlinedButton>
      </div>
      {menu && <GraphContextMenu target={menu} busy={busy} hasNodes={nodes.length > 0} onExplore={onExplore} onDismiss={onDismiss}
        onClose={() => { setMenu(null); stage.current?.focus(); }} />}
    </div>
    {error && <p role="alert">Graph error: {error}</p>}
  </section>;
}
