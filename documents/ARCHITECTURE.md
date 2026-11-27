# Architecture

## Constraints and starting decisions

Ship a React/TypeScript single-page app as static assets. Use Vite as the initial build tool, npm with a committed lockfile, Needle for UI, NVL for visualization, and the official Neo4j JavaScript driver for database access. Node.js is a development/build dependency, not a deployed backend.

**Compatibility assumption to verify in milestone 2:** target Neo4j 2025.06+ and Aura, using Cypher 25 for application-generated operations. The user did not specify a minimum server version; this is a starting engineering choice, not a confirmed requirement. Verify actual target versions and language availability alongside connection implementation, and document the tested server/driver matrix before release. If an older server is needed, add a deliberate compatible query strategy rather than claiming support based only on driver connectivity. Custom Cypher always retains the user's exact text and chosen language.

Select mutually compatible package versions after inspecting metadata and installed declarations. In particular, inspect React peer dependencies and keep NVL packages aligned. The reference example does not establish a package version. Do not copy version numbers from its source or assume private imports exist on npm.

### Milestone 1 dependency baseline (2026-11-25)

The static Vite application now uses the following exact direct versions, with the full dependency graph pinned in `package-lock.json`:

| Package | Version | Compatibility evidence |
| --- | --- | --- |
| `react`, `react-dom` | 19.3.1 | Needle 5.7.0 requires React/DOM >=19; NVL 2.1.0 accepts React/DOM 18 or 19. |
| `@neo4j-ndl/react` | 5.7.0 | Public subpath imports for theme, buttons, and read-only tags; installed declarations and real Chrome rendering verified. |
| `@neo4j-ndl/base` | 5.4.3 | Satisfies Needle's `^5.4.3` peer; supplies the prebuilt stylesheet, local fonts, and JS design tokens. |
| `@tanstack/react-table` | 8.21.3 | Required Needle peer only; no table result viewer is implemented. |
| `@neo4j-nvl/base`, `@neo4j-nvl/react`, `@neo4j-nvl/interaction-handlers` | 2.1.0 | Aligned versions; public wrapper props and base methods compile without type assertions or declaration-check suppression. |
| `neo4j-driver` | 6.3.2 | Official 6.x driver supports 2025.x/2026.x servers. Installed and pinned; no connection or database operation is implemented in this spike. |
| Vite / React plugin | 8.3.8 / 6.3.0 | Plugin requires Vite 8; tested using Node 24.22.1 and npm 11.19.1. Project requires Node >=22.12. |
| TypeScript / typescript-eslint / ESLint | 6.0.3 / 8.74.0 / 10.15.0 | Parser supports TypeScript <6.1; TypeScript 7 is deliberately excluded. Strict checking includes dependency declarations. |
| `tailwindcss` | 3.4.19 | Development type dependency needed by Needle base's exported `Config`/`safelist` declarations; no Tailwind build pipeline is needed. |
| Vitest / Playwright | 5.1.2 / 1.65.1 | Unit tests and real installed Chrome tests of the production build. |

Package metadata was checked with `npm view`; `npm ls --depth=0` reports a resolved peer graph. See the [Needle consumption guide](https://neo4j.design/40a8cff71/p/45b524-how-to-consume), [NVL React guide](https://neo4j.com/docs/nvl/current/react-wrappers/), and [driver compatibility documentation](https://neo4j.com/docs/javascript-manual/current/install/).

**Server verification status:** [Cypher 25 was introduced in Neo4j 2025.06](https://neo4j.com/docs/cypher-manual/current/queries/select-version/), supporting the proposed baseline. The roadmap marks milestone 2 complete; its verification record still has pending environment/version rows. No new live server evidence was available to the agent during milestone 3. Record exact tested environments before advertising a verified server support matrix.

### Milestone 2 connection decisions (2026-11-26)

`ConnectionService` owns the active driver through a small `DriverConnection` interface; the real adapter in `src/neo4j/driverConnection.ts` uses the installed driver's public APIs. React components receive sanitized connection snapshots and dispatch connect/disconnect intent. A successful connection requires `verifyConnectivity`, followed by `CYPHER 25 RETURN 1 AS connected` in a read-routed session. `summary.database.name` resolves the actual database, including when the form's database is blank, and `summary.server.agent` supplies the reported version. A missing resolved database or unsupported Cypher 25 fails clearly rather than claiming readiness. This establishes an explicit 2025.06+/Cypher 25 gate without changing future custom Cypher text.

The adapter closes every session in `finally` and uses one bookmark manager per driver. Both `maxTransactionRetryTime: 0` and `disableAutoCommitRetries: true` are explicit; the latter is required because driver 6.3.2 otherwise permits a one-shot retry of some auto-commit errors. TLS settings follow the supplied URL; no encryption or trust override is added. Driver telemetry and logging are disabled; user-facing errors contain a redacted message/code and connection guidance, with no raw error cause retained.

Every valid connection submission and disconnect advances a connection generation and clears the workspace's maps and selection before rendering its new scope. Previous and pending drivers are closed on replacement, failure, cancellation, pagehide, or unmount. Late connection successes/errors cannot change the current snapshot. `withReadSession` binds future reads to a resolved database and rejects stale success/error responses; it is deliberately read-only in purpose. Future mutation operations need their own commit reconciliation and must not treat a stale-view signal as rollback. Workspace generations provide a separate boundary for query replacements within a connection.

The password stays in the masked login form during verification and in the active driver's in-memory authentication token; the service snapshot never contains it. The form clears on verification failure or unmount. Reconnect starts with a blank password, subject to password-manager autofill. A follow-up on 2026-11-27 adds URL/database preferences and browser-managed password saving as described below. Closing a reconnect dialog before submission preserves the active connection. Milestone 6 adds dirty-draft protection before connection changes.

At milestone 2 the main page contained one catalog, query input, empty NVL canvas, and inspector/appearance panel. Milestone 3 enables query execution and graph results; metadata awaits milestone 4, and connected creation gestures await milestone 5. The original in-memory gesture fixture is preserved separately at `?demo`, with no access to a database driver or committed entity maps. It is lazy-loaded and is not an additional database workspace.

Runtime dependency pins are unchanged from milestone 1. Component tests add exact development versions of `@testing-library/react` 16.3.3, `@testing-library/dom` 10.4.2, `@testing-library/user-event` 14.6.13, and `jsdom` 27.4.0. The latter preserves the Node 22.12+ development baseline. Successful connection/lifecycle component tests inject fake driver handles; real Chrome verifies the production shell and actual browser-driver failure/cancellation paths. These checks do not establish live server support. The user will perform the pending live Aura/self-managed tests; see [the verification record](verification/milestone-2.md).

### Connection preference follow-up (2026-11-27)

`connectionPreferences` uses the versioned local-storage key `neo4j-visual-editor.connection.v1`, containing only `{version:1,url,database}`. `ConnectionService` loads a validated target at construction and saves it on each valid Connect submission, including attempts that later fail/cancel. A blank database stays blank rather than becoming the resolved home database. There is no automatic connection, username/auth persistence, recent-connection list or graph serialization. An allowlist prevents accidental serialization of a full connection input. URL validation rejects embedded credentials and invalid schemes/paths before read or write; corrupt/version-mismatched/unavailable storage falls back without breaking connection. Unsubmitted form edits are not saved.

The Needle login form has stable field names/IDs, `autocomplete="on"`, `autocomplete="username"` and `autocomplete="current-password"`. Submission reads FormData so password-manager DOM autofill works even without React change events. Credential fields remain read only while verification is pending; the form stays intact until success closes it or failure clears the password. After `ConnectionService.connect` confirms the current scope, `passwordManager` feature-detects secure-context `PasswordCredential` and `navigator.credentials.store`, offering the exact verified username/password to browser-controlled storage. Unsupported/disabled/declined requests are ignored without changing the connection. The small optional constructor declaration covers the public API missing from TypeScript’s DOM library; the actual Chrome constructor is browser-tested. No hidden login request, proxy, URL credential, app-side vault or automatic credential retrieval is introduced.

Browser policy/settings decide whether a prompt appears or saved values are filled; normal form hints are the fallback for password managers without this API. Entries are scoped to the editor origin, not individual Bolt URLs/databases, so the user may need to choose the right account when switching targets. Test storage calls are intercepted to avoid saving fixture passwords in the real browser vault. Actual native save/update UI and third-party password-manager behavior remain manual checks in [the preference verification record](verification/connection-preferences.md). This explicit user-requested browser-vault integration is distinct from prohibited credential persistence in app-managed local/session storage.

### Milestone 3 query decisions (2026-11-26)

The installed dependency pins are unchanged. Public driver 6.3.2 declarations and the official [async iteration](https://neo4j.com/docs/javascript-manual/current/query-async/) and [auto-commit transaction](https://neo4j.com/docs/javascript-manual/current/transactions/) documentation were checked. `DriverConnection.stream` calls `session.run(text, parameters)` once, consumes the async iterator with `fetchSize: 250`, and then awaits `result.summary()`. It never awaits the result as an eager record array. Custom statements use WRITE routing so they can include writes; there is no query-intent regex, managed transaction wrapper, language prefix, limit injection, or automatic retry. Server authorization still controls which statements are permitted. Endpoint reads use READ routing and the same per-driver bookmark manager after the custom statement has completed.

`GraphExtractor` walks nodes, relationships, paths, lists, and plain maps with public driver type guards. Native value objects are atomic; entity property objects retain their original native values. Separate maps deduplicate by kind and `elementId`. Node and relationship caps bound retained entity counts; an individual returned property/record can still be large. All records and the final summary are consumed even when capped. Duplicate entity snapshots update already-retained entries. Full endpoint nodes are fetched by parameterized element IDs in batches of 250, reserving space within the node cap first. Undrawable relationships remain in a bounded, non-rendered pending map for **Refresh endpoints**, which only repeats generated reads. Neither ghost IDs nor fabricated endpoint properties enter database operations.

`QueryWorkspace` owns query lifecycle and committed graph state outside React. It applies a graph only after the custom statement's summary and any endpoint hydration attempts. Query/partial-stream failures preserve the last successful graph. Scalar, empty, and write-only successes replace it with an empty graph and the appropriate notice/counters. Endpoint failures preserve confirmed query success and offer read-only refresh. A session cleanup failure after a confirmed summary also remains a success with a notice. Workspace request generations and connection scopes discard stale graphs. A connection change while a query is pending reports an uncertain outcome; a late confirmed summary updates that notice with its source and counters, without repopulating graph entities.

JSON parameter validation accepts an object of ordinary values and rejects non-finite numbers or integers outside JavaScript's safe range before submission. Larger exact integers can be entered as Cypher literals. Returned native integer values are never converted through this parameter parser. The query editor keeps its text and parameters in memory only and serializes Run/refresh actions; milestone 6 adds inspector draft guards.

The NVL adapter uses namespaced visual IDs, the Canvas renderer, and NVL's CPU-based `d3Force` layout so connected results settle into a force-directed arrangement without GPU requirements. This replaces the initial grid layout at the user's request. Captions use a string `name` for labeled nodes, otherwise a deterministic label fallback; unlabeled nodes remain neutral and captioned Unlabeled. Canonical properties remain separate from visual data. Selection, pan, zoom, node drag and fit work. Each new query result may fit automatically once after layout, unless the user has already zoomed, panned, dragged a node or clicked Fit graph. Later layout completions preserve the viewport. Fits apply without a zoom animation that could compete with the next gesture; pending automatic fits are cancelled on unmount. Layout completion marks the canvas ready even when automatic fitting is skipped. Generated visual mutation gestures remain disabled. Full catalog/inspector/style behavior is still assigned to later milestones.

`npm run test:browser` builds an additional test-only HTML entry into `dist-browser-tests/`. It injects a simulated driver into the real App to exercise query journeys and NVL in Chrome. The normal static `dist/` build has no such entry or fake results. Unit tests separately verify the actual driver adapter's iteration, statement text, routing, summary consumption, cleanup, and retry configuration. These automated tests establish client behavior; live reads, persisted writes/exactly-once effects, routed hydration and transaction-management statements remain acceptance checks in [the milestone 3 record](verification/milestone-3.md).

### Milestone 4 catalog and exploration decisions (2026-11-26)

Dependency pins are unchanged; installed React/Needle/NVL peer metadata and public declarations were rechecked. `Catalog` owns independent label/type loading, errors and refresh tokens outside React. It reads the complete `db.labels()` / `db.relationshipTypes()` metadata using READ routing and discards results after a connection change or a newer refresh. Metadata is not restricted by graph budgets. Label sampling uses `CYPHER 25 MATCH (n:$($label)) RETURN n LIMIT 25`: the exact name is a dynamic parameter, with no identifier interpolation or escaping required. The [official dynamic MATCH syntax](https://neo4j.com/docs/cypher-manual/current/clauses/match/#dynamic-match) and [procedure outputs](https://neo4j.com/docs/operations-manual/current/procedures/built-in-procedures/) were checked. Generated samples reuse query result handling with READ routing and a distinct source notice; custom query text/parameters remain unchanged in the editor.

`explorationOperations` generates only reads. Expand binds a source by `elementId`, matches direct relationships without a direction restriction, and returns distinct relationships with their full directed endpoint entities. Reveal uses a single directed pattern, requires both endpoints in a visible-ID snapshot, and optionally restricts incidence to the selected node. Both exclude already visible relationship IDs. Expand orders by `elementId(r)` within this graph's lifetime and requests 26 rows using a native integer parameter; the first 25 plus a lookahead drive Load more. This is continuation over a changing database, not snapshot pagination or persistent identity. The 2026-11-27 follow-up removes Reveal's original paging: its query has no LIMIT/sort, its streamed collector has no entity cap, and it returns every matching missing edge in one operation.

`QueryWorkspace` owns merging, selection and Dismiss. `mergeExploration` checks the operation's scope again and adds each new edge and its missing endpoints together. Expand enforces total display budgets; Reveal bypasses them and can only add edges whose endpoints are already visible. It never adds outside nodes during reveal or changes database data. Expansion/creation limits start at 1,000 nodes / 5,000 relationships and use a successful query's configured budget thereafter; explicit exploration settings can raise them before another expansion or creation. Reveal does not require adjusting them. Lowering limits does not evict current entities. Failed/partly streamed exploration preserves the graph and offers an explicit retry. A separate exploration token plus the workspace/connection generations discards old reads after a query starts, dismissal, unmount or connection change. Dismiss removes a node with its visible incident edges, or just one relationship, clears invalid selection, and also removes incident pending endpoint-hydration entries. Later intentional exploration/query actions may reveal dismissed data again.

The NVL adapter keeps its instance/camera across exploration merges and dismissals. The live-force follow-up removes settlement pinning: existing nodes remain free, and newly revealed edges/neighbors reheat the simulation from current positions. Drag pins are temporary and released at mouse-up. New query results still initialize a fresh force layout. Automatic fitting remains at most once per new result and respects prior user zoom/pan/drag; exploration never auto-fits. Needle's public Menu component supplies context-menu focus/keyboard behavior at a pointer anchor. Right-click selects its target; Shift+F10 opens actions for the current selection or canvas. Milestones 5/6 connect Create/Delete to generated mutations. The inspector formats native values for read-only presentation and never replaces canonical properties with formatted strings. Default multi-label styling is deterministic by label-name ordering; explicit appearance priority remains milestone 7.

Automated evidence and the outstanding live generated-query acceptance are recorded in [milestone 4 verification](verification/milestone-4.md). No new operation in this milestone writes to Neo4j.

### Milestone 5 creation decisions (2026-11-27)

Pinned dependencies and public NVL declarations are unchanged and were rechecked. `creationOperations` uses the existing retry-disabled `ConnectionService.runStatement` adapter. Each creation is exactly one fixed Cypher statement in one WRITE-routed auto-commit transaction, fully consumed through its final summary. Node creation is `CREATE (n) RETURN n`; existing endpoints are matched by parameterized element IDs before `CREATE (source)-[r:UNNAMED]->(target)`; a new target and its outgoing relationship are created in the same statement after matching the source. This follows the driver's [auto-commit transaction interface](https://neo4j.com/docs/javascript-manual/current/query-advanced/) and Cypher's [CREATE semantics](https://neo4j.com/docs/cypher-manual/current/clauses/create/). No managed transaction retries, `MERGE`, APOC, interpolated names, tracking properties or driver API extensions are introduced. Full source/target/relationship entities are returned. An empty matched result is a not-found failure; the graph is never fabricated from the gesture. Existing labels/properties are untouched, and every intentional gesture can create a parallel edge or self-loop.

`QueryWorkspace` owns the serialized creation lifecycle and canonical reconciliation. Query/endpoint refresh/exploration/Dismiss/additional creation are blocked during save or verification reads. A creation cancels older exploration responses; connection changes invalidate the creation's graph application while retaining source/outcome notices. Canonical maps and selection change only after a confirmed summary and response validation. A post-summary session cleanup failure remains successful. Before dispatch, endpoints must be visible canonical nodes, coordinates finite, and the total display budget must have room. Canvas creation selects its node; drawing selects its relationship. Native values remain intact. Successful relationship creation refreshes type metadata.

`useCreationDrawing` adapts the proven `DrawingGate`, public React mouse callbacks and ghost styling from the feasibility spike. Gate completion exports canonical endpoint IDs only; preview IDs never enter workspace state or Cypher. Drawing becomes available after initial layout readiness and does not require permanent node pins. An active preview temporarily pauses the CPU force layout; cleanup resumes it after removing transient entities. Preview cleanup captures exact non-canonical IDs and runs after NVL's event completes. A lifecycle token permits cleanup across React imperative-handle replacements while ignoring callbacks from an unmounted canvas. Escape, outside release, window blur, menus and disconnect cancel the gesture. Escape cancellation does not consume a context menu's own close event. Node-body dragging has separate ownership. The original supplied example and isolated demo remain unchanged.

Created node positions are view-only world coordinates keyed by canonical elementId in `WorkspaceState.positions`. They seed each newly added node once via public `setNodePositions(..., true)` after NVL has consumed the new entity; the adapter does not keep replaying a `positions` prop or turn positions into permanent pins. Drag bookkeeping records only the dragged canonical nodes. Later forces may move them, including after new neighbors or relationships arrive. Save notices overlay the canvas instead of resizing it. The adapter checks `isLayoutMoving()` before treating completion as settled. The graph’s capture handler owns context-menu Escape and restores focus independently of drawing cancellation.

Unknown transport/commit outcomes retain any returned canonical identifiers in memory and pause additional creation. **Check saved entities** performs a read by those IDs, validates endpoints/type, and applies a positively confirmed graph only to the original workspace generation. It never retries the creation, and missing/read-failed results never imply rollback. A successful verification after a later query retains the newer graph. If identifiers are missing or verification is inconclusive, the user must inspect the database before explicitly acknowledging the notice. A malformed response after a confirmed summary is described as committed with unavailable entities, not as rollback. Disconnect reports uncertain/late confirmed outcomes without inserting entities into another scope. No operation token/property is persisted, so unidentifiable outcomes require manual reconciliation; read replicas can also lag after a lost commit acknowledgement. These limitations are recorded in [milestone 5 verification](verification/milestone-5.md).

### Milestone 6 inspector decisions (2026-11-27)

`InspectorController` owns a separate subscribed draft, pending/error/uncertain state, dirty-navigation intent, and deletion confirmation. `QueryWorkspace` remains the canonical graph owner and supplies generation-scoped apply/remove boundaries. React displays Needle forms and dispatches intent; database access stays in `entityOperations` and the driver adapter. Edit opens a snapshot; Save/Cancel close it only on success/explicit discard. Dirty selection, query/label sample, endpoint refresh, Dismiss, Delete, connection and demo navigation use Save/Discard/Cancel. Browser reload/close uses `beforeunload` while dirty or pending. Drawing is disabled with an open draft. Mutations serialize with queries/creation; connection controls are disabled during inspector work, while external scope invalidation still rejects late graph application and reports the original commit outcome.

The shared primitive codec validates native signed integers through BigInt range checks before constructing driver integers, finite floats as JavaScript numbers, exact strings and booleans. It does not serialize canonical native values through JSON. Unsupported types are displayed read only and may be explicitly removed. Deltas contain changed values, removed keys, and label additions/removals; an unchanged unsupported value is never sent back. Existing keys are immutable in the form; remove/add changes the key.

Generated inspector saves/deletes use the installed driver’s public explicit `session.beginTransaction()` / `tx.commit()` / `tx.rollback()` interface in WRITE sessions, sharing the existing bookmark manager and retry settings. Bounded full-entity reads occur inside the save transaction. A missing entity or an observed change to touched properties/labels (or a relationship’s type/endpoints) rejects the save while retaining the draft. Unrelated current fields survive. There is no serializable collaboration/version promise across the final read/write race. Constraint/authorization errors retain the draft and code. An explicit reload discards the draft only after a successful accessible entity read; missing/failed reads keep it.

All entity IDs, names, keys and values are parameters in fixed `CYPHER 25` statements. Node saves use `SET n += $patch` plus dynamic property removals and dynamic label additions/removals in `FOREACH`. Relationship saves with an unchanged type retain the same entity. A type replacement creates one directed edge between the matched endpoints, copies untouched properties directly from the current relationship on the server, applies changed values, and deletes the old edge in the same transaction. Removed/changed keys are excluded from the initial copy to avoid transient constraint failures from values deliberately being replaced. Returned entities are validated before commit; a confirmed replacement updates the canonical map/selection and any queued same-edge action to the new `elementId`. Any rejected step rolls back. The app never changes all edges of a type.

Delete first checks existence, then uses `DETACH DELETE n` or `DELETE r`. The confirmation describes hidden incident relationships and retained neighbor/endpoint nodes. Only confirmed commits remove visible entities/incident edges/positions. Dismiss remains a local view action. Confirmed creation, save, verification and deletion publish a metadata revision, causing independent catalog refreshes. No entity IDs or drafts are persisted.

A work failure before commit requests rollback without retries. A server client-error rejection at commit is rejected; an unacknowledged commit is uncertain, pauses further inspector mutations/creation and retains the draft and any prepared replacement ID in memory. Read-only reload tries that candidate before the old relationship ID only within its original graph generation. Positive reads can reconcile; missing reads never prove rollback. Manual acknowledgement is required to unlock an uncertain outcome. Query-based verification remains available. A post-commit session-close failure is reported as confirmed success with a cleanup notice. See [milestone 6 verification](verification/milestone-6.md) for client evidence and pending live acceptance.

Public references rechecked: [explicit driver transactions](https://neo4j.com/docs/javascript-manual/current/transactions/), [dynamic SET](https://neo4j.com/docs/cypher-manual/current/clauses/set/), and [dynamic REMOVE](https://neo4j.com/docs/cypher-manual/current/clauses/remove/). Existing React/Needle/NVL/driver pins remain compatible and unchanged.

### Inspector interaction follow-up (2026-11-27)

`NamePicker` still uses Needle’s public Combobox API for case-insensitive prefix suggestions. A capture handler accepts the exact typed name on Enter when there is no ARIA active suggestion; highlighted options retain Needle’s selection behavior. It consumes Enter so selection does not submit the surrounding inspector form. Composition-confirmation and repeated key events do not accept a name or issue a write. Quick rename can also accept the selected option on Enter, including an unchanged type without a replacement.

The installed NVL interaction-handler declarations expose `onRelationshipDoubleClick`. `GraphCanvas` sends the canonical relationship ID to `QueryWorkspace.renameRelationshipType`, which checks visibility/pending state, protects dirty drafts, resolves replacement IDs and opens the existing inspector controller in type-only mode. A focused Needle dialog provides the same picker with the current name selected for replacement. Typed input stays in that draft, so browser leave-page protection and the explicit Save type button also see it. Enter saves through the existing transaction/delta/identity reconciliation path; Escape cancels. Only the type differs from its original snapshot. Pending/failed/uncertain states and reload/manual verification remain visible within the dialog; no second write implementation or new query was added. The dialog reserves space for suggestions above its action buttons.

`validateDraft` supplies both the patch builder’s validation and field-level key/value messages. Invalid values appear immediately through Needle TextInput errorText/ARIA associations. A failed Save focuses and scrolls the first invalid control into view, while an active dirty-navigation dialog keeps focus until dismissed. Unsupported properties remain read only/removable and are never converted for validation. Error correction/removal clears the relevant inline problem. The original supplied NVL example and dependency pins remain unchanged.

### Live force layout follow-up (2026-11-27)

The previous settlement anchors and repeated pinned creation positions prevented physical interaction. They have been removed. The installed NVL 2.1.0 DrawInteraction constructor also selects `free` layout even while idle. After child interaction effects, the adapter reasserts public `setLayout('d3Force')`; that is a no-op when d3 is already selected and does not restart the instance. Relationship additions/removals reach NVL’s existing force engine through the React wrapper and reheat it naturally. Ordinary selection/property renders do not reset world coordinates or fit the camera.

The built-in drag handler pins only dragged nodes while positioning them and passes `updateLayout: true`, so neighbors remain affected during the drag. Mouse-up explicitly unpins the dragged IDs and calls public `setNodePositions` with `updateLayout: true` to wake a settled simulation. View-only saved coordinates never re-pin them on a later React render. New-node placements are applied once after insertion as initial seeds; physical movement can then carry the node away from its drop point. Existing world coordinates remain the starting state, rather than a constraint holding the graph fixed.

Drawing keeps its public NVL callbacks and ghost previews. On start, `pauseForce` stops the cached force simulation and selects free layout, preventing preview edges from pulling canonical nodes around. On drop/cancel, lifecycle-scoped microtask cleanup removes exact transient IDs before `resumeForce` reselects d3, releases canonical pins and reheats from the current positions. Idle drawing handlers remain installed during body drag so their constructor cannot interrupt the simulation at each drag transition. Force resumption preserves pan around the position API’s offscreen-recentering behavior and never invokes Fit. Automatic fitting stays at most once for initial query readiness and yields to any earlier camera or drag gesture.

Layout motion is reflected in a canvas data attribute for deterministic browser checks without a per-frame React state update. Live-force verification supersedes earlier assertions that settled nodes should remain fixed after exploration. The isolated demo/reference stays unchanged. See [the milestone 4 follow-up evidence](verification/milestone-4.md#live-force-layout-follow-up-2026-11-27).

## Application structure

Use the following boundaries; filenames can evolve without changing ownership:

| Area | Responsibility |
| --- | --- |
| `src/app/` | Application shell, provider composition, lifecycle, connection/workspace orchestration. |
| `src/features/connection/` | Connection dialog, status, reconnect/disconnect. |
| `src/features/query/` | Cypher input, parameter map, execution status, errors and summaries. |
| `src/features/catalog/` | Labels/types sidebar and metadata refresh. |
| `src/features/graph/` | NVL adapter, canvas controls, context menus, drawing controller. |
| `src/features/inspector/` | Selected entity, edit draft, autocomplete, property editors, deletion confirmation. |
| `src/features/appearance/` | Label colors, captions, priority and local preferences. |
| `src/neo4j/` | Driver ownership, sessions, generated operations, transactions, result extraction, typed values. |
| `src/state/` | Normalized graph and explicit workspace transitions. |
| `src/shared/` | Small shared utilities and Needle-based UI components. |
| `tests/` | Integration and browser tests plus disposable fixtures. |

React components dispatch intent. Application services execute database operations and return canonical entities or domain errors. A reducer or small store applies committed changes. NVL receives a derived visual projection; it is not the source of database state. Keep business logic testable without a canvas.

## Driver and connection lifecycle

One connection service owns one driver per active connection. Verify connectivity before marking the connection ready; resolve and consistently record the actual database used when the database field is blank. Every operation opens a session for that database and closes it in `finally`. Close the old driver on reconnect/disconnect and on application disposal. Retain causal bookmarks where needed so reads following writes see committed changes in a routed deployment.

The browser driver communicates over WebSockets. Respect URL schemes and TLS configuration; do not silently weaken encryption. Direct connection requires a browser-reachable advertised endpoint and an allowed WebSocket connection. An HTTPS deployment cannot promise connection to every insecure local endpoint: document browser mixed-content, certificate, local-network, and server configuration constraints. Local development over an appropriate origin remains supported. A proxy/backend is not an acceptable workaround within this architecture.

Keep app-managed auth in memory. Never embed credentials in source, build-time environment variables, URLs, logs, telemetry, or local/session storage. The user-requested password-manager integration may offer verified credentials to the browser’s own credential store; browser policy and user settings control persistence there. Neo4j authorization controls both reads and writes. Write-denied errors must leave exploration usable.

## Domain model and identity

Represent nodes and relationships separately. A node has `elementId`, labels, and native typed properties. A relationship has `elementId`, type, `startNodeElementId`, `endNodeElementId`, and native typed properties. Do not use deprecated numeric `identity`, `start`, or `end` fields.

Maintain independent maps by `elementId`, a selected entity reference that includes its kind, layout/position state, query status, metadata, and optional inspector draft. Entity IDs are scoped to the connection and database and are not durable business keys. Clear them when that scope changes. Keep NVL IDs namespaced by kind if needed; maintain an explicit mapping back to entity IDs.

Drawing previews have temporary IDs in a separate namespace and never enter the committed entity maps. Only a successful database response establishes a created entity's identity.

Deduplicate merges by entity kind and `elementId`; update properties and labels/type from canonical returned entities. Removing a visible node also removes its visible incident relationships. Removing a relationship never removes nodes. A relationship is rendered only when its endpoint representations exist.

## Query execution and extraction

Execute one arbitrary Cypher statement through an auto-commit session operation so statements with transaction-management requirements are not forced inside a managed transaction. Do not classify write intent using a regex, wrap user queries, retry them automatically, append limits, or force a language directive. Database-specific statements may still fail for permissions or server restrictions; surface the real error. Browser colon commands are not Cypher and are out of scope.

The optional parameter editor initially accepts a JSON object for ordinary values, with validation and a clear limitation for integers outside JavaScript's safe range and advanced driver-native types. Reject unsafe integer parameter input rather than rounding it. This limitation does not restrict entering literal values in user Cypher or precise integers in the property editor.

Consume records incrementally with backpressure and accumulate only the normalized graph that fits the configured display budget. Walk each record value using driver type guards: node, relationship, path, list, and plain map. Collect path nodes and relationships and recursively inspect list/map values. Treat temporal, point, vector, UUID, integer, and other native value objects as atomic, not plain maps. Track omitted non-graph leaf values separately from null/empty graph results. Consume the final summary to confirm success and obtain update counters; do not stop consuming merely because the display budget is full, since that could alter write completion.

For relationship-only results, batch-fetch missing endpoints by `elementId` for the graph being displayed. Never fabricate editable endpoint data. If endpoints cannot be hydrated, omit the undrawable relationship with a clear notice and a refresh path. Endpoint queries are scoped to the same connection/database and causal context.

On successful query completion, replace the graph and reset selection/draft appropriately. On error retain the previous graph, identifying it as the previous successful result. Do not present a partly streamed result as fully successful if execution later fails.

## Generated operation contracts

All generated reads and writes use parameterized element IDs and property values. Use supported dynamic labels/types/property access for names when available. The label-click operation must be equivalent to the required static label query, preserving its `LIMIT 25`. If static identifiers are used for performance or compatibility, centralize backtick escaping, including embedded backticks and Unicode escape hazards. Test hostile identifier input. Do not constrain valid names to an arbitrary ASCII identifier regex.

| Operation | Contract |
| --- | --- |
| Load catalog | Call `db.labels()` and `db.relationshipTypes()` on the selected database. Keep metadata errors separate from query errors. |
| Sample label | Match the exact selected label and return up to 25 nodes. Replace the graph. |
| Expand node | Bind source by `elementId`, traverse incoming/outgoing direct relationships, return source, neighbors and relationships; deduplicate self-loops and parallel edges correctly. |
| Reveal canvas relationships | Snapshot visible node IDs. Return relationships where both endpoints are in that set. Use one directed pattern to avoid double-counting. |
| Reveal selected node relationships | Bind selected ID and restrict the other endpoint to visible IDs, in both directions. Include self-loops. |
| Create empty node | Create one unlabeled node, return it, and place/select it using the saved canvas coordinate. |
| Connect existing nodes | Bind both endpoint IDs, create one directed `UNNAMED` relationship, return canonical entities. Do not `MERGE` away parallel relationships. |
| Connect to empty canvas | Bind source; create target plus `UNNAMED` relationship in one transaction. Return both. |
| Save node | Bind node; apply label additions/removals and property patch/removals atomically; return the updated node. |
| Save relationship | Bind relationship; apply property patch/removals and any type replacement atomically; return the resulting relationship. |
| Delete node | Bind the selected node by ID and perform `DETACH DELETE`. Remove its visible incident relationships after commit, preserving all neighboring nodes. |
| Delete relationship | Bind by ID and perform `DELETE`. Preserve endpoint nodes. |

For generated Expand operations, configure a default page of 25 new relationships and a configurable total graph budget, initially 1,000 nodes and 5,000 relationships. Fetch a lookahead item to detect truncation and provide “Load more” or a clear higher-limit retry. Both Show all relationships scopes are complete reads over a visible-node snapshot: no paging, LIMIT, ordering requirement or display cap applies. `GraphExtractor(null)` explicitly provides uncapped extraction only for this generated Reveal path; custom-query and mutation extraction retain their supplied budgets. Merge-time scope checks still reject outside endpoints and non-incident edges for node Reveal. Results apply only after the read completes successfully and its connection/workspace token remains current. Budgets apply to rendering, not to mutation scope. In particular, node deletion must detach hidden relationships too. Label/type metadata must not be silently truncated by the graph display budget.

Generated mutations use transactions with all related steps committed or rolled back together. Match failure is a not-found/stale-entity error, never a successful empty mutation. Never run a new creation attempt automatically after an uncertain commit. Database constraint and authorization failures propagate as understandable operation errors.

### Relationship type replacement

Treat Rename type as changing one selected relationship. For the portable baseline, implement this as an atomic create-copy-delete operation: read the relationship and endpoints, create a replacement with the requested type and the same direction/properties, apply explicit property edits, and delete the old relationship within one transaction. Return the replacement and replace the old graph/selection identity after commit. A no-op type change should not recreate it.

Preserve driver-native values when copying. Consider constraints on the destination type and uniqueness constraints that could make temporary duplication invalid; choose transaction ordering deliberately and roll back on any failure. Do not bypass constraints or claim success after a partial operation. Never rename all relationships sharing the old type. `elementId` may change and must not be used as a permanent application identity.

## Save model and concurrent work

An inspector draft holds the original entity snapshot and explicit changes. Save validates the draft and sends only the field delta, not a replacement property map. Use a patch plus an explicit list of removed keys; empty string is a value, and removal is an operation. Label additions/removals likewise affect only the intended labels. One Save is one transaction, including relationship replacement if needed.

Refetch current state during save and detect obvious changes to fields the user is editing; offer reload/review instead of silently overwriting an observed conflict. This does not promise serializable collaborative editing without a coordinated server-side version scheme. Preserve unrelated current fields. Handle entities deleted since selection as stale, with a refresh action and a retained draft where useful.

Serialize mutation commands initially and disable conflicting actions while they are pending. Give each connection and workspace a generation token. A graph replacement/disconnect invalidates outstanding read responses. Exploration responses must also respect later dismissals so an older expand request cannot silently undo them. Cancel requests where possible, but use generation checks even when cancellation is unavailable. A confirmed mutation must be reconciled even if its view changes; never infer database rollback from browser cancellation.

After successful local writes, refresh relevant metadata, invalidate affected inspector snapshots, and merge returned canonical entities while preserving unaffected positions. Do not rerun the user's last query automatically: it might itself be a write.

## NVL adapter and drawing

Wrap `InteractiveNvlWrapper` behind a local component. Convert normalized domain entities to NVL nodes/relationships, preserving identity, direction, labels, captions, colors, and selection. Keep layout state separate from stored graph properties. Use the simplest renderer that supports the required captions, hit testing, and drawing in the pinned version, and record that choice after the spike.

The supplied example exposes `onHoverNodeMargin`, `onDrawStarted`, and `onDrawEnded(newRelationshipToAdd, newTargetNodeToAdd, event)`. Its `drawIsAllowed` flag controls whether it wires callbacks; it does not prove that callback wiring alone configures the whole interaction. Inspect installed declarations and a working runtime to establish exact drawing enablement, margin hit-testing, ghost styling, cancellation, and coordinate conversion. Public TypeDoc currently exposes `DrawInteractionOptions.ghostGraphStyling`, but exact integration must be verified against the chosen version.

Coordinate node-body dragging, edge drawing, canvas panning, and context menus so each gesture has one owner. While drawing, show the ghost arrow and an empty-space ghost node. On release, map candidate NVL IDs to committed endpoint IDs and execute exactly one creation command. Preserve the preview position for the committed target. On Escape, abandoned draw, null callback arguments, or failure, clear the preview. Ensure event listener/NVL cleanup on unmount and React Strict Mode behavior do not duplicate effects.

Do not import the reference's internal `@nx/*` components. Replace them with small local Needle-based equivalents, and copy only interaction concepts the application needs. Box/lasso/multi-selection from the example are not initial product requirements.

### Milestone 1 NVL findings

The implementation lives in `src/features/graph/GraphSpike.tsx`; it is an in-memory fixture, not the database domain model. All fixture IDs use `demo:`. `DrawingGate` validates candidate endpoints and accepts at most one completion per started gesture, returning no NVL preview IDs. The original supplied example remains unchanged.

- **Renderer/layout:** `renderer: 'canvas'`, `layout: 'free'`, `disableWebGL: true`. Canvas renders captions and directional arrows; free layout plus the public `positions` prop makes hit testing reproducible without GPU layout prerequisites. `captionSize` behaves as a scale multiplier rather than CSS pixels in this renderer; the fixture uses 2, verified visually. Force-directed layout is deferred until graph results exist.
- **Enablement:** set all three public `mouseEventCallbacks` entries `onHoverNodeMargin`, `onDrawStarted`, and `onDrawEnded`; set `interactionOptions.ghostGraphStyling` for the dim arrow/node. The DrawInteraction class itself is marked internal/hidden in the package; do not import or instantiate it directly.
- **Gesture ownership:** public drag and drawing handlers coordinate node-body movement versus the outer margin. Set `excludeNodeMargin: true` on pan. `onPan` enables canvas pan; `onZoomAndPan` enables wheel zoom. There is no `onZoom` callback in 2.1.0, despite the older user-guide example. Fit requires explicit node IDs.
- **Candidates:** `onDrawEnded(relationship, target, event)` delivers source/target IDs; target is null for an existing endpoint and supplied for empty space. Existing-node drops, parallel relationships, and self-loops are verified in Chrome. No candidate is sent to a database.
- **Coordinates:** `getNodes().clientPosition` is canvas-relative CSS pixels. Convert a mouse event to world coordinates with `(client - canvasOrigin - canvasSize/2) / (getScale()/devicePixelRatio) + getPan()`. Browser tests check a target within 3 CSS pixels of the pointer after zoom and pan at device pixel ratios 1 and 2. For the canvas renderer's margin hit testing, the radius uses `node.size * getScale()` in CSS pixels; do not derive it from node-position spacing at high DPI.
- **Preview lifecycle gap and workaround:** toggling all draw callbacks off destroys the handler but leaves its preview entities behind in NVL 2.1.0. There is no public cancel method. On Escape/blur the local adapter cancels its gate, turns all three callbacks off, captures only IDs absent from the fixture graph, and removes those IDs with public NVL removal methods after the event finishes. Mouseup/focus re-enables drawing. The same cleanup runs after completion/null candidates. Positions passed back through the wrapper must exclude all transient IDs, or `setNodePositions` can materialize stray nodes. Escape and outside-release cleanup, followed by another successful draw, are browser tested.
- **Scope:** no private imports, fabricated API options, canvas mocks, type assertions, or disabled declaration checking. The installed NVL 2.1.0 skill and declarations were consulted. Browser tests use NVL's documented read-only `window.__Nvl_*` hooks and actual mouse input.

See [the milestone 1 verification record](verification/milestone-1.md) for commands, screenshots, and outstanding live checks. Later persistence must preserve the separate preview/committed identity boundary, reconcile uncertain commits, and test failures against a designated disposable database.

## Property codecs and editor registry

Retain native values in graph state. Define one codec/editor interface for recognizing a type, creating an edit draft, validating it, encoding a driver parameter, and formatting it for read-only display. Adding a type should not require rewriting query execution or the inspector.

Initial editors cover string, boolean, integer, and float. Parse integers from decimal strings into a lossless signed 64-bit driver representation with range validation. Encode floating-point choices explicitly so a displayed float such as `1.0` is not accidentally stored as an integer. Never use JSON serialization as a property cloning mechanism.

Follow-up editors cover homogeneous property lists; dates, local/zoned times and datetimes; durations; and points with explicit CRS/SRID and supported dimensions. Preserve temporal precision and timezone information. Validate list homogeneity, disallow null elements and nested property lists/maps, and retain an explicit element type for empty lists. Add byte arrays and any UUID/vector support only with matching server/driver capabilities; unsupported types remain readable and losslessly preserved. General returned maps/lists are query containers and are not automatically valid property values.

## Autocomplete and preferences

Use the catalog as the source for label/type suggestions. Filter with a case-insensitive prefix comparison, but retain exact stored spelling and case-sensitive identity. Include newly created names after successful saves and refresh metadata when appropriate. A new-name option can coexist with a differently cased existing name; make that distinction visible. Suggestions must be keyboard accessible and must not issue a database request on every keystroke.

Persist versioned visualization preferences under a namespace scoped to normalized connection URL and resolved database, with user identity included where it avoids sharing settings between different accounts. Store label color, caption configuration, priority, and unlabeled defaults. Stable defaults should not change when metadata ordering changes. Validate stored settings, tolerate unavailable/corrupt local storage, and migrate or reset unsupported schema versions. Do not store graph entities or credentials with these preferences.

## Verification strategy

- Unit tests: nested graph extraction, graph deduplication, relationship endpoint hydration decisions, property codecs, integer boundaries, identifier handling, graph transitions, style priority, and prefix matching.
- Component tests: draft Save/Cancel, dirty navigation, autocomplete keyboard behavior, deletion confirmation, unsupported-value preservation and error states.
- Live integration tests in a disposable database: every generated operation, both relationship directions, self-loops and parallel edges, type replacement and rollback, node deletion with hidden edges, and preservation of unaffected typed properties.
- Real-browser tests: connection/query/explore/create/edit/delete journey; edge-draw preview/drop/cancel; reload of appearance preferences; large result notices; connection changes and stale responses.
- Production checks: type check, lint, tests, static production build, and browser smoke test of the built app. Record unavailable live infrastructure explicitly.

## Official references

Reviewed on 2026-11-25. Recheck package-specific APIs during implementation; `current` documentation can change.

- [Neo4j Browser](https://neo4j.com/docs/browser/)
- [Needle consumption guide](https://neo4j.design/40a8cff71/p/45b524-how-to-consume)
- [NVL React wrappers](https://neo4j.com/docs/nvl/current/react-wrappers/)
- [NVL API](https://neo4j.com/docs/api/nvl/current/)
- [NVL drawing options](https://neo4j.com/docs/api/nvl/current/types/_neo4j_nvl_interaction_handlers.DrawInteractionOptions.html)
- [NVL React mouse callbacks](https://neo4j.com/docs/api/nvl/current/types/_neo4j_nvl_react.MouseEventCallbacks.html)
- [JavaScript driver in browsers](https://neo4j.com/docs/javascript-manual/current/browser-websockets/)
- [Driver installation and compatibility](https://neo4j.com/docs/javascript-manual/current/install/)
- [Cypher language versions](https://neo4j.com/docs/cypher-manual/current/queries/select-version/)
- [Neo4j value categories and property types](https://neo4j.com/docs/cypher-manual/current/values-and-types/property-structural-constructed/)
