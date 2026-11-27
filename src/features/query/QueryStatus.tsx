import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';
import type { QueryState } from '../../state/QueryWorkspace';
import { creationPending } from '../../state/creation';

export function QueryStatus({ state, onRefresh, onDismissNotice }: { state: QueryState; onRefresh: () => void; onDismissNotice: () => void }) {
  const outcome = state.outcome;
  const busy = state.phase === 'running' || state.phase === 'refreshing';
  return <div className="query-feedback">
    {state.scopeNotice && <div className="query-warning" role="status"><p>{state.scopeNotice}</p><OutlinedButton size="small" onClick={onDismissNotice}>Dismiss notice</OutlinedButton></div>}
    {busy && <p role="status">{state.phase === 'refreshing' ? 'Loading missing endpoints…' : 'Running query… The previous successful graph stays visible until this query completes.'}</p>}
    {state.problem && <div role="alert" className="query-error"><strong>Query failed</strong><p>{state.problem.message}</p>
      {state.problem.code && <p className="error-code">{state.problem.code}</p>}
      {state.problem.uncertain && <p>The commit outcome may be uncertain. If this statement writes data, check the database before running it again. It was not retried automatically.</p>}
      {outcome && <p>The graph is from the previous successful query.</p>}
    </div>}
    {outcome && !busy && <div role="status" className="query-result-status">
      {state.phase === 'error' && <p><strong>Previous successful result.</strong></p>}
      {state.resultSource && <p>{state.resultSource}</p>}
      {state.phase !== 'error' && <p><strong>{state.resultSource ? 'Label sample succeeded.' : 'Query succeeded.'}</strong> {outcome.records === 0 ? 'No records returned.'
        : !outcome.hasGraphValues ? 'This result cannot be shown as a graph.'
          : `${state.nodes.size} ${state.nodes.size === 1 ? 'node' : 'nodes'} and ${state.relationships.size} ${state.relationships.size === 1 ? 'relationship' : 'relationships'} displayed.`}</p>}
      {Object.keys(outcome.summary.updates).length > 0 && <p className="update-counts">Updates: {Object.entries(outcome.summary.updates).map(([name, count]) => `${name}: ${count}`).join(' · ')}</p>}
      {outcome.summary.systemUpdates > 0 && <p>System updates: {outcome.summary.systemUpdates}</p>}
      {outcome.omittedValues && outcome.hasGraphValues && <p>Other returned values were omitted from the graph.</p>}
      {outcome.truncated && <p className="query-warning">Display limit reached ({outcome.budget.nodes} nodes / {outcome.budget.relationships} relationships). The view is incomplete. All records were consumed; your Cypher was unchanged. Increase the display limits for a future run; do not repeat a write just to expand the view.</p>}
      {outcome.notices.map((notice) => <p key={notice} className="query-warning">{notice}</p>)}
      {outcome.pendingRelationships.size > 0 && <div className="endpoint-warning"><p>{outcome.pendingRelationships.size} relationships are hidden because their endpoints are unavailable.</p>
        <OutlinedButton size="small" onClick={onRefresh} isDisabled={busy || creationPending(state.creation)}>Refresh endpoints</OutlinedButton></div>}
    </div>}
  </div>;
}
