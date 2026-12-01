# Milestone 9: typed property lists

Implemented 2026-11-30. Live database acceptance remains pending; no disposable Neo4j instance was available to the agent. Initial-release acceptance on Aura Free / Neo4j 2026.10 does not verify these new editors.

## Behavior

- Nodes and relationships support homogeneous String, Boolean, Integer and finite Float lists with an explicit element type, entry inputs, Add/Remove and keyboard-accessible Up/Down controls.
- List edits use the existing local draft, atomic changed-property patch, Cancel, dirty-navigation protection and failure/reconciliation behavior. Scalar edits omit list properties from the patch. Unsupported native values and lists remain untouched unless explicitly removed.
- Integers retain exact signed 64-bit boundaries. Floats remain JavaScript numbers (the pinned driver's float parameter representation), including `1` and `0`. Ordered native arrays reach the operation layer without JSON conversion.
- Empty lists remain stored properties; property removal is separate. The element type of an empty driver array is unavailable, so reopening uses String as the initial editor choice. No hidden metadata is stored.
- One element type applies to all entries. Invalid numbers show inline errors and Save focuses/scrolls to the first invalid entry without issuing a write. Null, sparse, mixed, nested-list/map and unsupported arrays are not editable primitive lists. Text such as `null` or `[1, 2]` in a String entry remains literal text.
- Scalar-to-list conversion wraps the value. Scalar conversion requires at most one list entry. Type changes to Boolean initialize non-boolean text to false; Cancel always restores canonical data.

## Automated checks

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:browser
```

Type check, lint, **191 unit/component tests across 25 files**, the static production build and **108 browser checks** pass. The final empty-list behavior and keyboard reordering also receive a focused rerun of the six list browser checks at both pixel densities. No dependencies changed; `npm ls --depth=0` resolves the existing pinned peer graph. The existing Vite large-chunk advisory remains.

The codec/draft tests cover recognition and native types, int64 boundaries, invalid entries, empty versus removed properties, literal strings, negative zero, and preservation of unsupported lists. Controller/operation tests cover both entity kinds, rereads, scalar-only deltas, rejected saves, dirty navigation and observed list conflicts. Component tests exercise actual Needle inputs, focus, Add/Remove/reorder, empty lists and Cancel.

Browser checks use the real App/Needle/NVL and a disposable simulated driver, with Chrome at normal and Retina pixel densities. The added journeys create all four primitive list types and an empty list on both entity kinds, save and rerun a query, verify native values/types, and confirm scalar-only saves omit the lists. Another journey checks visible/focused validation, entry ordering/removal and Cancel. These are not live server round trips.

The list controls and inline-validation screenshots were visually inspected. The existing regression journeys also pass for connection/autofill, query behavior, appearance, forces/pins/Unpin, exploration, drawing/creation, scalar editing, relationship type replacement and deletion.

## Pending live acceptance

Use a disposable or explicitly designated test database and record its server version and browser. No credentials belong in this document.

- [ ] On a node and a relationship, save and query-reload String, Boolean, Integer, Float and empty lists. Include blank/quoted strings, false, zero, both signed int64 boundaries, and integral-looking Float entries. Confirm returned driver values/types and list order.
- [ ] Add/edit/remove/reorder entries, clear a list to `[]`, and remove a list property explicitly. Confirm empty versus absent values after reload.
- [ ] Enter an invalid integer/overflow/fractional integer or invalid Float, press Save, and confirm the error is visible with no database change. Cancel and dirty-navigation choices must preserve the correct committed/draft values.
- [ ] Change a scalar while native primitive/temporal/spatial lists exist; confirm their values and types are unchanged. Verify a failed/constraint-rejected list save retains the draft and commits no partial changes.

Temporal/duration and point lists were read only at milestone 9 delivery; their editors are now implemented in [milestone 10](milestone-10.md) and [milestone 11](milestone-11.md), with live acceptance tracked separately.
