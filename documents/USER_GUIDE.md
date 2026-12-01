# User guide

Connect to Neo4j from the editor’s connection dialog. Setup, GitHub Pages deployment and connection requirements are in the [README](../README.md).

## Running Cypher

Enter one statement and choose **Run**, or press **Ctrl/⌘ + Enter**. Language directives and query text are preserved. Browser colon commands and multi-statement scripts are outside this release's scope.

**Query details** starts collapsed so the graph has more room while the Cypher field keeps its height. Expand it to see parameters, display/exploration limits, query help, detailed result messages and exploration feedback. A compact completion/progress label remains in the collapsed row. Errors, incomplete views, missing endpoints and available exploration follow-up actions expand the section automatically. You can collapse it again; opening/closing it preserves the query, parameters and display limits without executing a statement.

Inside Query details, open **Parameters and display limits** to supply an optional JSON object and change the default display budget of 1,000 nodes / 5,000 relationships. Ordinary JSON values are supported; non-finite numbers and integers outside ±9007199254740991 are rejected. For a larger precise integer, use a Cypher literal. Advanced driver-native parameter editors are deferred.

Nodes, relationships, paths, and graph entities nested in lists/maps are rendered. Relationship-only results load missing endpoint nodes through separate, parameterized reads. Mixed results identify omitted values; scalar-only, empty, and write-only results show the relevant success notice and available update counts. Successful queries replace the graph. Failed queries retain the previous successful graph and the entered query for correction.

Display caps limit retained entities and never rewrite your Cypher or stop result consumption. A truncated view is clearly identified. Increase the limits before a safe future read; repeating a write solely to expand its display can change your database again. **Refresh endpoints** retries only endpoint reads when some returned relationships cannot be drawn.

Run is disabled while a query/endpoint refresh is pending. Statements are never retried automatically. A transport failure or disconnect can leave a write outcome uncertain; check the database before manually repeating it. If a late final summary confirms completion, the app reports the previous connection's result counts without restoring its graph into the new workspace.

The graph uses a live force-directed layout: dragging a node influences its neighbors, and adding/removing nodes or relationships lets unpinned nodes reflow. Manually moved nodes stay pinned where you release them. Right-click any node and choose **Unpin** to let it move with the forces again; the action is available even for nodes that are already free. Clicking a node or creating one does not pin it. Pins last for the current graph view and survive relationship drawing and exploration. Pan, zoom, fit and selection remain available; force updates preserve your chosen camera. Native property values stay intact in memory. App-managed local/session storage excludes graph data, query parameters and credentials.

## Catalog, exploration and inspection

The database catalog loads labels and relationship types independently, with a refresh button for each. Clicking a label replaces the graph with up to 25 nodes of that exact label, subject to the current display budget. The sample is identified in Query details; it leaves your query text and parameters intact. Labels have stable colors shared by the catalog, graph and inspector.

Select a node or relationship to inspect its labels or type, exact `elementId`, properties and directed endpoints. Values carry type indicators; choose **Edit** to open a local draft. Integers retain all 64 bits; temporal, spatial, list and byte values have presentation formatters. Unrecognized native values stay intact and are identified as unsupported.

Double-click a node, choose **Expand** in its right-click menu, or use the inspector's Expand button to reveal directly connected relationships and neighbors in either direction. **Show all relationships** on the canvas reveals relationships between currently visible nodes. The node menu restricts that action to relationships incident to that node, including self-loops. Parallel relationships keep their own identities and direction.

**Show all relationships** loads every matching relationship in one action, with no 25-row page or display cap. The canvas action includes all relationships between the current visible nodes; the node action includes all incident relationships whose other endpoint is visible. No outside nodes are added. Successful reveal has no Load more step.

**Expand** requests up to 25 new relationships plus one lookahead because it can add new neighboring nodes. **Load more relationships** continues that expansion. **Exploration limits** configures the total budget used by expansion and visual creation, initially 1,000 nodes / 5,000 relationships and reset to your chosen query budget after a successful query. Show all relationships bypasses those limits. If a budget blocks expansion, increase it, apply it, then load more. Reducing limits does not remove existing entities. Existing positions are the starting point for further force movement; newly revealed relationships and neighbors can move connected nodes while the camera stays fixed. Use **Fit graph** when you want to include new nodes in the view.

**Dismiss** only hides the targeted entity. Dismissing a node also hides its visible incident relationships and keeps its neighbors. It makes no database call; later queries or exploration can reveal the data again. A query, dismissal or connection change invalidates older exploration responses. Right-click selects the entity under the pointer. For keyboard actions, focus the graph and press **Shift+F10**; Escape closes the menu. **Delete** opens a database-deletion confirmation.

In a node's right-click menu, **Clone** appears below the separator, immediately above the red **Delete** item. Clone immediately creates a separate node with the source's current stored labels and properties, selects it and places it nearby. Incoming/outgoing relationships are not copied; the new node remains free in the force layout until moved/pinned or connected. Unsaved drafts must be resolved first. Database constraints still apply: copying a unique property can reject the clone, leaving the graph unchanged. An uncertain save uses the existing read-only reconciliation controls rather than automatically repeating the clone. Relationship menus have a red Delete item and no Clone action.

## Creating graph data

Creation saves immediately to the connected database. Right-click empty canvas and choose **Create new node** to save an unlabeled node with no properties at that position and select it. Use **Edit** to add labels and properties afterward.

To connect nodes, hover just outside a source node's edge and drag. A blue ring appears around the node when the pointer is in the relationship-drawing zone and creation is available. The dim arrow points from the source to its target. Drop on an existing node to save one outgoing `UNNAMED` relationship with no properties. Drop on empty canvas to create an unlabeled, empty target node and its relationship in one transaction. The saved relationship is selected. Parallel relationships and self-loops are supported; separate gestures create separate relationships. Dragging a node's body moves it through the live layout without writing graph data.

Press **Escape**, release outside the canvas, or leave the browser window to abandon an unfinished draw. No write occurs for an abandoned gesture. Previews disappear on drop and the original graph remains while saving; confirmed entities appear only after completion. Errors retain the previous graph. Query, exploration, Dismiss and additional creation are blocked while a save is pending; pan, zoom, selection and disconnect remain available. Drawing temporarily pauses force movement so source, target and previews stay steady; forces resume after drop or cancellation. Created-node coordinates seed the layout once, then nodes move with the forces. Creation checks available exploration display capacity before writing. If necessary, increase/apply those limits first.

An interrupted save may already have committed. The app never retries creation automatically and pauses further creation until verification. **Check saved entities** performs only reads using entity identifiers received before the failure; a positive result reconciles saved data. Missing entities or a failed read do not prove rollback. If no identifiers were received, inspect the database with a safe query, then use **I checked the database**. Queries stay available for that verification. A confirmed creation from an old connection is reported without restoring its graph into the current workspace. No database undo is provided.

The **Gesture demo** link opens the preserved milestone-1 fixture at `?demo`, isolated from database connections. Drag a node body to move it or its edge to draw; drop on a node/empty space; Escape cancels. All demo changes stay in memory.

## Editing and deleting graph data

Choose **Edit** in the inspector. Add/remove node labels, replace the selected relationship’s type, and add/remove or edit typed properties. Label/type pickers search case-insensitive prefixes and preserve exact spelling. Press Enter to accept the exact typed name, or use Arrow Down/Up and Enter to select a suggestion. Escape closes the picker. New and case-distinct names are allowed. Labels have no rename action. Relationship type replacement affects only the selected edge and may give it a new `elementId`.

Double-click a relationship to open its focused type editor. Press Enter to save the type immediately, or use **Save type**; Escape cancels. Suggestions use the same prefix search. This edits only that relationship’s type and protects any unsaved inspector draft before opening. Failed saves retain the entered name and show the error in the dialog. Normal inspector name selections remain local until **Save**.

Property types are explicit: String (including blank), Boolean, signed 64-bit Integer (entered exactly), finite Float, Date, LocalTime, Time, LocalDateTime, DateTime, Duration, four Point variants, UUID where supported, Bytes, and List. Invalid values show an error beside the input immediately; Save focuses and scrolls to the first invalid field. Missing properties differ from blank, zero and false. To change a property key, remove it and add the new key. Long values start with a preview: **Show full value** reveals the complete non-vector content and **Show less** restores the preview.

For **UUID**, enter 8-4-4-4-12 hexadecimal digits separated by hyphens, such as `00112233-4455-6677-8899-aabbccddeeff`. Uppercase hex is accepted and displayed canonically after Save; any UUID version is allowed. A UUID-looking String stays a String unless you explicitly select UUID. UUID also appears in list element choices. Disabled UUID choices have an explanation in the draft; the app checks database/transport capabilities without writing data. See the [property support matrix](PROPERTY_TYPES.md) for requirements and the existing-native-UUID fallback when metadata access is restricted.

For **Bytes**, enter complete hexadecimal pairs, for example `00 7f 80 ff`, with optional spaces or newlines. The display includes the byte count; values `80`–`ff` retain their exact bits. Leaving the editor blank saves an empty byte array. **Remove property** deletes the property. Byte arrays are distinct from Integer lists and have no nested list editor.

Native **Vector** properties are read only and show only a summary such as `Vector<FLOAT32> · 1536 elements`. Their coordinates never expand in the inspector or captions. Unrelated saves preserve them. Explicit vector removal checks native contents for concurrent changes. Unknown point systems and other unsupported values also stay read only and preserved. Opaque driver placeholders show known type/protocol details and an upgrade hint; their Remove action is disabled until a compatible driver can decode and compare the payload.

Choose **List** under a property's type, then choose its **Element type** from the supported scalar types. Each list uses one type for all entries; Date and DateTime, for example, are distinct types. Changing a scalar to List wraps its current value as the first entry. Use **Add entry**, **Remove**, **Up** and **Down** to edit the ordered list. Integer entries retain the full signed 64-bit range; Float entries retain their float type even when entered as `1` or `0`. Type changes are explicit; changing to Boolean initializes entries other than `true`/`false` to false. To switch back to a scalar, keep at most one entry first, so other entries are not silently dropped.

Removing the last entry keeps the property as **[]**; use **Remove property** to remove the property itself. Empty lists have no element type recoverable from the driver value: reopening an empty list starts with String selected, and you can choose the type for new entries. This choice adds no hidden database metadata. Null entries, mixed types and nested lists/maps are not offered as property values. Literal text such as `null` or `[1, 2]` is valid in a String entry and stays text. List edits remain local until Save and participate in Cancel and unsaved-draft protection. Editing a scalar leaves existing lists untouched.

Date/time properties and list entries have visual controls: click the date field to open a calendar (with month/year selection), use the clock control for hours/minutes/seconds, and select a UTC offset for zoned types. The clock uses the browser's native time selector styled through Needle; its appearance follows the browser/platform. Changes remain a local draft until **Save**. Calendar changes retain the time, fractional seconds, offset and any named zone; clock changes retain fractional seconds. Values are not converted to the browser's timezone.

**Exact value** opens the full ISO input for nanosecond precision, named zones, second-resolution offsets and dates beyond the calendar's years 0001–9999. Up to **nine fractional second digits** are retained, including when using the visual controls. Invalid exact fields are revealed and focused on Save. Durations keep their ISO editor. These exact formats apply to both scalars and list entries:

| Type | Example | Meaning |
| --- | --- | --- |
| Date | `2028-02-29` | Calendar date; signed expanded years such as `+10000-01-01` are accepted. |
| LocalTime (no zone) | `12:30:00.123456789` | Wall-clock time without a timezone. |
| Time (zoned) | `12:30:00.123456789+01:00` | Time with an explicit UTC offset. |
| LocalDateTime (no zone) | `2026-11-30T12:30:00.123456789` | Date and wall-clock time without a timezone. |
| DateTime (zoned) | `2026-11-30T12:30:00.123456789+01:00[Europe/Stockholm]` | Date/time with an explicit offset and optional named timezone. |
| Duration | `P1M2DT3.123456789S` or `-PT0.5S` | Calendar months/days and elapsed seconds/nanoseconds; negative amounts are allowed. |

Times require hours, minutes and seconds. Offsets accept `Z` or `±HH:mm[:ss]`, within ±18:00. A named DateTime zone must agree with the supplied offset at that date/time. During a daylight-saving overlap, the offset selects the occurrence; a time inside a daylight-saving gap is rejected. Enter the offset explicitly, including when using a named zone. Browser timezone rules validate the zone/offset; Neo4j remains authoritative. Named-zone validation is limited to the browser's calendar range; offset-only DateTime and local/date types support the wider driver year range.

Durations accept signed whole years/months/weeks/days/hours/minutes, and seconds with up to nine fractional digits. A leading minus negates the entire duration; individual components may also be negative. Fractional calendar units such as `P0.5M` must be expressed using the resulting whole calendar/second components. Calendar months/days are kept separate from seconds, never approximated into elapsed time by the editor. The display may normalize units or signs after Save while preserving the native components. Invalid dates, times, offsets or excess precision stay local until corrected; failed saves keep the draft. Untouched temporal values are preserved even if their original representation is outside these editor input formats.

For spatial properties, choose a **Point** variant in the property's Type picker, or in a list's Element type picker:

| Type choice | CRS / SRID | Coordinate fields |
| --- | --- | --- |
| Point: Cartesian 2D | `cartesian` / `7203` | X, Y, in your data's units |
| Point: Cartesian 3D | `cartesian-3d` / `9157` | X, Y, Z, in your data's units |
| Point: WGS-84 2D | `wgs-84` / `4326` | Longitude (degrees), Latitude (degrees) |
| Point: WGS-84 3D | `wgs-84-3d` / `4979` | Longitude (degrees), Latitude (degrees), Height (meters) |

Longitude is east/west and must be between −180 and 180; latitude is north/south and must be between −90 and 90. The editor rejects out-of-range longitude instead of letting the server wrap it to another value. Height and Cartesian coordinates accept any finite double, including negative values. Coordinates use native 64-bit floating-point precision; after reload a value may use the shortest decimal spelling of that same double. Invalid or missing coordinates show an error beside the affected axis and remain local drafts.

Each point list uses one coordinate system and dimension for every entry, with the usual Add/Remove/Up/Down and empty-list controls. Changing CRS reuses the entered numbers without a geographic transformation. Selecting a 2D variant removes the third coordinate when saved; selecting a 3D variant requires it. **Save** commits the point draft; **Cancel** restores the original value. Unknown or inconsistent native point systems remain read only and are preserved on unrelated saves. Moving, pinning, unpinning or reflowing graph nodes only changes the view; it never edits a stored point property.

**Save** commits only changed fields and labels in one transaction. **Cancel** discards the local draft. Selection changes, queries, dismissal, deletion and connection changes offer **Save changes**, **Discard changes**, or **Cancel action** when a draft is dirty. Browser reload/close uses the browser’s own leave-page prompt. Drawing is paused while a draft is open. Save/delete requests serialize with queries and visual creation; competing actions are disabled while pending.

A save refetches the entity to detect observed changes to edited fields. Unrelated current properties and labels are retained. This is not a collaborative locking/version scheme: changes racing the final write can still conflict. Failed saves keep the draft and show the error/code. **Reload entity and discard draft** explicitly replaces the draft with the latest accessible entity. If a commit acknowledgement is lost, no write is retried; verify through reads or a safe query, then acknowledge **I verified the database** before another inspector mutation or creation. A missing read cannot prove rollback.

**Delete** in an entity’s context menu or inspector requires confirmation. Node deletion uses `DETACH DELETE`, removing all incident relationships, including hidden ones; neighboring nodes stay. Relationship deletion removes only that edge and preserves endpoints. Visible maps change after confirmed commit. **Dismiss** continues to hide entities without database writes. Metadata refreshes after confirmed visual creation, inspector saves and deletion. There is no database undo.

The user verified the initial-release workflows against Aura Free on Neo4j 2026.10. See [release verification](verification/milestone-8.md) for the environment matrix and the distinction between live user checks and automated simulated-driver checks.

## Appearance

The right-side **Appearance** panel lets you choose a label, set its color using presets or a six-digit hex value, and use either a property value or the label name as its caption. Changes apply immediately to the graph and label chips without saving to Neo4j, discarding inspector drafts, moving settled nodes or resetting the camera. The panel scrolls independently of the graph.

Move labels up or down in **Label priority**; the highest matching label controls both color and caption for a multi-label node. Explicit ranks come first, followed by newly discovered/unconfigured labels in deterministic alphabetical order. Default styles keep the existing stable label colors and use the `name` property. Missing, blank or unsupported caption values fall back to the controlling label. Zero, false and exact Neo4j integers remain meaningful captions; native values stay intact. Unlabeled nodes always use neutral gray and “Unlabeled”.

Preferences restore after reconnect/reload and belong to the normalized connection URL and **resolved database**, so a blank home-database choice and its explicit name share settings. Different endpoints/databases remain separate. Preferences are shared across accounts using the same database in this browser; no username is stored. Only label names, chosen colors, caption-property keys and explicit ranks are saved, never property values, graph maps, entity IDs, queries or credentials. **Use default style** resets one label’s color/caption; **Reset appearance** resets this database’s styles and priority.

Corrupt or unsupported saved versions use defaults with a notice. If browser storage is blocked or full, styling keeps working in memory and a notice explains that it will not persist. See [milestone 7 verification](verification/milestone-7.md).
