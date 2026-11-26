import { useEffect, useMemo, useRef, useState } from 'react';
import type { NVL, NvlOptions } from '@neo4j-nvl/base';
import { InteractiveNvlWrapper } from '@neo4j-nvl/react';
import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';
import type { WorkspaceState } from '../../state/workspace';
import { visualizeGraph } from './visualization';

const options: NvlOptions = { instanceId: 'workspace', renderer: 'canvas', layout: 'd3Force', disableWebGL: true, disableTelemetry: true, maxZoom: 2 };
const interactions = { selectOnClick: false, selectOnRelease: false, excludeNodeMargin: true, drawShadowOnHover: true };

/** NVL gets a visual projection only; canonical native properties stay in graph state. */
export function GraphCanvas({ connected, onConnect, workspace, onSelect }: {
  connected: boolean; onConnect: () => void; workspace: WorkspaceState; onSelect: (selection: WorkspaceState['selection']) => void;
}) {
  const nvl = useRef<NVL>(null);
  const initialFit = useRef(true);
  const fitFrame = useRef<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(workspace.nodes.size === 0);
  const { nodes, relationships } = useMemo(() => visualizeGraph(workspace, workspace.selection), [workspace]);
  useEffect(() => () => {
    if (fitFrame.current !== null) cancelAnimationFrame(fitFrame.current);
    fitFrame.current = null;
  }, []);
  function takeControl() {
    initialFit.current = false;
  }
  function onLayoutDone() {
    if (!initialFit.current) { setReady(true); return; }
    if (fitFrame.current !== null) return;
    fitFrame.current = requestAnimationFrame(() => {
      fitFrame.current = null;
      if (initialFit.current && nvl.current) {
        initialFit.current = false;
        // Fit once, without an animation that could compete with the next gesture.
        nvl.current.fit(nodes.map((node) => node.id), { animated: false });
      }
      setReady(true);
    });
  }
  const callbacks = {
    onPan: takeControl, onZoomAndPan: takeControl, onDrag: takeControl,
    onNodeClick: (node: { id: string }) => onSelect({ kind: 'node', elementId: node.id.slice('node:'.length) }),
    onRelationshipClick: (relationship: { id: string }) => onSelect({ kind: 'relationship', elementId: relationship.id.slice('relationship:'.length) }),
    onCanvasClick: () => onSelect(null),
  };
  function zoom(factor: number) {
    takeControl();
    if (nvl.current) nvl.current.setZoom(nvl.current.getScale() * factor);
  }
  return <section className="canvas-panel" aria-label="Graph workspace">
    <div className="graph-heading"><h2>Graph workspace</h2><span>{nodes.length} {nodes.length === 1 ? 'node' : 'nodes'} · {relationships.length} {relationships.length === 1 ? 'relationship' : 'relationships'}</span></div>
    <div className="empty-graph-stage" data-testid="workspace-canvas" aria-busy={!ready}>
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
    </div>
    {error && <p role="alert">Graph error: {error}</p>}
  </section>;
}
