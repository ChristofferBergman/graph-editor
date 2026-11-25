import { useEffect, useMemo, useRef, useState } from 'react';
import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';
import { FilledButton } from '@neo4j-ndl/react/filled-button';
import { ReadOnlyTag } from '@neo4j-ndl/react/read-only-tag';
import { tokens } from '@neo4j-ndl/base';
import type { Node, NVL, NvlOptions, Relationship } from '@neo4j-nvl/base';
import { InteractiveNvlWrapper } from '@neo4j-nvl/react';
import type { InteractionOptions, MouseEventCallbacks } from '@neo4j-nvl/react';
import { clientToWorld, DrawingGate } from './drawing';

const theme = tokens.theme.light.color;
const options: NvlOptions = {
  instanceId: 'editor',
  renderer: 'canvas',
  layout: 'free',
  disableWebGL: true,
  disableTelemetry: true,
  initialZoom: 1,
  minZoom: 0.2,
  maxZoom: 4,
  styling: {
    defaultRelationshipColor: theme.neutral.text.weak,
    selectedBorderColor: theme.primary.border.strong,
    selectedInnerBorderColor: theme.neutral.bg.default,
  },
};

const interactions: InteractionOptions = {
  selectOnClick: false,
  selectOnRelease: false,
  drawShadowOnHover: true,
  excludeNodeMargin: true,
  ghostGraphStyling: {
    node: { color: '#cbd5df', size: 32 },
    relationship: { color: '#a3afbc', width: 2 },
  },
};

const initialNodes: Node[] = [
  { id: 'demo:node:1', caption: 'Alice', captionSize: 2, size: 32, color: '#a7cbf8' },
  { id: 'demo:node:2', caption: 'Bob', captionSize: 2, size: 32, color: '#80d8cc' },
];
const initialRelationships: Relationship[] = [
  { id: 'demo:relationship:1', from: 'demo:node:1', to: 'demo:node:2', caption: 'KNOWS', captionSize: 2 },
];
const initialPositions: Node[] = [
  { id: 'demo:node:1', x: -150, y: 0 },
  { id: 'demo:node:2', x: 150, y: 0 },
];

type Selection = { kind: 'node' | 'relationship'; id: string } | null;

function removeDrawingPreview(nvl: NVL, nodes: Node[], relationships: Relationship[]) {
  const nodeIds = new Set(nodes.map((node) => node.id));
  const relationshipIds = new Set(relationships.map((relationship) => relationship.id));
  const previewNodes = nvl.getNodes().filter((node) => !nodeIds.has(node.id));
  const previewRelationships = nvl.getRelationships().filter((rel) => !relationshipIds.has(rel.id));
  // Capture exact preview IDs before React reconciles new application entities.
  // Wait until NVL's current event has finished touching its temporary graph.
  queueMicrotask(() => {
    nvl.removeRelationshipsWithIds(previewRelationships.map((rel) => rel.id));
    nvl.removeNodesWithIds(previewNodes.map((node) => node.id));
  });
}

export function GraphSpike({ onReset }: { onReset: () => void }) {
  const nvl = useRef<NVL>(null);
  const gate = useRef(new DrawingGate());
  const sequence = useRef(2);
  const [nodes, setNodes] = useState(initialNodes);
  const [relationships, setRelationships] = useState(initialRelationships);
  const [positions, setPositions] = useState(initialPositions);
  const [selection, setSelection] = useState<Selection>(null);
  const [gesture, setGesture] = useState<'idle' | 'drawing' | 'moving'>('idle');
  const [drawingEnabled, setDrawingEnabled] = useState(true);
  const [notice, setNotice] = useState('Ready. Try dragging from a node’s outer edge.');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const currentGate = gate.current;
    const cancel = () => {
      currentGate.cancel();
      // Destroying the draw handler leaves its ghost in NVL 2.1.0. Remove only
      // entities outside this fixture's known IDs through public NVL methods.
      if (nvl.current) removeDrawingPreview(nvl.current, nodes, relationships);
      setDrawingEnabled(false);
      setGesture('idle');
      setNotice('Drawing cancelled. Nothing added.');
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && gesture === 'drawing') cancel();
    };
    const release = () => setDrawingEnabled(true);
    const blur = () => { if (gesture === 'drawing') cancel(); };
    document.addEventListener('keydown', keydown);
    window.addEventListener('mouseup', release);
    window.addEventListener('blur', blur);
    window.addEventListener('focus', release);
    return () => {
      document.removeEventListener('keydown', keydown);
      window.removeEventListener('mouseup', release);
      window.removeEventListener('blur', blur);
      window.removeEventListener('focus', release);
    };
  }, [gesture, nodes, relationships]);

  const visualNodes = useMemo(() => nodes.map((node) => ({
    ...node, selected: selection?.kind === 'node' && selection.id === node.id,
  })), [nodes, selection]);
  const visualRelationships = useMemo(() => relationships.map((relationship) => ({
    ...relationship, selected: selection?.kind === 'relationship' && selection.id === relationship.id,
  })), [relationships, selection]);

  const callbacks: MouseEventCallbacks = {
    onNodeClick: (node) => setSelection({ kind: 'node', id: node.id }),
    onRelationshipClick: (relationship) => setSelection({ kind: 'relationship', id: relationship.id }),
    onCanvasClick: () => setSelection(null),
    onPan: true,
    onZoomAndPan: true,
    onDrag: true,
    onDragStart: () => { setGesture('moving'); setNotice('Moving node.'); },
    onDragEnd: () => { setGesture('idle'); setNotice('Node moved.'); },
    onHoverNodeMargin: drawingEnabled,
    onDrawStarted: drawingEnabled ? () => {
      gate.current.start();
      setGesture('drawing');
      setNotice('Drawing outgoing relationship. Drop to connect; Escape to cancel.');
    } : false,
    onDrawEnded: drawingEnabled ? (relationship, target, event) => {
      const candidate = gate.current.finish(relationship, target, new Set(nodes.map((node) => node.id)));
      if (nvl.current) removeDrawingPreview(nvl.current, nodes, relationships);
      setGesture('idle');
      if (!candidate || !nvl.current) {
        setNotice('Drawing cancelled. Nothing added.');
        return;
      }
      const serial = sequence.current++;
      const targetId = candidate.kind === 'new' ? `demo:node:${serial + 1}` : candidate.to;
      const relationshipId = `demo:relationship:${serial}`;
      if (candidate.kind === 'new') {
        const position = clientToWorld(
          { x: event.clientX, y: event.clientY },
          nvl.current.getContainer().getBoundingClientRect(),
          nvl.current.getScale() / window.devicePixelRatio,
          nvl.current.getPan(),
        );
        const visibleIds = new Set(nodes.map((node) => node.id));
        setPositions([
          ...nvl.current.getNodePositions().filter((node) => visibleIds.has(node.id)),
          { id: targetId, ...position },
        ]);
        setNodes([...nodes, { id: targetId, caption: 'Unlabeled', captionSize: 2, size: 32, color: '#d6dce3' }]);
      }
      setRelationships([...relationships, {
        id: relationshipId, from: candidate.from, to: targetId, caption: 'UNNAMED', captionSize: 2,
      }]);
      setSelection({ kind: 'relationship', id: relationshipId });
      setNotice(candidate.kind === 'new'
        ? 'Added a demo node and outgoing relationship. In memory only.'
        : 'Connected existing demo nodes. In memory only.');
    } : false,
  };

  const selected = selection?.kind === 'node'
    ? nodes.find((node) => node.id === selection.id)
    : relationships.find((relationship) => relationship.id === selection?.id);

  const zoom = (factor: number) => {
    if (nvl.current) nvl.current.setZoom(nvl.current.getScale() * factor);
  };

  return (
    <main className="spike">
      <div className="workspace-heading">
        <div><p className="eyebrow">Foundation · Milestone 1</p><h2>Graph interaction playground</h2></div>
        <OutlinedButton onClick={onReset}>Reset demo</OutlinedButton>
      </div>
      <div className="workspace">
        <section className="graph-panel" aria-label="Graph workspace">
          <div className="graph-heading"><h3>Workspace</h3><span data-testid="counts">{nodes.length} nodes · {relationships.length} {relationships.length === 1 ? 'relationship' : 'relationships'}</span></div>
          <div className="graph-stage" data-testid="graph-stage" data-gesture={gesture}>
            <InteractiveNvlWrapper
              ref={nvl}
              nodes={visualNodes}
              rels={visualRelationships}
              positions={positions}
              nvlOptions={options}
              interactionOptions={interactions}
              mouseEventCallbacks={callbacks}
              onInitializationError={(cause) => setError(String(cause))}
              nvlCallbacks={{ onError: (cause) => setError(String(cause)) }}
            />
            <div className="graph-controls" role="group" aria-label="Graph view controls">
              <OutlinedButton size="small" onClick={() => zoom(1.25)} htmlAttributes={{ 'aria-label': 'Zoom in' }}>+</OutlinedButton>
              <OutlinedButton size="small" onClick={() => zoom(0.8)} htmlAttributes={{ 'aria-label': 'Zoom out' }}>−</OutlinedButton>
              <OutlinedButton size="small" onClick={() => nvl.current?.fit(nodes.map((node) => node.id))}>Fit graph</OutlinedButton>
            </div>
            {gesture === 'drawing' && <span className="drawing-indicator">Drawing · Esc to cancel</span>}
          </div>
          <div className="graph-status" role="status">{notice}</div>
          {error && <p role="alert">Graph error: {error}</p>}
        </section>
        <aside className="details" aria-label="Interaction guide and selection">
          <section><p className="eyebrow">Try it out</p><h3>Make a connection</h3>
            <ol className="instructions">
              <li><strong>Move</strong><p>Drag the center of a node to reposition it.</p></li>
              <li><strong>Draw</strong><p>Hover just outside a node’s edge, then drag. The dim arrow shows the direction.</p></li>
              <li><strong>Connect</strong><p>Drop on another node, or on empty space to add a target. Press Escape to cancel.</p></li>
            </ol>
          </section>
          <section className="selection-panel"><h3>Selection</h3>
            {selected && selection ? <>
              <ReadOnlyTag size="small" color={selection.kind === 'node' ? '1' : '3'}>{selection.kind}</ReadOnlyTag>
              <h4>{selected.caption}</h4><p className="entity-id">{selected.id}</p>
              {'from' in selected && <p className="endpoints">From {selected.from}<br />To {selected.to}</p>}
            </> : <p>Click a node or relationship to select it. Click the canvas to clear.</p>}
          </section>
          <section className="demo-note"><h3>In memory only</h3><p>This playground checks the graph gestures. Reset or reload to start again.</p>
            <FilledButton size="small" onClick={onReset}>Start again</FilledButton>
          </section>
        </aside>
      </div>
      <footer>Connection, Cypher queries and persisted edits follow in later milestones.</footer>
    </main>
  );
}
