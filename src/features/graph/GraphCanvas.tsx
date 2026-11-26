import { useRef, useState } from 'react';
import type { NVL, Node, Relationship, NvlOptions } from '@neo4j-nvl/base';
import { InteractiveNvlWrapper } from '@neo4j-nvl/react';
import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';

const nodes: Node[] = [];
const relationships: Relationship[] = [];
const options: NvlOptions = { instanceId: 'workspace', renderer: 'canvas', layout: 'free', disableWebGL: true, disableTelemetry: true };
const callbacks = { onPan: true, onZoomAndPan: true };
const interactions = { selectOnClick: false, selectOnRelease: false, excludeNodeMargin: true, drawShadowOnHover: true };

/** Empty until query extraction exists. Database creation gestures stay disabled. */
export function GraphCanvas({ connected, onConnect }: { connected: boolean; onConnect: () => void }) {
  const nvl = useRef<NVL>(null);
  const [error, setError] = useState<string | null>(null);
  function zoom(factor: number) {
    if (nvl.current) nvl.current.setZoom(nvl.current.getScale() * factor);
  }
  return <section className="canvas-panel" aria-label="Graph workspace">
    <div className="graph-heading"><h2>Graph workspace</h2><span>0 nodes · 0 relationships</span></div>
    <div className="empty-graph-stage" data-testid="workspace-canvas">
      <InteractiveNvlWrapper ref={nvl} nodes={nodes} rels={relationships} nvlOptions={options}
        mouseEventCallbacks={callbacks} interactionOptions={interactions}
        onInitializationError={(cause) => setError(String(cause))} />
      <div className="canvas-empty">
        <span className="empty-graph-symbol" aria-hidden="true">◉</span>
        <h3>{connected ? 'Your workspace is ready' : 'Connect to start exploring'}</h3>
        <p>{connected ? 'Query results will appear here. Cypher execution is the next milestone.' : 'Use your Neo4j connection details to open a database.'}</p>
        {!connected && <OutlinedButton onClick={onConnect}>Connect to Neo4j</OutlinedButton>}
      </div>
      <div className="graph-controls" role="group" aria-label="Graph view controls">
        <OutlinedButton size="small" htmlAttributes={{ 'aria-label': 'Zoom in' }} onClick={() => zoom(1.25)}>+</OutlinedButton>
        <OutlinedButton size="small" htmlAttributes={{ 'aria-label': 'Zoom out' }} onClick={() => zoom(0.8)}>−</OutlinedButton>
        <OutlinedButton size="small" isDisabled>Fit graph</OutlinedButton>
      </div>
    </div>
    {error && <p role="alert">Graph error: {error}</p>}
  </section>;
}
