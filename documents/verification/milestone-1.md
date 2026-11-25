# Milestone 1 verification

Date: 2026-11-25. Local macOS environment: Node 24.22.1, npm 11.19.1, Google Chrome 158.0.8127.89. Exact package choices and the NVL preview-lifecycle workaround are recorded in [Architecture](../ARCHITECTURE.md).

## Implemented

Static React/TypeScript/Vite app with Needle components, tokens, fonts, and a real NVL canvas. Two initial nodes and one relationship have captions and direction. Nodes and relationships can be selected; canvas click clears selection. Node bodies move; canvas pans; buttons/wheel zoom; fit accepts the visible node IDs. Drawing previews and completed drops add in-memory demo entities only. Reset unmounts the old wrapper and restores the fixture. No database connection, credentials, query, or write is involved.

The user subsequently tested the playground, reported that it looks good, and requested milestone completion. Milestone 1 is accepted. Live server-target verification is assigned to milestone 2, where the connection functionality needed to perform it will be implemented.

## Automated checks

Run from the project root:

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:browser
```

- Strict type checking and lint pass; the unchanged supplied reference is excluded from lint because it is not application source.
- Four unit tests cover completion gating, duplicate delivery, cancellation/null/stale candidates, separation of preview IDs, and coordinate conversion.
- The real-browser suite runs five journeys at both device pixel ratios 1 and 2. It serves `dist/` through Vite's preview server; that server is a test/development tool only.
- Checks cover Needle rendering; NVL selection and captions; body drag; pan/zoom/fit; ghost styling; outgoing drops onto an existing node; intentional parallel edges; target creation after zoom/pan with correct position and no leftover preview IDs; Escape; release outside the canvas; drawing again after cancellation; self-loops; and reset/remount without duplicate completion.
- Browser screenshots are saved under ignored `test-results/`. Selected evidence is retained beside this record: [playground](playground.png), [empty-space ghost](ghost-empty.png), [existing-target ghost](ghost-existing.png).

The production output contains static HTML, CSS, JavaScript, fonts, and an NVL layout worker. The build reports a large-chunk advisory (about 1.34 MB JS / 349 KB gzip and 1.90 MB CSS / 190 KB gzip from the current NVL/Needle dependency baseline). No backend is produced. Bundle optimization is deferred until the first real graph workflow exists.

## Verification carried into later milestones

Neo4j 2025.06+/Cypher 25 is confirmed in official documentation only. Actual target versions and language availability remain an explicit unchecked subtask in milestone 2. Aura and self-managed connections, resolved databases, permissions, browser WebSocket/TLS behavior, and read/write semantics have not been tested. No target endpoint/credentials were supplied and Docker was not available locally. Real mutation tests later require an explicitly designated disposable database. Milestone 1 completion confirms the static foundation and NVL feasibility acceptance criteria; it does not establish live database compatibility.

Chrome at standard/high DPI is the tested browser configuration. Other browsers and force-directed/GPU layouts are not yet verified. Development Strict Mode is enabled; the production suite verifies explicit unmount/remount cleanup, rather than claiming to exercise development-only effect replay.
