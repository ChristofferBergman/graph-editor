import { createRoot } from 'react-dom/client';
import { NeedleThemeProvider } from '@neo4j-ndl/react/theme';
import '@neo4j-ndl/base/lib/neo4j-ds-styles.css';
import '../../../src/app/styles.css';
import { applyThemeTokens } from '../../../src/app/theme';
import { App } from '../../../src/app/App';
import { ConnectionService } from '../../../src/neo4j/ConnectionService';
import { node, relationship, row, summary, queryDriver } from '../../queryFixtures';
import type { StreamCall } from '../../queryFixtures';
import neo4j from 'neo4j-driver';

declare global { interface Window { __queryTestCalls: StreamCall[] } }
window.__queryTestCalls = [];
let failHydration = false;
const a = node('a', ['Person'], { name: 'Alice', exact: neo4j.int('9223372036854775807') });
const b = node('b', ['Person'], { name: 'Bob' });
const edge = relationship('r', 'a', 'b');
const driver = queryDriver(async (call, consume) => {
  window.__queryTestCalls.push(call);
  if (call.mode === 'READ') {
    if (failHydration) { failHydration = false; throw new Error('Fixture hydration failure'); }
    consume(row(a, b)); return summary();
  }
  switch (call.text.trim()) {
    case 'RETURN 42 AS answer': consume(row(42)); break;
    case 'MATCH (n:Missing) RETURN n': break;
    case 'CREATE (:Fixture)': return summary({ nodesCreated: 1 });
    case 'CREATE (:SlowFixture)': await new Promise((resolve) => setTimeout(resolve, 400)); return summary({ nodesCreated: 1 });
    case 'MATCH invalid': throw Object.assign(new Error('Invalid input: fixture syntax error'), { code: 'Neo.ClientError.Statement.SyntaxError' });
    case 'MATCH (n) RETURN n /* partial failure */': consume(row(node('partial'))); throw Object.assign(new Error('Fixture transport interrupted'), { code: 'ServiceUnavailable' });
    case 'MATCH (n) RETURN n LIMIT 6': for (let index = 0; index < 6; index++) consume(row(node(String(index)))); break;
    case 'MATCH ()-[r]->() RETURN r': consume(row(edge)); break;
    case 'CREATE (a)-[r:KNOWS]->(b) RETURN r': failHydration = true; consume(row(edge)); return summary({ relationshipsCreated: 1 });
    case 'MATCH p=()-[r]->() RETURN p': consume(row(new neo4j.types.Path(a, b, [new neo4j.types.PathSegment(a, edge, b)]))); break;
    default: consume(row({ nested: [a, { relationship: edge }, b], scalar: false }));
  }
  return summary();
});
applyThemeTokens();
const root = document.getElementById('root');
if (!root) throw new Error('Missing fixture root');
createRoot(root).render(<NeedleThemeProvider theme="light"><App connectionService={new ConnectionService(() => driver)} /></NeedleThemeProvider>);
