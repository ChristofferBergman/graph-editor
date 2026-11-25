# Neo4j Visual Editor

A static React/TypeScript application using Neo4j Needle and NVL. This first increment is an **in-memory interaction spike**. It does not connect to a database or save graph data.

## Local setup

Use Node.js 22.12+ (Node 24 LTS recommended) and npm.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Drag a node's body to move it; drag its outer edge to draw an outgoing relationship. Drop on another node or empty canvas. Press Escape or release outside the canvas to cancel. Reset restores the two-node fixture.

## Checks

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:browser
```

Browser tests use an installed Google Chrome and start a local server serving the production build. Run `npm run build` first. `npm run preview` serves `dist/` for manual inspection. Deployment needs only the static files in `dist/`; no application server is required.

See [the roadmap](documents/ROADMAP.md) for verified progress and [the architecture](documents/ARCHITECTURE.md) for dependency/API decisions and server compatibility limitations. Database connectivity and editing arrive in later milestones.
