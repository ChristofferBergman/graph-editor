# Temporal pickers, node cloning and destructive menu styling

Implemented 2026-12-01 at the user's request. Dependencies remain pinned and unchanged. Installed Needle 5.7.0 DatePicker, TextInput and Menu declarations/implementations were checked before integration. No live Neo4j database was available, so the new clone statement still requires designated-database acceptance.

## Behavior

- Date, LocalTime, Time, LocalDateTime and DateTime scalar/list rows offer a Needle calendar and/or a Needle-styled native browser clock with second resolution. Zoned types have searchable UTC-offset choices. The existing ISO field remains under Exact value for nanoseconds, named zones, second-resolution offsets and expanded years. Duration keeps its ISO editor.
- Calendar selections change only year/month/day. Clock selections retain fractional seconds; offset changes retain other fields. Native values never pass through JavaScript Date or `toISOString`; only the calendar's local date fields use a noon-time bridge. Years outside 0001–9999 remain editable through Exact value. Clearing a required clock stays invalid and cannot silently become midnight. Save reveals a collapsed invalid exact field before focusing it.
- Clone appears only in node context menus, below the separator and directly above Delete. It reads the source by parameterized `elementId` and copies all current stored properties/labels inside one Cypher 25 statement. No APOC, relationships, browser property serialization or source pin is involved. It returns/selects one distinct new node and seeds it near the source. Normal force behavior continues.
- Clone shares creation serialization, dirty-draft protection, capacity checks, metadata refresh, failure retention, stale-response guards and uncertain-result reconciliation. A duplicate unique property can cause a constraint rejection; the statement is atomic, so that failure leaves no clone. An uncertain save is checked by returned identity and never automatically repeated.
- Node and relationship Delete menu labels use the Needle danger color. Their existing confirmation/deletion semantics remain.

## Automated verification

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:browser
```

Type check, lint, production build, **296 unit/component tests across 29 files** and **134 Chrome checks at normal/Retina pixel densities** pass. Earlier milestone acceptance records remain unchanged. The production build retains the existing large-chunk advisory; no dependencies were added or upgraded.

The six focused normal/Retina checks passed again after ensuring that changing the date cannot restore a deliberately cleared clock to midnight and that clone seeds point toward the viewport center. No additional write is issued for invalid drafts.

Native-codec tests check preservation of fractional seconds, offset seconds, named zones, local versus zoned values, early/expanded years, leap dates and cleared clocks. Creation tests check multi-label and unlabeled clones, exact native UUID/vector/byte/temporal/spatial/list/opaque-value preservation, source-only parameters, absence of relationship creation, unchanged source data, constraints/authorization rejection, missing sources, dirty drafts, uncertain acknowledgements without retries and late commits after disconnect.

Chrome journeys use the real App, Needle and NVL with a simulated driver at normal/Retina pixel densities. New journeys use calendar controls, clock fields and UTC-offset selection, save/requery/reopen precise temporal values and lists, reveal/focus invalid collapsed fields, clone a node containing native values, check menu order/red Delete labels on both entity kinds, verify no new relationships or pin, and reject a clone after resolving a dirty draft. Calendar/clock and node-menu screenshots were visually inspected.

## Pending live acceptance

Use a disposable or explicitly designated test database; record the server/browser versions. Enter credentials only in the connection dialog.

- [ ] Clone labeled/multi-label and unlabeled nodes, including false/zero/blank, exact integers, lists, temporals, spatial values, bytes and native UUID/vectors where supported. Query-reload and verify a distinct node ID, equal labels/native values and zero relationships on the copy. Source data and incoming/outgoing relationships must remain intact.
- [ ] Exercise a uniqueness constraint and restricted write permissions. A rejected clone must leave no extra node and preserve the workspace. Verify cloning uses the current stored values after a concurrent source edit, and handles a deleted source clearly.
- [ ] Clone while the inspector has a dirty draft using Cancel, Discard and Save choices. Where feasible, exercise a lost acknowledgement and confirm that read-only reconciliation never repeats the clone.
- [ ] Save/reload scalar and list values selected through the calendar/clock, including fractional seconds and zoned values around DST boundaries. Confirm full precision and zone preservation, Exact value fallback, visible validation, Cancel and keyboard operation on the target browser/platform.
