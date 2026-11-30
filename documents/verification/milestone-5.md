# Milestone 5 verification

> Release update (2026-11-30): this file records the original implementation run. The user subsequently completed initial-release acceptance against Aura Free / Neo4j 2026.10. See [milestone 8](milestone-8.md) for current live/automated evidence, support limits and hosted-deployment status; the pending checklists below are historical.

Date: 2026-11-27. Existing pinned React 19.3.1, Needle React 5.7.0 / base 5.4.3, NVL 2.1.0 and Neo4j driver 6.3.2 retained. Installed peer metadata/public declarations and the official transaction/CREATE documentation were rechecked. This increment implements immediate visual node/relationship creation. Live database acceptance remains pending.

## Automated checks

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:browser
```

- Strict type check, lint and all 94 unit/component tests pass. Fourteen new tests verify one fixed auto-commit statement per creation, parameterized canonical IDs, existing/new/self-loop endpoints, untouched native endpoint properties, final-summary ownership, duplicate-request serialization, pending-action guards, rejected/partial/not-found results, unknown and confirmed-but-malformed outcomes, read-only reconciliation and failed/missing verification, manual acknowledgement without retry, stale-query/connection outcomes, invalid endpoint/coordinate/budget preflight and confirmed-success cleanup errors. Existing DrawingGate tests also cover duplicate/null/cancelled/mismatched callbacks and exclusion of preview IDs.
- All 54 Chrome checks pass at device pixel ratios 1 and 2. Sixteen new checks use the real App/Needle/NVL under Strict Mode with an isolated simulated driver. They validate canvas creation/selection/empty labels and properties, placement after zoom/pan, retention of manually moved positions after another creation, body drag without writes, repeated outgoing relationships and self-loops, dim previews, new-target placement after zoom, pending-save state, exact canonical dispatch parameters, Escape/outside/blur/disconnect cancellation, rejection without a displayed orphan, read-only uncertain-save confirmation, manual verification when IDs are missing, and disconnect followed by a late confirmed commit. Creation checks also assert no uncaught browser errors.
- Existing query/exploration/connection/drawing journeys pass. An added force-spacing assertion confirms expanded neighbors occupy distinct positions while existing nodes/zoom stay fixed. New neighbors get a fresh public `d3Force` layout run before anchoring; drawing stays disabled while they settle. Escape cancels drawing without suppressing menu close. Preview cleanup tolerates React replacing its imperative wrapper handle, while lifecycle checks prevent cleanup against an unmounted instance.
- Production output stays static and excludes the simulated-driver fixture. No dependencies or application server were added. The existing bundle advisory remains (approximately 2.18 MB main JS / 539 KB gzip plus CSS, fonts, worker and the isolated demo chunk).
- No live database writes were performed. Unit/browser fixtures simulate server responses and commit failures; they cannot prove server-side rollback or actual persisted effects.

Screenshots from the explicitly labeled simulated-driver browser fixture:

- [Dim ghost node and outgoing arrow](milestone-5-ghost.png)
- [Confirmed new target and relationship](milestone-5-created.png)

## Operation and failure semantics

Every creation uses one fixed Cypher statement on a WRITE-routed auto-commit session with existing retry disabling retained:

| Action | Statement behavior |
| --- | --- |
| Canvas node | `CREATE (n) RETURN n`; unlabeled and empty, selected and placed at the chosen view coordinate. |
| Existing target | Match both elementIds, then `CREATE (source)-[r:UNNAMED]->(target)`; return full source/target/relationship. |
| New target | Match source elementId, then create the empty target and outgoing `UNNAMED` edge in the same statement/transaction; return all entities. |

There is no `MERGE`, tracking property, generated preview ID, identifier interpolation or application `id` lookup in these commands. A missing match is an error. Full native values are retained. Canvas creation selects the node; relationship gestures select the relationship. A preflight display-capacity check prevents committing data that cannot be shown within the current budget. Existing entities stay visible while saving. Previews are removed on drop and no candidate enters committed state until final confirmation. Creation status overlays the canvas, preserving drop geometry. Saved view positions are memory-only; new-node coordinates seed initial placement once. The live-force follow-up releases nodes to subsequent physical movement and never replays old seeds during later renders. Queries reset view positions along with their graph replacement.

Only one save/verification runs at once. Duplicate gesture completion is gated, and custom queries, endpoint refreshes, exploration, dismissal and creation are blocked during a pending mutation. Camera/selection/disconnect remain usable. A connection change clears the graph and reports the original source/outcome; a late success cannot populate a different workspace.

Neo4j client errors/not-found are rejected outcomes. Unknown transport errors are treated conservatively as uncertain. A valid final summary followed by a session-close failure remains successful. A confirmed statement with malformed/unavailable entities is marked committed and requiring verification. Neither failure path triggers a new creation automatically.

If canonical identifiers were received, **Check saved entities** reads only those IDs and full relationship endpoints. Positive confirmation merges only into the original graph generation. If a later query has replaced the graph, it stays intact. Missing entities, replica lag or failed verification do not prove rollback, so creation stays paused. If IDs are absent or the read is inconclusive, the user must verify with a safe database read before **I checked the database** clears the notice. That acknowledgement never issues a write. A lost acknowledgement with no IDs cannot be automatically reconciled without persisting an operation marker, which would violate the initial empty-property contract. Disconnect notices therefore retain source/outcome guidance rather than inferring rollback.

## Live-force placement follow-up (2026-11-27)

The user requested live physical interaction rather than settlement anchors. Creation coordinates now seed the new node once; they do not permanently pin it or hold its final position. The initial 2026-11-27 policy released dragged nodes at mouse-up; the [2026-11-30 correction](milestone-4.md#manual-pins-and-unpin-2026-11-30) retains manual drag pins until Unpin. Drawing previews temporarily pause force movement, then cleanup resumes it on drop/cancel while retaining manual pins. This supersedes the original milestone’s fixed-position/anchoring checks above; placement remains verified at the initial seed and later force movement is expected for untouched nodes. The full 86-check browser suite and targeted normal/Retina initial-placement checks passed the 2026-11-27 policy, along with 140 unit/component tests, type check, lint and build. See [live-force evidence](milestone-4.md#live-force-layout-follow-up-2026-11-27). Creation transaction semantics and pending live database acceptance are unchanged.

## Drawing hover cue (2026-11-27)

Hovering in NVL's actual relationship-drawing margin now shows an accent ring around the source node. The cue uses `onHoverNodeMargin`, not a separate approximation of the hit region. A single DOM overlay with `pointer-events: none` follows public client coordinates and scale while hovered. No native node, position, force or camera updates are issued by the cue. The animation frame is cancelled when hidden or unmounted.

Normal and Retina Chrome checks verify that body hover has no ring, margin hover shows a centered circle, returning to the body clears it, zoom changes its diameter, pointer exit/blur clear it, and actual edge dragging hides it while cancellation issues no writes. A component check verifies that creation locks clear the ring and unlocking waits for fresh hover. Both screenshot densities were visually inspected. [Hover ring screenshot](milestone-5-hover-ring.png) uses the isolated simulated-driver fixture.

Type check, lint, 141 unit/component tests and production build pass. The full Chrome regression run passed 87/88 checks; its sole failure sampled a newly created node before force settlement and then dragged from a stale screen coordinate. The test now waits for settlement before grabbing the node. All eight targeted checks (hover and creation drag, repeated twice at both pixel densities) then passed. The broader run also verified live neighbor movement, relationship reflow, drawing, editing and camera preservation. Database operation semantics are unchanged; this UI follow-up requires no live database writes.

## Pending live acceptance

No designated disposable Neo4j instance or credentials were supplied. The generated creation statements, actual counts/direction/empty values, preservation of endpoints, atomic rollback/no-orphan behavior and routed reconciliation after an uncertain commit remain unverified against Neo4j. Keep the overall milestone unchecked. Enter credentials only in the normal app connection dialog.

Use a disposable or explicitly designated test database, since these checks create data. Start with two labeled fixture nodes, using a unique JSON `batch` parameter:

```cypher
CREATE (a:M5Fixture {name:'M5 Alice', batch:$batch}),
       (b:M5Fixture {name:'M5 Bob', batch:$batch})
RETURN a,b
```

Record their elementIds in a JSON parameter map, for example `{"seedIds":["<Alice elementId>","<Bob elementId>"]}`. This safe read restores just the two seed nodes between cases without repeating a write:

```cypher
MATCH (n) WHERE elementId(n) IN $seedIds RETURN n
```

1. Right-click empty canvas and create a node. It appears at that point, is selected and shows Unlabeled / No properties. Record its elementId, then verify using a read that returns the full node only if it is empty:

   ```cypher
   MATCH (n)
   WHERE elementId(n)=$createdNodeId AND labels(n)=[] AND keys(n)=[]
   RETURN n
   ```

   A displayed node confirms those predicates; no graph/empty success means they did not match. Repeat initial placement after pan/zoom, move a created node, then create another. The manually moved node must remain pinned at its release position, while untouched nodes remain free. Use Unpin to release it; subsequent renders must not snap it back to an old seed coordinate.

2. Restore the seed graph. Drag from Alice's edge to Bob, record the new relationship elementId, and verify the exact endpoints, type, direction and empty properties with a read:

   ```cypher
   MATCH (a)-[r:UNNAMED]->(b)
   WHERE elementId(r)=$relationshipId AND elementId(a)=$sourceId
     AND elementId(b)=$targetId AND keys(r)=[]
   RETURN a,r,b
   ```

   Confirm only one edge was persisted for one gesture and that both fixture nodes' labels/properties remain unchanged. Perform a second intentional gesture for a parallel edge, then a self-loop. Read back each recorded ID and verify distinct relationships/endpoints; do not rely solely on local canvas counts.

3. Restore the seeds and drop from Alice's edge onto empty space. Record the selected edge ID and its target ID from the inspector. Verify both the edge and target in one read:

   ```cypher
   MATCH (a)-[r:UNNAMED]->(b)
   WHERE elementId(r)=$relationshipId AND elementId(a)=$sourceId
     AND elementId(b)=$targetId AND labels(b)=[] AND keys(b)=[] AND keys(r)=[]
   RETURN a,r,b
   ```

   Check that one new node and one new edge persist, the source is preserved, and placement matches the drop point after zoom/pan. A repeated mouse-up must not add another edge.

4. With the server/edition's appropriate test permissions or a test constraint, reject creation. Prefer a relationship-creation rejection to exercise target-plus-edge rollback. For example, on an Enterprise-capable disposable database with no existing `UNNAMED` edges, a temporary relationship-property-existence constraint requiring a property on `UNNAMED` rejects the app's empty-property edge. Record unlabeled nodes before and after using `MATCH (n) WHERE labels(n)=[] RETURN n` with a sufficient display budget. A failed empty-space drop must leave no new target or relationship, preserve both seed nodes and remove all previews. Remove only the test constraint you created before continuing. Record the exact failure setup; fixtures do not prove this rollback.
5. Escape, release outside the canvas, or leave the browser window during an unfinished draw. Safe reads must show no new data. Drag node bodies without creating anything. Open and close node/canvas/relationship menus, including Escape, without accidentally starting creation.
6. On a disposable target, interrupt connectivity during a completed gesture. Confirm uncertain-outcome messaging and the lack of automatic retry. If IDs were received, restore access and use Check saved entities; it must issue reads only. A negative/failed read keeps creation paused. If identifiers were lost, inspect the database before acknowledging; do not repeat the gesture merely to find out whether it saved. Verify that a disconnect/new query cannot receive entities from the older operation.

Use the disposable environment's normal teardown. Do not identify/delete newly created empty nodes using a guessed numeric ID or unrelated application property. Record non-secret live evidence below:

| Server / edition / routing | Browser / origin | Node / existing / new-target / loop / parallel persistence | Rejection setup / no-orphan result | Uncertain outcome / reconciliation | Result |
| --- | --- | --- | --- | --- | --- |
| Pending | Pending | Pending | Pending | Pending | Pending live acceptance |
