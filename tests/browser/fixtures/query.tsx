import { createRoot } from 'react-dom/client';
import { StrictMode } from 'react';
import { NeedleThemeProvider } from '@neo4j-ndl/react/theme';
import '@neo4j-ndl/base/lib/neo4j-ds-styles.css';
import '../../../src/app/styles.css';
import { applyThemeTokens } from '../../../src/app/theme';
import { App } from '../../../src/app/App';
import { ConnectionService } from '../../../src/neo4j/ConnectionService';
import { node, relationship, row, summary, queryDriver } from '../../queryFixtures';
import type { StreamCall } from '../../queryFixtures';
import neo4j from 'neo4j-driver';
import { expandStatement, revealStatement, sampleLabelStatement } from '../../../src/neo4j/explorationOperations';
import { creationStatements, reconcileCreationStatement } from '../../../src/neo4j/creationOperations';
import { entityFixture } from '../../entityFixtures';

declare global { interface Window { __queryTestCalls: StreamCall[]; __explorationCompletions: number; __creationAttempts: StreamCall[]; __creationCompletions: number; __editTest: ReturnType<typeof entityFixture> } }
window.__queryTestCalls = [];
window.__explorationCompletions = 0;
window.__creationAttempts = []; window.__creationCompletions = 0;
let failHydration = false;
const a = node('a', ['Person'], { name: 'Alice', exact: neo4j.int('9223372036854775807') });
const b = node('b', ['Person'], { name: 'Bob' });
const edge = relationship('r', 'a', 'b');
const params = new URLSearchParams(window.location.search);
const explorationMode = params.has('explore');
const creationMode = params.has('create');
const appearanceMode = params.has('appearance');
const appearanceNodes = [
  node('appearance-multi', ['Project', 'Person'], { name: 'Private Alice', title: 'Project view', exact: neo4j.int('9223372036854775807') }),
  node('appearance-missing', ['Project'], { name: '', title: '' }),
  node('appearance-unlabeled', [], { name: 'Private unlabeled value' }),
  node('appearance-single', ['Person'], { name: 'Solo' }),
];
const savedNodes = new Map([a, b].map((node) => [node.elementId, node]));
const savedEdges = new Map([[edge.elementId, edge]]);
let creationSerial = 0;
const oddLabel = 'Odd` \\u0060 label';
const c = node('c', ['Place'], { name: 'Carol' });
const richAlice = node('a', ['Person'], { ...a.properties, blank: '', flag: false, zero: 0,
  date: new neo4j.types.Date(2026, 11, 26), point: new neo4j.types.Point(4326, 12.5, 55.5), list: [neo4j.int('9223372036854775807')] });
const explorationNodes = new Map([richAlice, b, c, node('outside'), ...Array.from({ length: 27 }, (_, index) => node(`leaf${index}`))].map((node) => [node.elementId, node]));
const explorationEdges = [edge, relationship('incoming', 'b', 'a'), relationship('parallel', 'a', 'b'), relationship('self', 'a', 'a'),
  relationship('carol', 'c', 'a'), relationship('unrelated', 'b', 'c'), relationship('outside', 'b', 'outside'),
  ...Array.from({ length: 27 }, (_, index) => relationship(`leafEdge${index}`, 'a', `leaf${index}`))];
let failedLabels = false;
const driver = queryDriver(async (call, consume) => {
  if (call.text.includes('CALL db.labels()')) {
    if (params.has('failLabels') && !failedLabels) { failedLabels = true; throw new Error('Fixture labels permission failure'); }
    for (const label of appearanceMode ? ['Person', 'Project'] : explorationMode ? ['Person', 'Place', oddLabel] : ['Person']) consume(new neo4j.Record(['label'], [label]));
    return summary();
  }
  if (call.text.includes('CALL db.relationshipTypes()')) {
    consume(new neo4j.Record(['relationshipType'], ['KNOWS']));
    if ([...savedEdges.values()].some((edge) => edge.type === 'UNNAMED')) consume(new neo4j.Record(['relationshipType'], ['UNNAMED']));
    return summary();
  }
  window.__queryTestCalls.push(call);
  if (appearanceMode) {
    consume(row(appearanceNodes, relationship('appearance-edge', 'appearance-multi', 'appearance-single')));
    return summary();
  }
  if (creationMode) {
    if (Object.values(creationStatements).includes(call.text)) {
      window.__creationAttempts.push(call);
      const serial = ++creationSerial;
      const source = savedNodes.get(String(call.parameters.from));
      const cloning = call.text === creationStatements.clone;
      const fresh = node(`created-node:${serial}`, cloning && source ? [...source.labels] : [], cloning && source ? { ...source.properties } : {});
      const target = call.text === creationStatements.relationship ? savedNodes.get(String(call.parameters.to)) : fresh;
      const rel = relationship(`created-rel:${serial}`, String(call.parameters.from), target?.elementId ?? 'missing', 'UNNAMED');
      if (call.text !== creationStatements.node && (!source || !target)) { window.__creationCompletions++; return summary(); }
      if (params.get('fail') === 'constraint') { window.__creationCompletions++; throw Object.assign(new Error('Fixture constraint rejected creation'), { code: 'Neo.ClientError.Schema.ConstraintValidationFailed' }); }
      if (params.get('fail') !== 'unknown-empty') {
        if (call.text === creationStatements.node || cloning) consume(row(fresh));
        else consume(row(source, target, rel));
      }
      if (params.has('slow')) await new Promise((resolve) => setTimeout(resolve, 650));
      if (call.text !== creationStatements.relationship) savedNodes.set(fresh.elementId, fresh);
      if (call.text !== creationStatements.node && !cloning) savedEdges.set(rel.elementId, rel);
      window.__creationCompletions++;
      if (params.get('fail')?.startsWith('unknown')) throw Object.assign(new Error('Fixture lost final save acknowledgement'), { code: 'ServiceUnavailable' });
      return summary(call.text === creationStatements.node || cloning ? { nodesCreated: 1 } : call.text === creationStatements.relationship ? { relationshipsCreated: 1 } : { nodesCreated: 1, relationshipsCreated: 1 });
    }
    if (call.text === reconcileCreationStatement) {
      for (const id of call.parameters.nodeIds as string[]) { const node = savedNodes.get(id); if (node) consume(row(node)); }
      for (const id of call.parameters.relationshipIds as string[]) { const edge = savedEdges.get(id); if (edge) consume(row(savedNodes.get(edge.startNodeElementId), edge, savedNodes.get(edge.endNodeElementId))); }
      return summary();
    }
    if (call.text !== 'MATCH (nothing) RETURN nothing') consume(row([...savedNodes.values()], [...savedEdges.values()]));
    return summary();
  }
  if (explorationMode) {
    if (call.text === sampleLabelStatement) { consume(row(node('sample', [String(call.parameters.label)], { name: 'Sample' }))); return summary(); }
    if (call.text === expandStatement || call.text === revealStatement) {
      if (params.has('slow')) await new Promise((resolve) => setTimeout(resolve, 500));
      const excluded = new Set(call.parameters.excludedIds as string[]);
      const visible = new Set(call.parameters.visibleIds as string[]);
      const id = call.parameters.nodeId;
      const edges = explorationEdges.filter((edge) => !excluded.has(edge.elementId) &&
        (id === null || [edge.startNodeElementId, edge.endNodeElementId].includes(String(id))) &&
        (call.text === expandStatement || [edge.startNodeElementId, edge.endNodeElementId].every((id) => visible.has(id))));
      for (const edge of call.text === expandStatement ? edges.slice(0, 26) : edges) consume(row(edge, explorationNodes.get(edge.startNodeElementId), explorationNodes.get(edge.endNodeElementId)));
      window.__explorationCompletions++;
      return summary();
    }
    if (params.has('dense')) consume(row([...explorationNodes.values()].filter((node) => node.elementId !== 'outside')));
    else {
      consume(row(richAlice));
      if (call.text !== 'MATCH (one) RETURN one') consume(row(b, c));
    }
    return summary();
  }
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
const editing = entityFixture(params.has('types'));
window.__editTest = editing;
if (params.get('editFail') === 'constraint') editing.controls.failure = 'constraint';
if (params.get('editFail') === 'unknown') editing.controls.failure = 'unknown';
if (params.has('editSlow')) editing.controls.delay = 650;
createRoot(root).render(<StrictMode><NeedleThemeProvider theme="light"><App connectionService={new ConnectionService(() => params.has('edit') ? editing.driver : appearanceMode ? {
  ...driver, inspect: async (database) => ({ ...await driver.inspect(database), database: database || 'test-home' }),
} : driver)} /></NeedleThemeProvider></StrictMode>);
