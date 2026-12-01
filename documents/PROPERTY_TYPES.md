# Inspector property support

Implemented against JavaScript driver **6.3.2**, React **19.3.1**, Needle React **5.7.0** / base **5.4.3** and NVL **2.1.0**. Runtime versions remain pinned. The application requires Cypher 25 (Neo4j 2025.06+); newer native types have additional requirements below. Automated native-driver and simulated-database checks cover these behaviors; new live server acceptance is [pending](verification/milestone-12.md).

| Stored value | Viewing | Editing |
| --- | --- | --- |
| String | Quoted text, including blank strings | Text; no implicit UUID conversion |
| Boolean | `true` / `false` | Checkbox |
| Integer | Exact signed 64-bit decimal | Validated decimal; no JavaScript Number conversion |
| Float | Native number spelling, including special values | Finite double-precision numbers; existing nonfinite values remain preserved |
| Date | ISO date | Visual calendar; exact ISO for expanded years |
| Local Time / Zoned Time | Time, nanoseconds and offset where present | Native clock control and UTC-offset selector; exact ISO for full precision |
| Local DateTime / Zoned DateTime | Date/time, nanoseconds, offset and named zone where present | Calendar, clock and UTC-offset controls; exact ISO for full precision/zones |
| Duration | Exact native components | ISO duration components |
| Point | CRS/SRID and named coordinates | Cartesian or WGS-84, 2D/3D; unknown/inconsistent systems remain read only |
| UUID | Canonical UUID text and distinct type indicator | Canonical hex text with hyphens; any UUID version; capability gated |
| Homogeneous list | Ordered entries and element type | Add/edit/remove/reorder, including UUID, temporal and point entries; empty lists supported |
| Byte array | Byte count and hex pairs | Hex pairs with optional whitespace, encoded as `Int8Array`; blank means empty bytes |
| Native Vector | Only `Vector<coordinate type> · N elements` | Read only; explicit removal allowed after native content conflict checking |
| Driver `UnsupportedType` | Known name, minimum Bolt version and upgrade hint | Preserved; changing/removing the property requires a driver upgrade |

Long strings, lists and byte arrays start with a bounded preview. **Show full value** exposes all non-vector content; **Show less** restores the preview. Editing a long list still opens its complete ordered entry form. Native vectors never have a full-value action. Summaries also apply to graph captions and read-only draft rows.

The catalog covers the [stored property types and byte-array pass-through](https://neo4j.com/docs/cypher-manual/current/values-and-types/property-structural-constructed/). Null means property absence, rather than a stored value. Maps, nodes, relationships and paths are query/graph containers, not additional property editors. Stored lists cannot mix types, contain null, or nest containers; lists of native vectors and byte arrays are not offered. Numeric lists remain ordinary lists, even when used as embeddings. Narrow numeric widths are native vector coordinate types rather than separate scalar editors.

## UUID capability

[Native UUID storage](https://neo4j.com/docs/cypher-manual/current/values-and-types/uuid/) requires Neo4j **2026.08+**, Enterprise with block storage or a supported Aura instance, and a compatible client/protocol. On a sufficiently new server, connection inspection performs two optional read-only checks:

1. `SHOW DATABASES YIELD name, store WHERE name = $database RETURN store`, using the resolved database name, must report block storage.
2. `CYPHER 25 RETURN uuid('00000000-0000-0000-0000-000000000000') AS value` must return a native driver UUID.

No capability check writes data. A failed/unauthorized check leaves the connection usable with UUID choices disabled and an explanation in the draft. A native stored UUID or UUID list on the selected entity also proves support for that database/connection and enables those choices. Capabilities are scoped to the current connection and are never saved in browser storage. Write authorization and constraints still apply when saving; a rejected save retains the draft.

Selecting UUID explicitly converts valid text to a fresh native UUID. Existing UUID-looking strings retain their String type. UUID properties do not replace `elementId` identity.

## Vectors and unknown values

[Native vector storage](https://neo4j.com/docs/cypher-manual/current/values-and-types/vector/) requires Neo4j **2025.10+**, Enterprise/block or a supported Aura instance. All six coordinate types are recognized: `INT8`, `INT16`, `INT32`, `INT64`, `FLOAT32`, `FLOAT64`. Presentation reads only public type/length metadata; it never stringifies, copies, renders or logs vector coordinates. Explicit removal compares full native contents so equal-sized vectors with different values cannot evade conflict checking.

Unchanged native properties are omitted from Save parameters. Relationship type replacement copies untouched properties on the server. An opaque [`UnsupportedType`](https://neo4j.com/docs/javascript-manual/current/data-types/) contains metadata rather than a decoded payload: the app shows that limitation, never submits the placeholder, and blocks its removal because concurrent changes cannot be compared safely. Unrelated property/label saves and relationship type replacement preserve it.
