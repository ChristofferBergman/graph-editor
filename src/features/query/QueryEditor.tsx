import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { TextArea } from '@neo4j-ndl/react/text-area';
import { TextInput } from '@neo4j-ndl/react/text-input';
import { FilledButton } from '@neo4j-ndl/react/filled-button';
import type { DisplayBudget } from '../../neo4j/queryTypes';
import { defaultDisplayBudget } from '../../neo4j/queryTypes';

export function QueryEditor({ connected, busy, onRun, children, needsAttention = false, attentionKey = '', status = '' }: {
  connected: boolean; busy: boolean; onRun: (text: string, parameters: string, budget: DisplayBudget) => void;
  children?: ReactNode; needsAttention?: boolean; attentionKey?: string; status?: string;
}) {
  const [query, setQuery] = useState('MATCH (n) RETURN n LIMIT 25');
  const [parameters, setParameters] = useState('{}');
  const [nodeLimit, setNodeLimit] = useState(String(defaultDisplayBudget.nodes));
  const [relationshipLimit, setRelationshipLimit] = useState(String(defaultDisplayBudget.relationships));
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const panel = details.current;
    if (!needsAttention || !panel) return;
    panel.open = true;
    const target = panel.querySelector<HTMLElement>('[role="alert"]')
      ?? panel.querySelector<HTMLElement>('.endpoint-warning button, .exploration-panel > button')
      ?? panel.querySelector<HTMLElement>('.query-warning');
    const nested = target?.closest('details');
    if (nested) nested.open = true;
    target?.scrollIntoView?.({ block: 'nearest' });
  }, [needsAttention, attentionKey]);
  const run = () => { if (connected && !busy) onRun(query, parameters, { nodes: Number(nodeLimit), relationships: Number(relationshipLimit) }); };
  return <><section className="query-panel" aria-label="Cypher editor">
    <div className="query-heading"><h2>Cypher</h2><FilledButton size="small" isDisabled={!connected || busy} isLoading={busy}
      onClick={run} loadingMessage="Running query">{busy ? 'Running…' : 'Run'}</FilledButton></div>
    <TextArea ariaLabel="Cypher query" value={query} isFluid isDisabled={busy}
      htmlAttributes={{ onChange: (event) => setQuery(event.target.value), spellCheck: false, rows: 3,
        onKeyDown: (event) => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); run(); } } }} />
  </section>
  <details ref={details} className="query-details" data-testid="query-details">
    <summary>Query details<span className="query-details-state" aria-live="polite">{status}</span></summary>
    <div className="query-details-content">
    <details className="query-options"><summary>Parameters and display limits</summary>
      <TextArea label="Parameters (JSON object)" value={parameters} isFluid isDisabled={busy}
        htmlAttributes={{ onChange: (event) => setParameters(event.target.value), spellCheck: false, rows: 3 }} />
      <p>Ordinary JSON values only. Integers must stay within ±9007199254740991; use a Cypher literal for larger values.</p>
      <div className="display-limits">
        <TextInput label="Maximum displayed nodes" value={nodeLimit} isDisabled={busy} onChange={(event) => setNodeLimit(event.target.value)} htmlAttributes={{ type: 'number', min: 1, step: 1 }} />
        <TextInput label="Maximum displayed relationships" value={relationshipLimit} isDisabled={busy} onChange={(event) => setRelationshipLimit(event.target.value)} htmlAttributes={{ type: 'number', min: 1, step: 1 }} />
      </div>
    </details>
    <p className="query-instructions">{connected ? 'Runs one statement exactly as entered, including writes. Ctrl/⌘ + Enter to run.' : 'Connect to run Cypher.'} Display limits never alter your statement.</p>
    {children}
    </div>
  </details></>;
}
