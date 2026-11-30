# Milestone 3 verification

> Release update (2026-11-30): this file records the original implementation run. The user subsequently completed initial-release acceptance against Aura Free / Neo4j 2026.10. See [milestone 8](milestone-8.md) for current live/automated evidence, support limits and hosted-deployment status; the pending checklists below are historical.

Date: 2026-11-26. Node 24.22.1 / npm 11.19.1; Google Chrome on macOS at pixel ratios 1 and 2. Existing dependency pins were retained. This increment implements the custom query workflow and graph results. Milestone completion awaits the live checks below.

## Checks and evidence

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:browser
```

- Strict type checking and lint pass, with installed declarations checked. Generated `dist/` and `dist-browser-tests/` are excluded from lint; no source checks or type errors are suppressed.
- 57 unit/component tests pass. New coverage includes native node/relationship/path/nested extraction, kind/elementId deduplication, self-loops and parallel edges, native integer/date/point/list preservation by reference, bounded retention, parameter validation, exact text/directives/parameters, single dispatch, failed streams, hydration and safe refresh, stale query outcomes, final-summary consumption, and cleanup after success/failure.
- 28 real Chrome checks pass: the 18 previous connection/NVL checks plus 10 query journey checks. Query tests use the real application, Needle and NVL with a simulated driver in a separate test-only HTML entry. They cover result rendering, selection, syntax/partial-stream failures retaining the graph, scalar/empty/write summaries, unsafe parameters, unchanged directives, display caps, endpoint hydration and read-only retry, disconnect and late confirmed completion. Tests wait for NVL layout/fit completion before saving screenshots.
- The normal production build contains static HTML/CSS/JS/fonts and an NVL worker, with no test fixture entry. Browser tests build and serve ignored `dist-browser-tests/` separately. No mock result source is registered in the normal application.
- The existing large-bundle advisory remains: approximately 2.12 MB main JS / 522 KB gzip and 1.90 MB CSS / 191 KB gzip, plus fonts/worker/demo chunk. Entity budgets bound retained graph counts; a single large record or property can still consume substantial memory.

Screenshots from the explicitly labeled simulated-driver browser fixture:

- [Graph result](milestone-3-graph.png)
- [Failed query retaining the previous graph](milestone-3-query-error.png)
- [Explicit display cap](milestone-3-display-limit.png)

Layout follow-up (2026-11-26): at the user's request, query graphs now use NVL's `d3Force` CPU simulation with the Canvas renderer. Type check, lint, 57 unit/component tests, the production build, and all 10 query browser checks pass with this layout at both pixel ratios. Automatic fit, selection, error retention and query replacement remain verified. The screenshots above have been refreshed; the browser readiness wait allows the force simulation time to settle.

Viewport follow-up (2026-11-26): automatic fitting is now limited to once per new query result and is skipped if the user has already zoomed, panned, dragged a node or used Fit graph. Repeated layout completion events no longer reset the camera. Fits use a non-animated transition, and unmount cancels a queued automatic fit. Type check, lint, 64 unit/component tests, production build and all 30 Chrome checks pass. Seven component regressions cover repeated completion, interaction before a queued fit, explicit fitting and cleanup. The two new browser checks verify button/wheel zoom, actual canvas pan and node-body drag, stable zoom over subsequent frames, and explicit fitting at pixel ratios 1/2 using the simulated-driver fixture. Live database acceptance is unchanged.

## Result semantics

Custom text is sent unchanged via auto-commit on a WRITE-routed session, with driver/session retries disabled. Asynchronous iteration consumes every record and the final summary. Graph state is replaced only after success; no partly streamed graph is exposed. Returned native property values are preserved, while non-graph results have success notices rather than result viewers. Failed queries keep the previous graph and the editor contents.

Missing endpoints are loaded through parameterized READ-routed queries in the same connection/database and bookmark context. Failure to hydrate does not turn a successful write into a failed query. Pending relationships are hidden until their full endpoints are available; Refresh endpoints only retries those reads. A session-close error after a confirmed summary also preserves success with a notice.

Disconnect/reconnect invalidates the graph scope. An interrupted query's write outcome is marked uncertain until a final summary confirms completion. A late confirmed summary updates only a source/counter notice, never the new workspace's entities. No arbitrary query is automatically repeated.

## Pending live acceptance

No Neo4j test endpoint/credentials or designated disposable database were supplied for this increment. No live query or write checks were performed. The simulated browser driver and mocked adapter tests do not prove server-side behavior, routed read-after-write hydration, actual exactly-once effects, authorization, or auto-commit statements with their own transaction requirements. Keep milestone 3 unchecked until these are verified.

For reads, connect normally and try these statements one at a time:

| Case | Statement | Expected |
| --- | --- | --- |
| Node | `MATCH (n) RETURN n LIMIT 5` | Full returned nodes render, if any exist. |
| Scalar | `RETURN 42 AS answer` | Success and “This result cannot be shown as a graph.” |
| Empty | `MATCH (n) WHERE false RETURN n` | Success, no records, empty graph. |
| Native non-graph value | `RETURN datetime() AS value` | Success, no fabricated graph nodes. |
| Syntax error after a graph | `MATCH (n RETURN n` | Error/code; previous successful graph remains usable. |

Test writes **only in a disposable or explicitly designated test database**. Set an optional JSON parameter map with a unique `batch` string, such as `{"batch":"m3-manual-unique"}`, and run this once:

```cypher
CREATE (a:Milestone3Fixture {name: 'M3 Alice', batch: $batch}),
       (b:Milestone3Fixture {name: 'M3 Bob', batch: $batch}),
       (a)-[r:M3_LINK]->(b)
RETURN a, r, b
```

Then verify:

1. Two nodes/one directed relationship render; available update counts match. A separate read for that unique batch confirms two nodes and one relationship, establishing the effect of one Run action.
2. `MATCH (:Milestone3Fixture {batch:$batch})-[r:M3_LINK]->() RETURN r` hydrates both endpoints. Verify this on a routed target as well as a direct connection.
3. `MATCH p=(:Milestone3Fixture {batch:$batch})-[:M3_LINK]->() RETURN p` renders the path. Return `{nested:[p,{items:nodes(p)}],flag:false}` instead of `p` to check nested extraction and the mixed-result notice.
4. A write without returned graph, for example `MATCH (n:Milestone3Fixture {batch:$batch}) SET n.checked=true`, succeeds, shows update counts, and clears the graph. Verify the persisted property separately.
5. A statement with an explicit supported language directive executes as entered. If testing administration or `CALL { ... } IN TRANSACTIONS`, use appropriate permissions and disposable infrastructure; record the exact server/statement and result.
6. Set the displayed node cap to 1 and rerun a **read** of the fixture. The view is explicitly incomplete. Raise the cap and rerun that read to show both nodes. Do not repeat the creation statement to expand its display.
7. Enter an unsafe integer parameter, such as `{"n":9007199254740993}`, and confirm validation blocks submission. A large signed-64-bit integer/date/point/list stored in a returned node must not prevent graph rendering; native retention is also covered by unit tests. Full property inspection arrives in milestone 4.
8. Disconnect during a pending read. The workspace clears and late data cannot repopulate it. Any interrupted write requires checking the test database before a manual retry. Use the disposable environment's teardown after verification.

Record non-secret live evidence here:

| Environment/server version | Browser/origin | Read/result cases | Write counts/persistence | Routed hydration / transaction-specific statements | Result |
| --- | --- | --- | --- | --- | --- |
| Pending | Pending | Pending | Pending | Pending | Pending live acceptance |
