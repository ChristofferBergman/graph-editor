import { useState } from 'react';
import { TextInput } from '@neo4j-ndl/react/text-input';
import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';
import type { QueryState } from '../../state/QueryWorkspace';
import type { DisplayBudget } from '../../neo4j/queryTypes';
import type { ExplorationRequest } from '../../neo4j/explorationOperations';
import { creationPending } from '../../state/creation';

export function ExplorationPanel({ state, connected, onExplore, onBudget }: {
  state: QueryState; connected: boolean; onExplore: (request: ExplorationRequest) => void; onBudget: (budget: DisplayBudget) => void;
}) {
  const [nodes, setNodes] = useState(String(state.explorationBudget.nodes));
  const [relationships, setRelationships] = useState(String(state.explorationBudget.relationships));
  const exploration = state.exploration;
  const busy = state.phase === 'running' || state.phase === 'refreshing' || exploration.phase === 'loading' || creationPending(state.creation);
  return <div className="exploration-panel">
    {exploration.message && <div role={exploration.phase === 'error' ? 'alert' : 'status'}><p>{exploration.message}</p></div>}
    {exploration.budgetBlocked && <p>Exploration display limit reached. Increase the limits below, then load more.</p>}
    {exploration.request && (exploration.hasMore || exploration.phase === 'error') && <OutlinedButton size="small" isDisabled={!connected || busy} onClick={() => { if (exploration.request) onExplore(exploration.request); }}>{exploration.phase === 'error' ? 'Retry exploration' : 'Load more relationships'}</OutlinedButton>}
    <details><summary>Exploration limits</summary><p>Expand loads up to 25 new relationships per action. These limits apply to expansion and creation. Show all relationships loads every relationship between visible nodes, without these limits.</p>
      <div className="display-limits"><TextInput label="Maximum exploration nodes" value={nodes} isDisabled={busy} onChange={(event) => setNodes(event.target.value)} htmlAttributes={{ type: 'number', min: 1, step: 1 }} />
        <TextInput label="Maximum exploration relationships" value={relationships} isDisabled={busy} onChange={(event) => setRelationships(event.target.value)} htmlAttributes={{ type: 'number', min: 1, step: 1 }} /></div>
      <OutlinedButton size="small" isDisabled={!connected || busy} onClick={() => onBudget({ nodes: Number(nodes), relationships: Number(relationships) })}>Apply exploration limits</OutlinedButton>
      {exploration.budgetError && <p role="alert">{exploration.budgetError}</p>}
      <p>Current limits: {state.explorationBudget.nodes} nodes / {state.explorationBudget.relationships} relationships.</p>
    </details>
  </div>;
}
