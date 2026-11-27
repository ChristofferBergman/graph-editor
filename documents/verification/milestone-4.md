# Milestone 4 verification

Date: 2026-11-26. Existing dependency pins retained: React 19.3.1, Needle React 5.7.0 / base 5.4.3, NVL 2.1.0 and Neo4j driver 6.3.2. Installed package peer metadata and public declarations were checked. This increment implements the catalog, read-only inspector, context actions, expansion, relationship reveal and view-only dismissal. Milestone completion awaits live acceptance below.

## Automated checks

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:browser
```

- Strict type check, lint and all 80 unit/component tests pass. Sixteen new tests cover metadata errors/independent refresh/full lists, overlapping refreshes and connection invalidation; exact native values and read-only inspector behavior; deterministic default label styling; generated query text/READ routing/parameters; incoming/outgoing edges, self-loops and parallel edges; lookahead/exclusion paging; complete-edge budget merges and higher-limit retry; dismissal with no database call; partial read failures and explicit retry; stale exploration after dismissal, a query or disconnect; and hostile label names passed as dynamic parameters.
- All 38 real Chrome checks pass at device pixel ratios 1 and 2. Eight new checks use the real App, Needle and NVL with a simulated driver, under the same React Strict Mode as the production app. They verify independent catalog error/refresh, exact label sampling and shared graph colors; exact integer/blank/false/date/list inspection; double-click expansion, paging and camera/node-position preservation; node/canvas reveal scope; correct right-click targeting; relationship endpoints; disabled future mutation entries; keyboard menu open/Escape/focus return; higher-limit retry; view-only node/edge dismissal; and a deliberately delayed expansion completing after dismissal.
- Normal production output remains static HTML/CSS/JS/fonts plus the NVL worker. Test fixtures are built only into ignored `dist-browser-tests/`. The existing large-bundle advisory remains (approximately 2.17 MB main JS / 536 KB gzip); there is no application server or dependency change.
- All new generated operations use READ routing. Only custom user statements retain the existing WRITE-routed auto-commit path; their text, parameters, final-summary consumption and retry behavior are unchanged. No live database writes were performed for this increment.

Screenshots from the explicitly labeled simulated-driver browser fixture:

- [Expanded force-layout graph with native property inspector](milestone-4-expanded.png)
- [Node context menu and read-only inspector](milestone-4-node-menu.png)

## Behavior and limits

Catalog procedures are `db.labels()` and `db.relationshipTypes()` with independent loading/errors/refresh and no graph-budget truncation. They reflect the connected database's metadata and permissions. Label clicks use `MATCH (n:$($label)) RETURN n LIMIT 25` under Cypher 25, passing the exact name as a parameter. Sample status identifies its source while leaving the custom editor untouched.

Each exploration read snapshots visible node/relationship IDs. Expand matches incident edges in either direction and returns full canonical endpoints; reveal requires both endpoints visible and optionally restricts incidence to one node. A deterministic order and native integer LIMIT of 26 yield a page of 25 new edges plus a lookahead. Load more excludes currently visible edges. Concurrent database changes can affect subsequent pages; this is not snapshot pagination. Deleted/changed data is not continuously synchronized.

Merges add a relationship and any missing endpoint nodes together within total graph budgets. Budget-blocked exploration remains explicitly incomplete and can be retried after raising limits. Reducing limits does not evict existing entities. Defaults are 1,000 nodes / 5,000 relationships; a successful query adopts its configured budget for exploration. Dismiss invalidates pending exploration and endpoint hydration that could otherwise restore hidden data. It removes only the targeted visible node/edge and incident visible edges as appropriate; no delete statement is issued. Later intentional queries/expansion may reveal dismissed data again.

Settled NVL nodes use public pinning flags to anchor subsequent layout updates; body dragging still works. New neighbors use the CPU force layout. Exploration preserves the camera; Fit graph is explicit. Context-menu creation/deletion entries are disabled for later milestones. Inspector properties stay read only; native values remain in canonical state. Strings are quoted for display, exact integers never pass through JavaScript number conversion, known temporal/spatial/list/byte values have formatters, and unknown native values are identified as unsupported and preserved.

## Pending live acceptance

No designated Neo4j test instance or credentials were supplied. Simulated-driver tests verify frontend behavior and operation contracts, but do not prove server parsing/planning, actual procedure permissions, dynamic-label matching, native Bolt value transport, or generated-query execution. Keep milestone 4 unchecked until these checks pass. Enter credentials only in the app's connection dialog.

Use Neo4j 2025.06+ / Cypher 25. Prefer a disposable database. To prepare a repeatable fixture, **only in a disposable or explicitly designated test database**, set a unique JSON parameter such as `{"batch":"m4-manual-unique"}` and run once:

```cypher
CREATE (a:M4Person {name:'M4 Alice', batch:$batch, exact:9223372036854775807,
                    blank:'', flag:false, zero:0, dateValue:date('2026-11-26'),
                    location:point({longitude:12.5, latitude:55.5}), numbers:[1,9223372036854775807]}),
       (b:M4Person {name:'M4 Bob', batch:$batch}),
       (c:M4Place {name:'M4 Carol', batch:$batch}),
       (outside:M4Hidden {name:'M4 Outside', batch:$batch}),
       (a)-[:M4_LINK {tag:'out'}]->(b),
       (b)-[:M4_LINK {tag:'in'}]->(a),
       (a)-[:M4_LINK {tag:'parallel'}]->(b),
       (a)-[:M4_LINK {tag:'self'}]->(a),
       (b)-[:M4_LINK {tag:'unrelated'}]->(c),
       (b)-[:M4_LINK {tag:'outside'}]->(outside)
WITH a,b,c
UNWIND range(1,27) AS index
CREATE (leaf:M4Leaf {name:'M4 Leaf ' + toString(index), batch:$batch}),
       (a)-[:M4_LINK]->(leaf)
RETURN DISTINCT a,b,c
```

The write returns three nodes and no relationships. Keep that initial graph for the reveal checks; use a read to restore it as needed:

```cypher
MATCH (n) WHERE n.batch=$batch AND (n:M4Person OR n:M4Place) RETURN n
```

1. Refresh each catalog section; confirm actual database labels/types and stable colors. Test a restricted account where one procedure fails, if available; the other section and custom queries remain usable. Click a label and confirm at most 25 nodes of that exact label, including a non-ASCII/backtick-containing name if the test database has one. The editor text stays intact and sample status names its source.
2. Select Alice and inspect labels, elementId, exact integer, blank string, false, zero, date, point and list. Compare values to the server. No edits or database changes should occur from selection.
3. On the initial three-node graph, Alice's **Show all relationships** reveals four edges: outgoing, incoming, parallel and self-loop. Carol stays visible without an Alice–Carol edge. Canvas **Show all relationships** adds only the Bob→Carol edge, for five total. No hidden node/leaf is introduced by either reveal scope. Check relationship inspector type, endpoints and direction.
4. Restore the initial graph, then double-click Alice. The first page adds 25 incident edges and reports more. Load more reaches all 31 incident edges without duplicates, preserving their directions, including the self-loop and parallel edges. Existing positions and camera remain stable. Repeat Expand after completion; no duplicate entities should appear. Use Fit graph to see all neighbors.
5. Set low exploration limits, expand and confirm an explicit incomplete-view notice with no dangling relationship. Raise/apply limits and load more. Try invalid/zero limits and confirm correction clears the validation error without changing the graph.
6. Dismiss one relationship: endpoints remain. Dismiss Alice: visible incident edges disappear and neighbors remain. Rerun the safe fixture **read**, then reveal/expand; dismissed data still exists. Use a throttled connection to dismiss while expansion is pending; the late read must not restore hidden data. Starting a new query or disconnecting during an expansion must likewise discard the old result.
7. Right-click a different node from the current selection and check that its menu/inspector/actions target that node. Open canvas/node/relationship menus, close with Escape, and test Shift+F10 on the focused graph. Create/Delete remain unavailable in this milestone.

Use the disposable environment's normal teardown after testing. Record non-secret evidence here:

| Server / database type | Browser / app origin | Catalog and label sample | Expansion / reveal / budgets | Native values / Dismiss / stale reads | Result |
| --- | --- | --- | --- | --- | --- |
| Pending | Pending | Pending | Pending | Pending | Pending live acceptance |
