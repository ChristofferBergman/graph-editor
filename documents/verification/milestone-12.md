# Milestone 12: remaining property coverage

Implemented 2026-12-01. No disposable Neo4j instance was available to the agent. Live acceptance remains pending; initial-release testing on Aura Free / Neo4j 2026.10 does not verify these new editors. The milestone completion box remains unchecked until that acceptance is recorded.

## Behavior and capability audit

The [property support matrix](../PROPERTY_TYPES.md) covers the stored property catalog, byte-array pass-through, platform restrictions and opaque driver placeholders. Dependencies remain pinned and unchanged: React/DOM 19.3.1, Needle React 5.7.0 / base 5.4.3, NVL 2.1.0, JavaScript driver 6.3.2. Installed declarations, runtime exports and official documentation were checked; `npm ls --depth=0` resolves without dependency errors.

- Native UUID scalars and homogeneous UUID lists have distinct type choices, canonical hex validation and fresh native driver encoding. Any UUID version is accepted; UUID-looking strings stay strings unless explicitly converted. Invalid scalar/list drafts remain local.
- UUID support is separate from the existing Cypher 25 connection gate. For a reported 2026.08+ server, optional read-only probes check block storage on the resolved database and a decoded native UUID result. Denied/failed metadata or incompatible transport disables UUID choices with a reason; the connection remains usable. A native stored UUID/list on the selected entity is also accepted as proof. Unsupported UUID patches are rejected before opening a mutation transaction. No discovery writes are used.
- Byte arrays use a Needle textarea with an explicit accessible name, hexadecimal pairs and optional whitespace. All 256 byte patterns, including signed high bytes, survive conversion through `Int8Array`. Blank means empty bytes; explicit Remove means absence. Byte arrays cannot become nested byte-array list entries.
- Native vectors show only coordinate type and length, including all six supported coordinate types. The inspector, draft and captions never call vector `toString`, enumerate coordinates, copy their buffers or offer expansion/editing. Native values remain untouched during other saves. Explicit removal compares full native bits, never the display summary.
- Long strings/lists/bytes start with a bounded preview and support keyboard-accessible Show full value / Show less actions. Selection changes reset expansion. Opening Edit on a long editable list still renders its complete ordered entry form; general virtualization is outside this increment.
- Opaque driver placeholders display name/minimum protocol and an upgrade hint. Changing/removing their property is blocked because payload equality cannot be checked safely; unrelated changes and relationship replacement preserve them without resubmitting placeholders. This also applies to lists containing placeholders. Unknown point systems and nonfinite numbers retain the earlier read-only/preservation behavior.

## Automated verification

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:browser
```

Type check, lint, production build, **287 unit/component tests across 28 files** and **128 Chrome checks at normal/Retina pixel densities** pass. The full browser regression includes the existing connection/query/creation/exploration/appearance/force-layout workflows. The existing Vite chunk-size advisory remains.

Native-driver tests cover UUID versions/canonicalization/lists, malformed inputs, every byte value, subviews, empty bytes versus removal, and type distinction from strings/integer lists/vectors. All six vector types have metadata-only display and full-content equality checks. A guarded 4096-coordinate buffer throws on coordinate access during display; a 1536-coordinate fixture exercises the real inspector. Same-size vectors with differing contents fail removal conflict checks. Native UUIDs, vectors, bytes and opaque values survive unrelated scalar/label saves and relationship replacement. Opaque removals fail before writes; invalid/unverified UUID patches issue no transaction.

Component tests exercise actual Needle controls, inline UUID/byte validation and focus, preservation of read-only fields, explicit byte removal/restoration, and long-value expansion/reset. Browser journeys use the real App, Needle and NVL with a disposable simulated driver. New journeys on nodes and relationships save/requery/reopen UUIDs, UUID lists and bytes, preserve vector metadata, explicitly convert a UUID-looking string, retain invalid drafts with focused visible errors, use keyboard type selection/expansion, verify bounded initial text and disable unsupported choices. These checks do not prove live Bolt/store round trips.

After placing the expansion action above the scrollable preview, the six new normal/Retina browser checks passed again. UUID/type-picker, byte-error and compact-vector screenshots were visually inspected; keyboard-selected UUID options stay within the browser viewport and validation errors remain visible beside the focused field.

## Pending live acceptance

Use a disposable or explicitly designated test database. Record server edition/version, store format, negotiated Bolt version and browser version. Enter credentials only in the connection dialog.

- [ ] On Neo4j 2026.08+ Enterprise/block or a supported Aura instance, connect with UUID support available. Save/requery UUID scalars and lists on a node and relationship; verify native types with `valueType`, exact values, uppercase canonicalization, nil/non-v4 UUIDs and empty lists. Confirm same-spelling strings stay strings until explicitly converted.
- [ ] Verify older/non-block databases leave UUID choices disabled while ordinary connection/query/editing works. Where metadata permission is denied, verify the explanation and native-stored-UUID fallback. Reconnect to another database and confirm capability state does not carry over. Verify an actual write-permission/constraint failure retains the UUID draft without partial changes.
- [ ] Save/requery byte arrays on nodes and relationships, including `00 7f 80 ff`, all byte values, empty bytes and explicit removal. Confirm the result is a native byte array rather than an integer list. Malformed input stays local with a visible focused error.
- [ ] Seed native vectors using a supported server, covering INT8/16/32/64 and FLOAT32/64 and a representative 1000+ dimension embedding. Confirm summary-only viewing, draft rows and captions, with no coordinate display or full-value action. Seed with Cypher/driver tools; the app intentionally has no vector editor.
- [ ] While native UUIDs/lists, vectors and bytes exist, save a scalar/label edit and rename a selected relationship type. Reread values and confirm exact preservation, endpoints/direction and reconciled relationship identity. Remove a vector after an external same-size content change and verify the conflict is reported.
- [ ] Exercise the full support matrix, including long string/list/byte previews and full-value access, keyboard menus, Save/Cancel and dirty-navigation protection. If a newer server produces an opaque placeholder, verify the upgrade hint, disabled property removal and preservation during unrelated saves.
