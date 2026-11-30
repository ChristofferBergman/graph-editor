# Milestone 6 verification

> Release update (2026-11-30): this file records the original implementation run. The user subsequently completed initial-release acceptance against Aura Free / Neo4j 2026.10. See [milestone 8](milestone-8.md) for current live/automated evidence, support limits and hosted-deployment status; the pending checklists below are historical.

Date: 2026-11-27. Editable inspector, prefix autocomplete and confirmed deletion are implemented. Existing pins remain React 19.3.1, Needle React 5.7.0 / base 5.4.3, NVL 2.1.0 and Neo4j driver 6.3.2. Installed peer metadata, public transaction/Combobox/Checkbox declarations and official dynamic SET/REMOVE documentation were reviewed. No dependencies changed. The overall milestone remains open pending live Neo4j acceptance.

## Automated evidence

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:browser
```

- Type check, lint, **121 unit/component tests** and the static production build pass. Twenty-seven added tests cover primitive/delta validation, full signed int64 bounds, blank/false/zero/missing values, unsupported preservation/removal, duplicate/hostile keys, changed-field conflict checks, missing entities, unrelated concurrent additions, relationship replacement/rollback/no-op identity, deletion scope/authorization, explicit commit/rollback/no-retry semantics, post-commit cleanup, dirty Save/Discard/Cancel, retained failed drafts, reload, replacement-ID remapping for queued deletion, uncertain read reconciliation and stale commits after disconnect.
- **70 real Chrome checks** pass at device pixel ratios 1 and 2. Sixteen added checks exercise the real App, Needle and NVL under React Strict Mode: local primitive edits and int64 bounds, label addition/removal, new properties, unsupported values, prefix filtering/keyboard/Escape and case-distinct names, dirty selection/query/connection prompts, relationship identity/type reconciliation, metadata refresh, inspector and context deletion, cancellation, constraint-error drafts/reload, pending actions and unknown commit acknowledgement. New journeys assert no uncaught browser errors. Existing connect/query/explore/create/gesture/camera tests also pass.
- The test-only driver clones its disposable in-memory state at transaction start and publishes it at commit, with rejection/delay/lost-acknowledgement controls. These tests establish client behavior and generated statement/parameter contracts; they **do not prove server parsing, constraint enforcement, rollback, routing or persisted effects**.
- Production output stays static and excludes the browser fixture. The existing large-bundle advisory remains: approximately 2.25 MB main JS / 559 KB gzip, plus CSS/fonts/worker/demo assets. No backend, APOC, private packages, storage of graph/draft/credential data or git mutations were added.
- No live database was configured and no live database writes were performed.

[Inspector draft screenshot](milestone-6-draft.png), captured from the explicitly labeled simulated-driver fixture. The sidebar scrolls to additional property editors and Save/Cancel.

## Implemented semantics

Edit opens a local snapshot. Save validates and writes only changed properties, explicit removals and label additions/removals. Native int64 values never pass through JavaScript Number. Floats are finite JavaScript numbers; strings retain blanks and booleans use explicit true/false. Temporal, spatial, list, byte and unknown values remain native, read only and removable. Existing keys cannot be renamed in place; remove/add is explicit. Autocomplete excludes existing labels, matches prefixes regardless of case and offers exact new/case-distinct names without normalizing their spelling.

An explicit WRITE transaction refetches the entity before applying changes. Observed changes to touched fields/labels or relationship endpoints/type reject the save; unrelated current fields survive. There is no coordinated collaborative version lock, so a read/write race is still possible. Missing entities and constraint/authorization errors keep failed drafts. Reload explicitly discards the draft only after a successful entity read.

A changed relationship type creates a replacement between the same ordered endpoints, copies unchanged properties directly from the current database relationship, applies explicit edits and deletes the original inside the same transaction. Removed/patched keys are skipped during copying. Only a confirmed commit replaces the visible old identity and selection; queued same-edge actions follow the new ID. An unchanged type uses a property update without replacement. Every identifier/name/key/value is parameterized in fixed Cypher 25 statements.

Delete requires a confirmation describing scope. Node deletion uses `DETACH DELETE` and includes hidden incident relationships; relationship deletion uses `DELETE` and keeps endpoints. Canonical maps are changed after commit. Dismiss has no database call. Confirmed creation/save/verification/deletion trigger independent catalog refreshes.

Draft guards cover selection, query/label sample, endpoint refresh, Dismiss, Delete, reconnect/disconnect and demo navigation. Browser reload/close uses its native leave-page prompt. Drawing pauses while a draft is open. Pending inspector work blocks conflicting operations. Scope/generation checks prevent stale graph application. There is no automatic mutation retry. Lost commit acknowledgement retains the draft/prepared replacement ID and locks additional inspector mutations/creation until explicit verification. Read-only reload can reconcile a prepared replacement only in its original generation; missing reads never prove rollback. Safe queries remain available. Manual acknowledgement unlocks without issuing a write.

## Interaction follow-up (2026-11-27)

The name pickers now accept a typed name directly on Enter, keeping exact spelling/case. Arrow-key or pointer-highlighted suggestions retain Needle’s selection behavior. Accepting a label/type in the full inspector changes only its draft and does not submit the form. Composition and repeated Enter events do not accept a name or save.

Double-clicking a real NVL relationship opens a focused type editor with the current name selected, the same case-insensitive prefix suggestions, and Enter-to-save behavior. Save type also accepts text entered without first selecting an option; Escape cancels. It uses the existing serialized transaction/delta/replacement-ID path, so only the type changes and failed/uncertain input is retained. Existing dirty drafts are guarded before opening; an unchanged type closes without a write. Camera zoom stays unchanged. Suggestions leave the dialog actions accessible.

Shared draft validation now shows invalid keys/values beside their fields as they are entered. Save focuses and scrolls the first invalid control into view, including when Save itself was below the fold. Needle supplies the error association and invalid state. A dirty-navigation dialog retains its own focus; returning from it can focus the invalid field.

All checks pass after these changes: type check, lint, **135 unit/component tests**, static production build and **80 real Chrome checks** at pixel ratios 1/2. Five added unit/component checks cover typed Enter/composition/repeat handling, inline integer errors/focus, quick-rename scope/no-op identity, dirty-draft protection/replacement remapping, and failed/uncertain rename retention. Six added browser checks prove the real NVL double-click, focused picker, prefix suggestions, suggestion/new-name Enter with exactly one commit, identity/native-value/zoom preservation, Escape, explicit Save type and visible failed-name retention. Existing browser journeys now also assert typed Enter in both full-inspector pickers, local-only selection, and invalid integer/error viewport visibility. The prior connection/query/explore/create/delete regressions pass.

Screenshots from the isolated simulated-driver browser fixture:

- [Relationship type editor and prefix suggestions](milestone-6-type-editor.png)
- [Focused invalid property and inline error after Save](milestone-6-property-error.png)

These are client interaction checks. No new live database evidence or writes were added; the persisted-effect checklist below remains pending. On the designated database, also try typed Enter in both inspector pickers, double-click/Enter and Escape on a relationship (including an incoming edge/self-loop), failed quick rename, and a long property form whose invalid integer is initially offscreen at Save.

## Live acceptance checklist — pending

Use only a **designated disposable database**, Neo4j 2025.06+ / Cypher 25, with permissions suitable for these tests. Record server version/edition, database, browser and Aura/self-managed/routed/direct configuration; keep credentials in the connection dialog. Check routed read-after-write where available. Do not reuse unrelated user data.

1. Seed once in the disposable database (or adapt an existing isolated fixture). Keep the `M6Test` label for targeted inspection/cleanup. Return only the visible endpoints and three selected edges so the final incoming relationship stays hidden:

   ```cypher
   CYPHER 25
   CREATE (a:M6Test:Person {
     name:'Alice', exact:9223372036854775807, blank:'', zero:0.0, flag:false,
     at:datetime('2026-11-27T12:30:00.123456789+01:00'),
     location:point({longitude:12.5,latitude:55.5}), samples:[1,2,3]
   })
   CREATE (b:M6Test:Person {name:'Bob'})
   CREATE (hidden:M6Test {name:'Hidden neighbor'})
   CREATE (a)-[r:M6_LINK {name:'selected',exact:9223372036854775807,
     at:datetime('2026-11-27T12:30:00.123456789+01:00'),samples:[1,2,3]}]->(b)
   CREATE (a)-[parallel:M6_LINK {name:'untouched'}]->(b)
   CREATE (a)-[self:M6_LINK {name:'self'}]->(a)
   CREATE (hidden)-[:M6_HIDDEN]->(a)
   RETURN a,b,r,parallel,self
   ```

2. On **both node and relationship**, edit/add/remove each primitive type. Test integer minimum/maximum exactly; overflow/fractional values must remain local validation errors. Distinguish absent, blank, zero and false. Save one scalar and verify via independent safe reads that datetime precision/zone, point CRS/coordinates, lists and unrelated properties are unchanged. Add an unrelated property from another client before Save and verify it survives. Explicitly remove an unsupported value and verify only that field disappears.
3. Add/remove node labels (no rename), including a new name, embedded backtick, spaces and a case-distinct name. Confirm exact database spelling, keyboard prefix suggestions and metadata refresh. Cancel and dirty Save/Discard/Cancel must behave correctly for selection, query, Dismiss/Delete and connection changes. Browser reload/close should prompt for a dirty draft.
4. Change the selected `M6_LINK` relationship type, including simultaneous property changes/removals. Independently verify old edge absent, replacement ID consumed in the inspector, direction/endpoints/properties preserved, and parallel/self/other edges unaffected. Test an incoming edge and a self-loop too. An unchanged type must retain identity. Use a suitable disposable destination-type constraint or test permissions to reject replacement; verify the original remains with all properties and no replacement persists. Record the exact constraint/permission setup; the fixture cannot prove rollback.
5. From another client, change an edited property/label before Save, and separately delete the selected entity. Save must report conflict/not-found and retain the draft. Test read-only permissions and a constraint failure; correct/discard/reload explicitly. A successful reload discards the draft, while missing/failed reads retain it. Verify no unintended writes or automatic retries occur.
6. Cancel Delete from both menus/inspector, then delete one relationship; both endpoints and all other edges must remain. Delete Alice while `M6_HIDDEN` is not visible: all incident edges, including hidden incoming/self/parallel edges, must disappear; Bob and Hidden neighbor must remain. Dismiss must make no write and a safe query must rediscover dismissed data. Verify metadata afterward, allowing Neo4j catalog token retention rather than assuming unused tokens disappear.
7. Delay/intercept a commit acknowledgement using disposable infrastructure. Confirm pending controls, no duplicate request, retained failed draft, explicit verification and no blind replay. A lost type-replacement acknowledgement should attempt a read of the prepared new ID before the old one; a failed/missing read must not imply rollback. External connection loss must not apply late entities to a disconnected/new workspace. Record whether routed verification can lag.
8. Repeat the full connect → query → expand → create → edit → Dismiss/Delete journey in the intended live environment. Record results before checking milestone completion. Clean up only the explicitly created test entities/constraints in the designated database.

Official references: [explicit transactions](https://neo4j.com/docs/javascript-manual/current/transactions/), [dynamic SET](https://neo4j.com/docs/cypher-manual/current/clauses/set/), [dynamic REMOVE](https://neo4j.com/docs/cypher-manual/current/clauses/remove/).
