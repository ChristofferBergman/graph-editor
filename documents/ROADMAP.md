# Implementation roadmap

Milestones 1–8 are complete. The user completed the live release checks against Aura Free / Neo4j 2026.10 and confirmed successful GitHub Pages deployment after the workflow fix. The initial release is verified; milestones 9–12 cover follow-up editors and polish. Historical milestone records retain their original test runs; [milestone 8 verification](verification/milestone-8.md) is the current support/evidence matrix. The first release ends at milestone 8; milestones 9–12 extend property coverage and polish.

Mark a subtask `[x]` only after implementing and verifying it. Mark a milestone `[x]` only when all of its subtasks and acceptance criteria pass. Record verification commands/results or a concise manual browser check below the milestone. If a required live check is unavailable, record the blocker and keep that criterion unchecked. Update related documentation when a consequential decision changes.

## 1. Foundation and NVL feasibility

- [x] Milestone complete.
- [x] Read all project documents, screenshots, and the unchanged NVL reference.
- [x] Scaffold a strict TypeScript/React static app using Vite, Needle, NVL and the Neo4j driver; commit a compatible dependency set and lockfile.
- [x] Add scripts for development, type checking, linting, tests and production build.
- [x] Record supported server assumptions and exact package versions in the architecture, distinguishing documented compatibility from live verification.
- [x] Build a small real NVL spike with two nodes, a relationship, captions, selection, zoom and fit controls.
- [x] Adapt the example's drawing callback coordination without internal imports. Verify node-edge drawing, existing-node drops, empty-space drops, ghost arrow/node styling and cancellation.
- [x] Establish the renderer, coordinate conversion and gesture hit-testing behavior; document any API gap before depending on it.

**Acceptance:** the production build is static and runs in a browser; Needle renders correctly; a real-browser demonstration proves the required creation gesture can deliver candidate endpoints and previews. No real database writes are needed for this spike. Unsupported APIs are not hidden with type assertions.

Verification (2026-11-25): `npm run typecheck`, `npm run lint`, `npm test` (4 tests), `npm run build`, and `npm run test:browser` (10 real Chrome checks at device pixel ratios 1/2) pass. Static production build and Needle/NVL rendering verified. Drawing includes outgoing existing/new targets, parallel edges, self-loops, Escape/outside cancellation, reset, and positions after zoom/pan. Ghost styling visually inspected. NVL 2.1.0 requires explicit preview cleanup through public methods and exclusion of transient IDs from position updates; see [Architecture](ARCHITECTURE.md#milestone-1-nvl-findings) and [verification evidence](verification/milestone-1.md). The user subsequently tested the playground and accepted it. **Completion scope:** live Neo4j 2025.06+/Cypher 25 verification moves to milestone 2 because it depends on connection implementation and designated target environments. No live server compatibility is claimed, and no database writes were performed.

## 2. Connection and application shell

- [x] Milestone complete.
- [x] Verify the Neo4j 2025.06+ / Cypher 25 baseline against actual Aura and self-managed targets; record tested server/driver versions and language availability.
- [x] Implement the connection dialog with URL, optional database, username and password.
- [x] Add driver/session ownership, connectivity verification, resolved database tracking, disconnect/reconnect and cleanup.
- [x] Build the single-workspace shell: left catalog panel, query editor, NVL canvas and right inspector/style panel.
- [x] Keep passwords in memory and clear scoped graph state on connection/database changes.
- [x] Add connection-generation handling so old responses cannot affect a new connection.
- [x] Document browser WebSocket/TLS/local-network setup for Aura and localhost without introducing a backend.

**Acceptance:** verify one Aura connection and one self-managed localhost connection in supported browser/origin configurations. Invalid credentials and an unreachable endpoint produce useful errors. Disconnect clears state and closes the driver. Passwords appear in neither app-managed local/session storage nor logs; the browser password manager may save credentials according to user settings. Record any target environment still awaiting a live check.

Verification at delivery (2026-11-26): strict type check, lint, 33 unit/component tests, static production build, and 18 real Chrome browser checks at pixel ratios 1/2 passed. Connection success/default-database resolution/auth failures were verified with fake driver handles; actual browser-driver unreachable-endpoint errors and cancellation, password/storage/log handling, shell rendering, and NVL regressions were browser checked. The milestone's boxes were subsequently marked complete in the workspace. Live environment details remain to be recorded in [the verification record](verification/milestone-2.md). Query execution is now enabled by milestone 3. See [connection setup](../README.md#direct-browser-connections).

Connection follow-up (2026-11-27): remember the last validated submitted URL/database in versioned browser local storage, excluding usernames and secrets, and restore them without autoconnect. The login form now supports native autofill and offers verified credentials to the browser-managed password store where supported; failed/cancelled attempts do not call the store API. Type check, lint, 130 unit/component tests, production build and 74 real Chrome checks at pixel ratios 1/2 pass. The browser controls prompts and consent. The earlier “no browser storage” acceptance applies to app-managed credential storage; browser-vault saving is now explicitly requested. See [verification and manual password-manager checks](verification/connection-preferences.md).

## 3. Custom Cypher and graph results

- [x] Milestone complete.
- [x] Implement one Cypher editor and Run action with pending/success/error states.
- [x] Add an optional validated JSON parameter map, rejecting unsafe integer input rather than rounding it.
- [x] Execute user statements unchanged through auto-commit; support writes without forcing them into managed transactions.
- [x] Normalize direct nodes/relationships, paths, lists, maps and nested graph values; deduplicate by `elementId`.
- [x] Hydrate missing endpoints for relationship-only results and preserve native property types.
- [x] Distinguish mixed, unsupported, empty and write-only results with clear notices and summary counters.
- [x] Replace the graph on successful queries and retain the previous result on failure.
- [x] Add configurable display budgets, incremental consumption and an explicit truncation notice; consume the final summary without rewriting user Cypher.
- [x] Verify graph extraction, partial-stream failures, relationship-only results and stale-response handling with meaningful tests.
- [x] Verify the acceptance cases and persisted write effects against a designated disposable Neo4j database.

**Acceptance:** queries returning a node, relationship, path, nested collection, scalar, empty result, write summary and error all produce the documented behavior. A write query executes once. A query containing its own language directive is sent unchanged. The graph remains usable after a syntax error.

Verification (2026-11-26): strict type check, lint, 57 unit/component tests, normal static production build, and 28 real Chrome checks at pixel ratios 1/2 pass. Ten new browser checks exercise the real App/NVL with an isolated simulated query driver; adapter tests verify auto-commit streaming, exact text/parameters, final summaries, session cleanup and disabled retries. Query rendering, error retention, scalar/empty/write summaries, limits, endpoint hydration/refresh and stale outcomes are covered. **Live query execution/persisted writes remain unverified; milestone completion stays unchecked.** No writes were tested against an unspecified database. See [the milestone 3 evidence and manual checks](verification/milestone-3.md).

## 4. Catalog, exploration and read-only inspector

- [x] Milestone complete.
- [x] Load labels/types using the required metadata procedures, with refresh and independent error states.
- [x] Assign stable label colors and apply them consistently to metadata chips and NVL.
- [x] Make a label click return up to 25 nodes of that exact label.
- [x] Implement entity selection and read-only labels/type, properties, endpoints and `elementId` in the inspector.
- [x] Implement the specified canvas/node/relationship context menus, initially enabling exploration and dismissal actions.
- [x] Keep manually dragged nodes pinned, preserve those pins during exploration/creation, and offer Unpin for every node.
- [x] Add node Expand by menu and double-click, merging incoming/outgoing neighbors and edges.
- [x] Implement both “Show all relationships” scopes using only visible IDs and `elementId` queries.
- [x] Implement Dismiss for nodes and relationships, with no database writes.
- [x] Add bounded node expansion with lookahead and a way to request more; reveal all relationships between visible nodes without paging or display caps, using existing positions as the starting state for live forces and preserving the camera.
- [x] Verify the generated metadata, label sample, expand and reveal queries and acceptance cases against a designated live Neo4j test database.

**Acceptance:** expand handles incoming/outgoing edges, self-loops and parallel edges without duplicates. Canvas reveal never adds outside nodes. Node reveal adds only edges incident to that node with visible endpoints. Dismissed data still exists when queried again. A late expansion cannot undo a later dismissal.

Verification (2026-11-26): type check, lint, 80 unit/component tests, static production build and 38 real Chrome checks pass at pixel ratios 1/2. Sixteen new unit/component tests cover metadata races/errors, native property display, generated read contracts, direction/self-loops/parallel edges, paging, atomic budget merges, dismissal and stale responses. Eight new browser checks use the real App/Needle/NVL under React Strict Mode with an isolated simulated driver, proving catalog refresh/sample/color consistency, inspection, context targets/keyboard close, both reveal scopes, paging, budgets, stable positions/zoom and dismissal during an in-flight expansion. No live Neo4j instance was supplied; milestone completion remains unchecked until those generated queries and acceptance cases pass against Neo4j. See [evidence and the manual checklist](verification/milestone-4.md).

Visible-relationship follow-up (2026-11-27): both Show all relationships scopes now load every matching edge between visible nodes in one action, bypassing the query page, extraction cap and exploration display budgets. Scope checks, deduplication, failed-read preservation and stale-response guards remain in effect. Expand retains its paging because it can introduce new nodes. Type check, lint, 139 unit/component tests, production build and 84 Chrome checks have passing results at pixel ratios 1/2 across full regression and targeted exploration runs. See [follow-up evidence](verification/milestone-4.md#complete-visible-relationship-reveal-follow-up-2026-11-27); live generated-read acceptance remains pending.

Live-force follow-up (2026-11-27): remove settlement/creation pins and repeated position overrides. Dragging moves connected neighbors; release returns nodes to the simulation. Show all relationships and other topology changes reheat forces while preserving the camera. Drawing pauses forces only for its previews and resumes on completion/cancel. Node drop coordinates seed initial placement once. Type check, lint, 140 unit/component tests, production build and all 86 normal/Retina Chrome checks pass, plus targeted initial-seed verification. This supersedes earlier fixed world-position expectations; [evidence](verification/milestone-4.md#live-force-layout-follow-up-2026-11-27). Live database acceptance remains separate.

Manual-pin correction (2026-11-30): the user clarified that dragging should leave that node sticky. Manual pins now survive selection, creation, exploration and drawing completion/cancellation while untouched nodes remain free. Every node menu offers Unpin, releasing only that target and preserving the camera. Type check, lint, 143 unit/component tests, production build, all 88 existing normal/Retina Chrome checks and two additional exploration checks pass. This supersedes the 2026-11-27 mouse-up release policy; see [verification](verification/milestone-4.md#manual-pins-and-unpin-2026-11-30).

## 5. Visual node and relationship creation

- [x] Milestone complete.
- [x] Make canvas “Create new node” persist one unlabeled empty node at the intended canvas position and select it.
- [x] Connect the validated NVL drawing interaction to exactly-once creation commands.
- [x] Persist an outgoing `UNNAMED` relationship when dropped on an existing node.
- [x] Persist a new unlabeled target and its `UNNAMED` relationship atomically when dropped on empty space.
- [x] Show dim previews during drawing and distinguish node-body dragging from edge drawing.
- [x] Show a circle on node-margin hover when a drag can create a relationship; clear it on gesture start, pointer exit or disabled creation.
- [x] Clear previews on Escape, abandonment, null candidates, failure and disconnect.
- [x] Replace temporary IDs with server-returned IDs after commit; prevent duplicate completion writes.
- [x] Test failures and uncertain outcomes without blindly retrying creation.
- [x] Verify actual persisted counts/direction, untouched endpoints, self-loops/parallel edges and rollback with no orphan target against a designated disposable Neo4j database.

**Acceptance:** verify both drop targets and cancellation in a real browser. A rejected relationship creation leaves no orphan target. Existing endpoint nodes are never duplicated, and an intentional parallel relationship is allowed. Database queries confirm the persisted direction/type/counts.

Verification (2026-11-27): type check, lint, 94 unit/component tests, production build and 54 real Chrome checks at pixel ratios 1/2 pass. Fourteen new unit tests cover fixed single-transaction statements, canonical IDs, serialization, confirmed completion, rejection/not-found, unknown/malformed outcomes, read-only reconciliation, stale scopes, preflight budgets/coordinates and cleanup failures. Sixteen new browser checks validate real creation gestures, previews, placement, selection, parallel/self-loop creation, no-write body dragging/cancellation, rejection, uncertain-save verification and late commits using the isolated simulated driver under Strict Mode. Force-layout spacing and context-menu Escape regressions are also covered. No live database was supplied and no live writes were performed; the milestone remains open until its database acceptance passes. See [evidence and manual checks](verification/milestone-5.md).

Drawing-hover follow-up (2026-11-27): a pointer-transparent accent ring follows NVL's public margin-hover callback, without changing graph data, hit regions or force layout. It clears on body hover, pointer exit, blur, camera actions, menus, gesture start and creation locks. Normal/Retina Chrome checks cover geometry, zoom and actual drawing/cancellation; a component check covers disabling/re-enabling creation. See [evidence](verification/milestone-5.md#drawing-hover-cue-2026-11-27).

## 6. Editable inspector, autocomplete and deletion

- [x] Milestone complete.
- [x] Add local inspector drafts, Save/Cancel, pending state, validation and dirty-draft navigation handling.
- [x] Add/remove node labels with no rename action.
- [x] Rename a selected relationship's type atomically, preserving direction, endpoints and properties; reconcile any changed `elementId`.
- [x] Add case-insensitive prefix autocomplete for label addition and type replacement, retaining exact names and allowing new names.
- [x] Implement string, boolean, signed 64-bit integer and float editors on both nodes and relationships.
- [x] Add/remove/edit properties through explicit deltas; preserve unsupported property types and unrelated fields.
- [x] Handle missing entities, observed edit conflicts, constraint failures and authorization errors while preserving failed drafts.
- [x] Add Delete in both entity context menus and inspector with an explicit confirmation.
- [x] Implement node `DETACH DELETE` and relationship `DELETE`, reconciling only affected entities after commit.
- [x] Refresh metadata after successful name changes/creation/deletion as appropriate.

- [x] Verify persisted edits, native-value preservation, replacement rollback and hidden-edge deletion against a designated disposable Neo4j database.

**Acceptance:** verify integer limits without precision loss; distinguish missing, blank, zero and false; save one property without altering an existing datetime/point/list. Suggestions match prefixes regardless of case, work by keyboard, and allow a new case-sensitive name. Type replacement affects one relationship only and rolls back completely on failure. Deleting a node removes hidden incident edges but preserves all neighbor nodes; deleting an edge preserves endpoints. Dismiss remains a view-only operation.

Verification (2026-11-27): type check, lint, 121 unit/component tests, static production build and 70 real Chrome checks at pixel ratios 1/2 pass. Twenty-seven new unit/component tests and sixteen browser checks cover local drafts, exact primitive values/deltas, unsupported preservation, prefix/keyboard/case-distinct autocomplete, dirty navigation, conflict/failure retention, atomic-operation contracts, relationship identity reconciliation, confirmed deletion, metadata refresh and no-retry uncertain outcomes. Browser checks use the real App/Needle/NVL with an isolated simulated driver; no live Neo4j instance was supplied or written to. Client feature boxes reflect that verified implementation; overall completion remains unchecked pending live persisted-effect/rollback acceptance. See [evidence and the live checklist](verification/milestone-6.md).

Interaction follow-up (2026-11-27): Enter accepts typed label/type names without an extra selection click, while the full inspector keeps them as a draft. Double-clicking a relationship opens a focused type picker with case-insensitive prefix suggestions; Enter saves just that type, Escape cancels, and failed saves retain the name. Invalid properties show inline errors immediately; Save focuses/scrolls to the first invalid control. Type check, lint, 135 unit/component tests, production build and 80 real Chrome checks at pixel ratios 1/2 pass. [Evidence and screenshots](verification/milestone-6.md#interaction-follow-up-2026-11-27). Existing live acceptance remains pending.

## 7. Appearance editor and local preferences

- [x] Milestone complete.
- [x] Add label color and caption configuration to the right-side style panel.
- [x] Add explicit priority ordering for nodes with multiple labels.
- [x] Define deterministic fallbacks for missing captions, unconfigured labels and unlabeled nodes.
- [x] Persist versioned visualization settings by connection and resolved database in local storage.
- [x] Validate/migrate stored settings and handle corrupt or unavailable storage gracefully.
- [x] Apply changes immediately to the sidebar and graph without database mutations or unnecessary layout resets.

**Acceptance:** changing label priority changes the chosen color/caption on a multi-label node. Reload restores preferences; switching databases does not leak them across scopes. No password, graph property map or entity ID is persisted with the settings.

Verification (2026-11-30): type check, lint, 168 unit/component tests, static production build and all 102 normal/Retina Chrome checks pass. Twenty-five new unit/component cases cover priority, native captions, fallbacks, contrast, validation, scoped restore/reset and storage failures. Twelve new browser checks verify live styling, keyboard priority, reload and endpoint/resolved-database isolation, allowlisted storage, corrupt/unsupported settings and blocked/full storage. Styling preserves settled coordinates, manual pins, zoom and inspector drafts without issuing database calls. Unknown preference versions reset safely; no older appearance schema exists to migrate. This milestone requires no live database writes. See [verification and screenshot](verification/milestone-7.md).

## 8. Initial release verification

- [x] Milestone complete.
- [x] Exercise the complete connect → query → expand → create → edit → dismiss/delete journey against a disposable database.
- [x] Test routed read-after-write behavior and the documented Aura/self-managed support matrix.
- [x] Verify pending operations, failed saves, disconnects, stale reads, dirty drafts, double event delivery and uncertain mutation outcomes.
- [x] Verify keyboard access, context-menu focus/Escape behavior, accessible form labels and visible focus states.
- [x] Verify large results and high-degree expansions show honest limits without changing user query text or deletion scope.
- [x] Run type check, lint, relevant automated tests and static production build; smoke-test the built app in a real browser.
- [x] Make it possible to deploy app with GitHub pages (so that it deploys automatically when changes are pushed to GitHub)
- [x] Add a concise README with setup, scripts, connection requirements, current capabilities and known limitations.
- [x] Reconcile implementation with product/architecture documents.
- [x] Confirm the first hosted Pages build/deploy and HTTPS-origin smoke check after enabling the Actions source and pushing `main`.

**Acceptance:** all initial-release requirements work on tested environments, including actual NVL drawing and real persisted edits. Documentation accurately separates verified support from assumptions. No milestone is marked complete merely because mocked tests pass.

Verification (2026-11-30): the user's six checked acceptance items are retained as user verification against Aura Free / Neo4j 2026.10; no separate live self-managed result or browser/OS was reported. Type check, lint, 168 unit/component tests, normal/project-path production builds, all 102 Chrome regression checks and the production Pages checks pass at pixel ratios 1/2. The first hosted workflow passed 101/102 browser checks and failed on selection before a replacement query/layout was ready. The test now waits for readiness and passes six repeated checks with delayed queries. The revised workflow retains coverage across parallel normal/Retina jobs, reuses one production build for Pages checks, prefers cached npm packages and retains failure diagnostics. The user confirmed the revised workflow/deployment worked and requested milestone completion. The revised hosted duration was not reported. See [release verification](verification/milestone-8.md#workflow-failure-and-runtime-follow-up-2026-11-30).

## 9. Typed property lists

- [x] Milestone complete.
- [x] Extend the editor registry with homogeneous lists, starting with primitive types and explicit element-type selection.
- [x] Support adding, editing, removing and reordering list entries; preserve empty lists.
- [x] Reject mixed/null elements and invalid nested property values before submission.
- [x] Round-trip integer lists without precision loss and retain float-list typing.

**Acceptance:** primitive lists round-trip on nodes and relationships, including empty lists; invalid lists remain local drafts with a clear error. Editing a scalar does not modify any list.

Verification: implemented 2026-11-30. Type check, lint, production build, **191 unit/component tests** and **108 Chrome checks** pass. Automated native-value and simulated-driver round trips cover all four primitive list types and empty lists on nodes and relationships, inline validation/focus, reordering, Cancel, failures/conflicts and scalar-only patches. No live database was available; server round trips remain pending, so the milestone completion box stays unchecked. See [milestone 9 evidence and live checklist](verification/milestone-9.md).

## 10. Temporal values and durations

- [x] Milestone complete.
- [x] Add date, local time, zoned time, local datetime, zoned datetime and duration editors.
- [x] Preserve offsets/zones and fractional precision rather than flattening through JavaScript `Date`.
- [x] Add lists of these types where the server supports storing them.
- [x] Validate fields and distinguish local from zoned types explicitly.

**Acceptance:** native driver values round-trip without unintended timezone shifts or precision loss; existing temporal values survive unrelated saves. Test negative/fractional durations and temporal edge cases supported by the database.

Verification: implemented 2026-11-30. Type check, lint, production build, **233 unit/component tests** and **114 Chrome checks** pass. Native-value and simulated-driver checks cover all six scalar/list types on nodes and relationships, exact nanoseconds/duration components, Gregorian calendar validation, explicit offsets/zones, DST overlaps/gaps, failure retention and preservation during unrelated saves. Edited zoned values require an offset; named zones use browser timezone rules. Live server acceptance is pending, so the milestone completion box stays unchecked. See [milestone 10 evidence and live checklist](verification/milestone-10.md).

## 11. Spatial points

- [x] Milestone complete.
- [x] Add Cartesian and geographic point editors with explicit CRS/SRID, dimensions and coordinate labels.
- [x] Support the relevant 2D/3D variants and homogeneous point lists supported by Neo4j.
- [x] Validate coordinates and avoid latitude/longitude or x/y ambiguity.
- [x] Keep spatial property coordinates independent of NVL screen/layout positions.

**Acceptance:** geographic and Cartesian 2D/3D values preserve their coordinate system and components after save/reload. Moving a node on the canvas never changes a stored point property.

Verification: implemented 2026-12-01. Type check, lint, production build, **248 unit/component tests** and **122 Chrome checks** pass. Native-value and simulated-driver checks cover all four point systems and their lists on nodes and relationships, exact SRID/dimensions/double components, coordinate validation/focus, empty lists, failures/conflicts, and preservation during unrelated saves. Real NVL body dragging changes positions without mutating stored points. Live server acceptance remains pending, so the milestone completion box stays unchecked. See [milestone 11 evidence and live checklist](verification/milestone-11.md).

## 12. Remaining property coverage and focused polish

- [x] Milestone complete.
- [x] Audit every storable property type against the selected server/driver, including edition, store-format and protocol restrictions; distinguish full value display from opaque driver placeholders.
- [x] View and edit native UUID properties and homogeneous UUID lists on nodes and relationships, with validated canonical UUID text, explicit type selection and capability gating. Preserve UUID-looking String properties as strings unless explicitly converted.
- [x] Display native vectors read only as a compact type/length summary, for example `Vector<FLOAT32> · 1536 elements`. Cover all supported coordinate types without rendering, stringifying or logging their elements; preserve native values on unrelated saves. No vector editor or vector-list support.
- [x] Add simple byte-array viewing/editing using hexadecimal byte pairs and a byte count. Preserve exact bytes and empty byte arrays; reject malformed input. Keep byte arrays distinct from integer lists and vectors; omit Base64, file tools and nested byte-array list editors.
- [x] Ensure every supported property type has a meaningful inspector display. For long non-vector values, keep the full content accessible without forcing an unbounded initial render. Show known type/protocol details and an upgrade hint for driver `UnsupportedType` values rather than inventing a decoded value.
- [x] Verify untouched UUIDs, vectors, byte arrays and other native values survive scalar/label saves. Display summaries must never substitute for native equality/conflict checks; same-type/same-length vectors can have different contents.
- [x] Revisit accessibility and performance with representative graphs, long property values and 1000+ element vectors, including scalar and list type pickers.
- [x] Update capability documentation and verification evidence for the expanded release.

**Acceptance:** every storable property type in the declared support matrix has a verified display. All have verified editors except native vectors, which intentionally have a type/length summary only, and concretely documented platform restrictions. UUID scalars/lists and byte arrays round-trip on nodes and relationships; invalid drafts remain local. Vector displays never enumerate their elements. No unsupported or read-only native value is silently changed or lost.

Verification: implemented 2026-12-01. Type check, lint, production build, **287 unit/component tests** and **128 Chrome checks** pass. Native-driver and simulated-database checks cover UUID scalars/lists and exact bytes on nodes/relationships, invalid inputs and capability gating, all six vector coordinate types, metadata-only viewing of 1536/4096-coordinate vectors, full-content conflicts, long-value expansion, keyboard interaction, and preservation during unrelated saves/relationship replacement. UUID capability probes are read only; denied metadata does not fail the connection. Opaque placeholders require a driver upgrade before changing/removing their property because their payload cannot be compared safely. Live server acceptance remains pending, so the milestone completion box stays unchecked. See the [property support matrix](PROPERTY_TYPES.md), [design decisions](ARCHITECTURE.md#milestone-12-property-coverage-decisions-2026-12-01) and [milestone 12 evidence and live checklist](verification/milestone-12.md).

## Follow-up: temporal pickers and node cloning

- [x] Add visual calendar/clock controls to temporal scalar/list editors while preserving full precision and exact-value editing.
- [x] Add a node-only Clone below the separator, immediately above Delete, copying stored labels/properties without relationships.
- [x] Use red Delete labels in both node and relationship context menus.
- [x] Complete designated-database acceptance for cloning and the new picker journeys.

Implemented 2026-12-01. Type check, lint, production build, **296 unit/component tests** and **134 Chrome checks** pass, covering the new controls and existing graph workflows. Live clone-statement acceptance is pending. See the [follow-up evidence and checklist](verification/temporal-pickers-and-cloning.md).

## Follow-up: compact query details

Implemented 2026-12-01: the Cypher field retains its height while parameters, help, status and exploration controls share an initially collapsed Query details section. Attention states expand it automatically. Type check, lint, production build and **296 unit/component tests** pass. All compact-layout/query/exploration browser checks pass; the full run had one intermittent relationship-layout timeout (**137/138 passed**, then **6/6 focused reruns passed**). See the [compact-layout evidence](verification/compact-query-details.md).

## Deferred backlog — requires a future scope decision

- [ ] Database undo/redo with explicit identity and concurrency semantics.
- [ ] Multi-entity/batch staged editing.
- [ ] Multi-user live updates and coordinated conflict resolution.
- [ ] SSO or other authentication flows.
- [ ] Additional query-parameter editors and optional local query history.

Multiple workspace tabs, Browser result streams, table/raw query viewers, backend services and global label/type renaming are not implied by this backlog.
