# Milestone 11: spatial points

Implemented 2026-12-01. No disposable Neo4j instance was available to the agent, so live server acceptance remains pending. Earlier initial-release acceptance on Aura Free / Neo4j 2026.10 does not verify the new point editors.

## Behavior

- Nodes and relationships support native Point scalars and homogeneous point lists, with Cartesian 2D (`7203`), Cartesian 3D (`9157`), WGS-84 2D (`4326`) and WGS-84 3D (`4979`) choices.
- Coordinate fields name X/Y/Z or Longitude/Latitude/Height, with CRS, SRID, dimensions and geographic units shown. Geographic read-only formatting also names longitude/latitude rather than relying on x/y order.
- Draft coordinate strings remain separate from canonical native driver Points. The codec validates finite doubles, dimension requirements, longitude within ±180 and latitude within ±90. It rejects longitude wrapping instead of silently changing the value. Height/Cartesian values use finite double range. Display after reread uses the native double's shortest round-trip decimal spelling.
- Each point list uses one CRS/dimension and reuses the existing Add/Remove/reorder/empty-list behavior. Changing CRS reuses coordinates without a transformation; selecting 2D removes the third axis on Save, and 3D requires it. No list/property/schema metadata is stored.
- Atomic changed-field patches, Save/Cancel, dirty-navigation protection, rejected-save retention and conflict checks remain shared with other editors. Unchanged point objects and lists are omitted from unrelated scalar saves. Unknown/inconsistent native point systems and mixed-CRS/dimension arrays remain read only and can be explicitly removed.
- Point equality compares native fields, including SRID, z and negative zero. Coordinates are passed directly to public driver `Point` constructors with Integer SRIDs; native values are never JSON-cloned.
- NVL screen/world positions and manual pins remain independent of stored Point properties. Body dragging is checked in a real browser and issues no mutation.

## Verification

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:browser
```

Type check, lint, **248 unit/component tests across 27 files**, the production build and **122 Chrome checks** pass. Both normal and Retina pixel densities cover the new point journeys and all existing graph/connection/query/appearance/editing workflows. Dependencies are unchanged; `npm ls --depth=0` resolves the existing pinned peer graph. The existing Vite large-chunk advisory remains.

Codec tests cover all four native scalar/list variants, exact SRID/dimensions and double components, negative zero, extreme finite values, invalid/nonfinite inputs, longitude/latitude boundaries, 2D/3D changes, unknown/inconsistent systems, mixed point arrays, point equality, empty lists and preservation of unrelated values. Controller tests round-trip points/lists on both entity kinds, verify scalar-only patches preserve native objects, retain failed/invalid drafts, protect navigation, detect concurrent point edits and preserve row identity through scalar/list/CRS changes. Component tests exercise actual Needle coordinate fields, inline focus, point list creation/reordering, empty lists and Cancel.

Browser journeys use the real App/Needle/NVL and a disposable simulated driver at normal and Retina pixel densities. New checks save/requery/reopen all four point types and their lists on nodes and relationships, verify exact native fields and editor labels, assert no horizontal overflow, confirm scalar-only saves omit points, keep invalid/rejected drafts local, and verify body dragging changes NVL positions without changing the stored Point or issuing a mutation. Screenshots of point fields and validation errors were visually inspected. These are not live server round trips.

## Pending live acceptance

Use a disposable or explicitly designated test database. Record server and browser versions; enter passwords only in the connection dialog.

- [ ] Save and query-reload Cartesian and WGS-84 points, 2D and 3D, on a node and a relationship. Confirm native SRID, dimensions, axis order and all coordinate components.
- [ ] Save/reload homogeneous lists for each of the four systems, add/edit/remove/reorder entries, clear to `[]` and explicitly remove a point/list property. Confirm empty versus absent values.
- [ ] Exercise longitude ±180, latitude ±90, negative heights/Cartesian coordinates and representative precise doubles. Invalid/missing/nonfinite inputs and out-of-range geography must remain local with visible errors. Confirm rejected database writes retain the draft without partial changes.
- [ ] Change CRS/dimensions explicitly, verify the documented coordinate reinterpretation and third-axis behavior, and test Cancel/dirty-navigation choices.
- [ ] Move/pin/unpin/reflow nodes and reread the database: point properties must remain unchanged. Edit an unrelated scalar/label while point scalars/lists exist and verify native values are preserved.

Bytes and capability-gated UUID/vector editors remain milestone 12; unsupported native values remain readable and preserved.
