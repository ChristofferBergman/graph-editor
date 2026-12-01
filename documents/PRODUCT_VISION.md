# Product vision: Neo4j Visual Editor

## Purpose

Provide a focused tool for editing a real Neo4j graph visually. A user should be able to query a graph, reveal relevant neighbors, create nodes and connections, and edit their labels, types, and properties without writing mutation queries.

The app combines Browser's query-driven exploration with a single graph workspace similar in structure to Bloom. The attached Browser screenshots establish visual references for the connection dialog, label/type sidebar, canvas, context menus, and inspector. They do not require reproducing Browser's full interface.

The initial audience is a technical user working directly with a database they can access. Neo4j remains the source of truth and enforces permissions and constraints.

## Product boundaries

The application is a static frontend written in React and TypeScript, using Needle and NVL. It connects directly from the user's browser to Neo4j. There is no application backend and no APOC dependency.

Support automatic static deployment through GitHub Pages when `main` is pushed, with build/test checks before publication and Vite asset paths matching the configured Pages URL. Neo4j credentials are entered at runtime, never included in the deployment. Local development and other static hosts remain supported.

The interface has a connection/status area, one Cypher editor, a database metadata sidebar on the left, one central NVL graph, and an inspector/style panel on the right. Use Needle's components, spacing, typography, focus states, and tokens. Favor a clear desktop experience with resizable or collapsible panels where practical.

Only graph query results are visualized. Status messages, errors, and the selected entity's property editor remain available. There are no table/raw result modes, stacked result cards, or workspace tabs.

## Connection

The connection dialog contains URL, optional database, username, and password. A blank database means the user's default database. Support Aura and self-managed instances, including localhost. Show connecting, connected, disconnected, and failed states and provide Disconnect/Reconnect actions.

Remember the last submitted URL and database in browser local storage, preserving a blank default-database choice. Restore those fields after reload without automatically connecting. The app keeps credentials in memory and never persists usernames, passwords or tokens in app storage. Support standard password-manager autofill and offer credentials to the browser’s password manager after a verified connection where supported; the browser controls consent, storage and prompts. A disconnect clears the current graph, selection, and active authentication without deleting the user’s remembered URL/database or password-manager entries. Connection failures should explain the reported problem without exposing secrets.

## Query workflow

Users can submit any individual Cypher statement the connected server accepts, including writes and administration statements permitted to that user. Preserve the exact query and its directives. Browser-specific colon commands and multi-statement scripts are outside the initial scope.

Support a basic optional parameter map so queries containing parameters can run. Input validation of that map happens before submission; specialized temporal/spatial parameter editors are deferred.

Prioritize the graph canvas and preserve the Cypher field's height. Group the controls and messages between them into a single Query details section, collapsed initially: parameters/display limits, query instructions, detailed query status and exploration feedback/limits. Keep a compact progress/completion label visible. Expand automatically for errors, incomplete results, missing endpoints or exploration follow-up actions. Collapsing details must preserve draft query/settings and must not run a query or reset the graph/camera. The central column and independently scrolling inspector fit smaller desktop viewports without a fixed 640-pixel content floor.

| Outcome | Required behavior |
| --- | --- |
| Nodes, relationships, or paths returned | Extract and display graph entities, including entities nested in lists or maps. Deduplicate by entity identity. |
| Graph entities mixed with scalar values | Display the graph and state that other returned values were omitted. |
| Only scalar or other non-graph values | Show “This result cannot be shown as a graph.” |
| No records | Show a successful empty-result notice. |
| Successful write without returned graph | Show success and available update counts; do not imply the write failed because no graph was returned. |
| Error | Show the Neo4j message and code when available, retaining the submitted query for correction. |

A successful submitted query replaces the active graph with its extracted graph, which may be empty. A failed query retains the last successful graph, clearly associated with its previous result. Exploration actions merge into the active graph. Display limits must be explicit and configurable; never silently rewrite user Cypher to enforce them.

## Metadata and appearance

Fetch database labels using `CALL db.labels()` and relationship types using `CALL db.relationshipTypes()`. These lists represent metadata reported by the database, not merely names present in the current view. Show loading/error/refresh states. Database-wide counts and a property-key sidebar are not required initially.

Assign each label a stable default color and use that same color in the sidebar and graph. Clicking a label executes the equivalent of `MATCH (n:LABEL) RETURN n LIMIT 25`, with safe handling of the actual label name, replacing the current graph.

The right panel offers label styling: color presets/custom hex, a caption property or the label name, and explicit priority for nodes with multiple labels. The highest-priority applicable label controls the node's color and caption configuration. Default captions use `name`; missing, blank or unsupported values fall back to that label's name. Zero, false and exact native integers remain meaningful values. Unlabeled nodes have a fixed neutral style and a visible “Unlabeled” caption. Explicit ranks come first, then newly discovered or unconfigured labels sort deterministically by name. Changes apply immediately without disturbing positions, pins, the camera or unsaved inspector edits. Reset a label's style or all appearance settings for the active database.

Save visualization settings in versioned browser local storage, scoped to the normalized connection URL and resolved database. Accounts using the same endpoint/database in this browser share appearance preferences without storing usernames. Settings affect presentation only. A style editor never changes database labels or properties. Corrupt/unsupported preferences fall back to defaults; blocked or full storage leaves the editor usable with an explanatory notice and in-memory changes.

## Exploration and context menus

Single-click selects a node or relationship and shows its details in the right panel. Double-click a relationship to open a focused type editor with prefix suggestions; Enter saves that relationship’s type immediately, and Escape cancels. Protect an existing dirty inspector draft before opening it. Clicking empty canvas clears selection, subject to handling an unsaved draft. Double-clicking a node expands it. Provide pan, zoom, and fit-to-view controls. Keep the force layout live: dragging a node affects its unpinned neighbors, and added/removed relationships change the layout. Only manually dragged nodes stay pinned at their release positions. Every node context menu offers Unpin, whether the node is pinned or free, releasing only that node back into the simulation. Clicking, creating or merely settling nodes never pins them. Manual pins survive exploration and drawing completion/cancellation in the current graph view; replacing or clearing the view discards them. Layout updates preserve the user’s camera and never trigger an unsolicited refit.

| Right-click target | Menu actions |
| --- | --- |
| Empty canvas | Show all relationships; Create new node |
| Node | Expand; Dismiss; Unpin; Show all relationships; Delete |
| Relationship | Dismiss; Delete |

Context actions target the entity under the pointer. Expanding reveals directly connected relationships and neighbor nodes in either direction. Canvas “Show all relationships” reveals relationships whose two endpoints are already visible. The node version reveals only relationships between that node and other visible nodes, including its self-loops. These operations use `elementId` and merge without duplicates. Both Show all relationships scopes load every matching relationship in one action, bypassing page and display limits while keeping both endpoints inside the current visible-node snapshot. Expand can introduce new neighbors and respects documented expansion/display limits; if limited, clearly say that the view is incomplete and provide a way to request more.

Dismiss never changes the database. Dismissing a node hides it and its visible incident relationships; neighboring nodes remain. Dismissing a relationship hides only that relationship. A later query or exploration action may reveal dismissed data again.

## Creation

Canvas “Create new node” immediately saves one node with no labels and no properties, displays it near the chosen location, and selects it.

Node context menus offer Clone below the separator, immediately above Delete. Clone saves a new disconnected node with the source's current stored labels and properties, places it nearby and selects it. It copies no incoming/outgoing relationships or view pins. Copy native properties inside Neo4j so opaque or read-only values remain intact. Respect constraints and dirty-draft protection; a rejected clone creates nothing, and an uncertain result must not trigger an automatic retry. Delete menu items are red for nodes and relationships and retain their existing confirmation behavior.

Dragging from a node's edge starts relationship drawing. When creation is available, hovering in that drawing zone shows a circle around the node to indicate what a drag will do. Clear the circle when leaving the zone or starting a gesture. Dragging the body continues to move the node rather than creating data. Show a dim directional arrow and, over empty canvas, the prospective target node. Dropping on an existing node creates one outgoing relationship from the source to that target. Dropping on empty canvas creates an unlabeled node and the connecting relationship together. New relationships have type `UNNAMED` and no properties.

Pause force movement only for an active drawing preview, resuming after completion or cancellation. Saved creation coordinates are initial placement seeds, not permanent pins. The preview is temporary until persistence succeeds. An abandoned drag or Escape creates nothing. On failure, remove the preview and show the error. Avoid duplicate writes from repeated completion events. Allow parallel relationships and self-loops where supported by the interaction and server; never silently merge intentional new relationships with existing ones.

## Inspector and saving

Selecting a node displays its labels, properties, and read-only `elementId`. Selecting a relationship displays its single type, direction/endpoints, properties, and read-only `elementId`.

Node labels may be added and removed. There is no label rename action. A selected relationship's type may be renamed, affecting only that relationship. A relationship cannot have no type or multiple types.

When adding a label or entering a replacement relationship type, offer existing names whose prefix matches the typed text case-insensitively. Preserve the stored spelling of selected suggestions. Users can also enter a new name; do not force uppercase, lowercase, or title case. Matching ignores case, but database names retain their case-sensitive identity. Existing labels on the node should not be offered as duplicate additions. Support keyboard navigation, selection, and escape, with an explicit new-name option where appropriate. Enter accepts a highlighted suggestion; when none is highlighted, it accepts the exact typed spelling, including a new or case-distinct name. Normal inspector selections remain a local draft until Save.

Property editing supports adding a key/value, changing a value or supported type, and removing a property. Key renaming may be implemented as atomic remove/add with duplicate-key validation. Initially provide dedicated editors for string, boolean, signed 64-bit integer, and float, with explicit type selection. Show invalid primitive values beside the affected field and focus/scroll to the first invalid field on Save. Blank string, missing property, false, and zero must remain distinct. Property removal is explicit; null is not a stored property value.

Typed list editing supports homogeneous lists of primitive values, dates, local/zoned times and datetimes, durations, spatial points and native UUIDs where supported on nodes and relationships, with an explicit element type and controls to add, edit, remove and reorder entries. These types also have scalar editors. Preserve nanosecond precision, offsets, named zones and exact duration components; distinguish local from zoned types. Point editors distinguish Cartesian and WGS-84 in 2D/3D with explicit CRS/SRID and X/Y/Z or Longitude/Latitude/Height labels. Point lists use one CRS and dimension. Stored coordinates remain independent of graph layout positions. Empty lists remain properties until explicitly removed. Invalid entries stay local and have inline errors. Null elements, mixed types and nested lists/maps are not valid stored property lists. Existing unsupported values are shown with a type indicator and preserved unchanged. Explicit removal requires reliable conflict checking; opaque driver placeholders require a driver upgrade first. Unsupported values cannot be silently converted to strings or overwritten by saving another field.

Every supported stored property type has an inspector display, subject to the [property support matrix](PROPERTY_TYPES.md). Native UUIDs and homogeneous UUID lists are editable where supported; UUID-looking strings remain strings unless the user explicitly changes their type. Keep byte arrays simple: hexadecimal byte pairs, a byte count and basic editing. Native vectors are intentionally read only and display only their coordinate type and element count, for example `Vector<FLOAT32> · 1536 elements`; never expand their elements into the inspector, captions or logs. Ordinary numeric lists remain lists. Keep full non-vector values accessible, using expandable/bounded presentation for long content where needed. A value the driver cannot decode must show its known type/support information and a clear limitation, not a fabricated value. Preserve all read-only native values during unrelated saves. These changes do not introduce general table/raw query results or alter `elementId` identity.

Date/time scalar and list editors offer visual calendars and clock controls with an explicit UTC-offset selector for zoned types. Retain the exact ISO editor for precision, named zones and dates outside the visual calendar's range. Visual selection must preserve unedited time/date components, nanoseconds and timezone information. Duration values retain their component-aware ISO editor.

Inspector edits form a local draft. Save validates and commits all changes for that entity atomically; Cancel discards the draft. Keep the draft after a failed Save. When another action would discard a dirty draft, offer Save, Discard, or Cancel that action. Creation gestures and confirmed deletion persist immediately; appearance settings save locally without a database Save button.

## Deletion

Delete is available both in entity context menus and in the inspector. Require a confirmation distinct from Dismiss.

- A node uses `DETACH DELETE`: delete the selected node and all incident relationships, including relationships not currently displayed. Never delete its neighbors.
- A relationship uses `DELETE`: delete only that relationship, preserving both endpoint nodes.

The confirmation explains this scope. On success, remove the affected visible entities and clear invalid selection. On failure, retain committed graph state and show the error. Database undo is deferred; do not display a misleading Undo control copied from the screenshots.

## Initial release and later work

The initial release includes connection, custom queries, graph extraction, exploration, metadata/style editing, node/relationship creation, deletion, labels/type editing with autocomplete, primitive property editors, and meaningful verification. Advanced property editors follow as separate working increments.

Outside the initial scope: database-wide label/type refactoring, database undo/redo, batch staged editing, multi-user live collaboration, automatic graph persistence in local storage, query-result exports, SSO, multiple workspaces, and Browser feature parity.

Success means a user can connect, find nodes, visually create and edit a connected subgraph, verify the persisted result by rerunning a query, and understand clearly which actions only change the view.

## Reference assets

| File | Reference |
| --- | --- |
| [Connection dialog](screenshots/browser-connection.png) | Connection fields and modal styling. |
| [Database sidebar](screenshots/browser-sidebar.png) | Metadata chips and Browser's overall visual language. |
| [Canvas context menu](screenshots/browser-canvas-menu.png) | Graph area and background context menu. |
| [Node inspector/menu](screenshots/browser-node-inspector.png) | Entity details and node context menu. |
| [NVL wrapper](example/nvl-wrapper.tsx) | Drawing callbacks, gesture coordination, and Needle/NVL integration reference. |
