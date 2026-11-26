import { useState } from 'react';
import { ReadOnlyTag } from '@neo4j-ndl/react/read-only-tag';
import { OutlinedButton } from '@neo4j-ndl/react/outlined-button';
import { GraphSpike } from '../features/graph/GraphSpike';

export default function DemoApp() {
  const [generation, setGeneration] = useState(0);
  return <div className="app">
    <header className="app-header">
      <div className="brand"><span className="brand-symbol" aria-hidden="true">◉</span><h1>Neo4j <span>Visual Editor</span></h1></div>
      <div className="header-actions"><ReadOnlyTag size="small" color="3">Local demo · no database connected</ReadOnlyTag>
        <OutlinedButton size="small" as="a" href="./">Return to editor</OutlinedButton></div>
    </header>
    <GraphSpike key={generation} onReset={() => setGeneration((value) => value + 1)} />
  </div>;
}
