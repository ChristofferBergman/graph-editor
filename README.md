# Neo4j Visual Editor

A static React/TypeScript application using Neo4j Needle, NVL, and the official Neo4j browser driver. Connect to a database, run Cypher, and explore its graph results in one workspace. See the verification records for automated evidence and remaining live checks.

## Local setup

Use Node.js 22.12+ (Node 24 LTS recommended) and npm.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite, then choose **Connect**. Enter the connection URL, optional database, username, and password. A blank database uses your default database; its resolved name and the reported server version appear after verification. This increment targets **Neo4j 2025.06+ with Cypher 25** and verifies it with the read-only statement `CYPHER 25 RETURN 1 AS connected`.

The browser remembers the last submitted connection URL and database, including a blank default-database choice. Reload restores those fields without connecting automatically. App local storage contains those two fields and any appearance preferences you choose; usernames, passwords, tokens and graph data are excluded. Corrupt or blocked storage falls back to the defaults.

The login form supports password-manager autofill and offers verified username/password credentials to the browser’s password manager where supported. Your browser’s settings control save/update prompts and autofill. Use HTTPS or localhost for the explicit password-manager integration; other browsers can use their normal login-form handling. Saved credentials belong to the editor’s website origin, so check the selected account when switching Neo4j servers.

Reconnect prefills the current connection details. The password starts blank unless your password manager fills it. Submitting closes the old driver and clears the graph scope. Disconnect or cancelling a pending connection closes the driver and clears connection-scoped state. The form keeps its masked password while verifying, then clears it on failure or close. The app keeps authentication in memory and never writes it to local/session storage. See [connection preference verification](documents/verification/connection-preferences.md).

The catalog, Cypher editor, NVL canvas, and inspector/appearance panel form one workspace. Connection verification only reads from the database. Custom Cypher runs exactly as entered and can write to your database.

## Running Cypher

Enter one statement and choose **Run**, or press **Ctrl/⌘ + Enter**. Language directives and query text are preserved. Browser colon commands and multi-statement scripts are outside this release's scope.

Open **Parameters and display limits** to supply an optional JSON object and change the default display budget of 1,000 nodes / 5,000 relationships. Ordinary JSON values are supported; non-finite numbers and integers outside ±9007199254740991 are rejected. For a larger precise integer, use a Cypher literal. Advanced driver-native parameter editors are deferred.

Nodes, relationships, paths, and graph entities nested in lists/maps are rendered. Relationship-only results load missing endpoint nodes through separate, parameterized reads. Mixed results identify omitted values; scalar-only, empty, and write-only results show the relevant success notice and available update counts. Successful queries replace the graph. Failed queries retain the previous successful graph and the entered query for correction.

Display caps limit retained entities and never rewrite your Cypher or stop result consumption. A truncated view is clearly identified. Increase the limits before a safe future read; repeating a write solely to expand its display can change your database again. **Refresh endpoints** retries only endpoint reads when some returned relationships cannot be drawn.

Run is disabled while a query/endpoint refresh is pending. Statements are never retried automatically. A transport failure or disconnect can leave a write outcome uncertain; check the database before manually repeating it. If a late final summary confirms completion, the app reports the previous connection's result counts without restoring its graph into the new workspace.

The graph uses a live force-directed layout: dragging a node influences its neighbors, and adding/removing nodes or relationships lets unpinned nodes reflow. Manually moved nodes stay pinned where you release them. Right-click any node and choose **Unpin** to let it move with the forces again; the action is available even for nodes that are already free. Clicking a node or creating one does not pin it. Pins last for the current graph view and survive relationship drawing and exploration. Pan, zoom, fit and selection remain available; force updates preserve your chosen camera. Native property values stay intact in memory. App-managed local/session storage excludes graph data, query parameters and credentials.

## Catalog, exploration and inspection

The database catalog loads labels and relationship types independently, with a refresh button for each. Clicking a label replaces the graph with up to 25 nodes of that exact label, subject to the current display budget. The sample is identified in the status area; it leaves your query text and parameters intact. Labels have stable colors shared by the catalog, graph and inspector.

Select a node or relationship to inspect its labels or type, exact `elementId`, properties and directed endpoints. Values carry type indicators; choose **Edit** to open a local draft. Integers retain all 64 bits; temporal, spatial, list and byte values have presentation formatters. Unrecognized native values stay intact and are identified as unsupported.

Double-click a node, choose **Expand** in its right-click menu, or use the inspector's Expand button to reveal directly connected relationships and neighbors in either direction. **Show all relationships** on the canvas reveals relationships between currently visible nodes. The node menu restricts that action to relationships incident to that node, including self-loops. Parallel relationships keep their own identities and direction.

**Show all relationships** loads every matching relationship in one action, with no 25-row page or display cap. The canvas action includes all relationships between the current visible nodes; the node action includes all incident relationships whose other endpoint is visible. No outside nodes are added. Successful reveal has no Load more step.

**Expand** requests up to 25 new relationships plus one lookahead because it can add new neighboring nodes. **Load more relationships** continues that expansion. **Exploration limits** configures the total budget used by expansion and visual creation, initially 1,000 nodes / 5,000 relationships and reset to your chosen query budget after a successful query. Show all relationships bypasses those limits. If a budget blocks expansion, increase it, apply it, then load more. Reducing limits does not remove existing entities. Existing positions are the starting point for further force movement; newly revealed relationships and neighbors can move connected nodes while the camera stays fixed. Use **Fit graph** when you want to include new nodes in the view.

**Dismiss** only hides the targeted entity. Dismissing a node also hides its visible incident relationships and keeps its neighbors. It makes no database call; later queries or exploration can reveal the data again. A query, dismissal or connection change invalidates older exploration responses. Right-click selects the entity under the pointer. For keyboard actions, focus the graph and press **Shift+F10**; Escape closes the menu. **Delete** opens a database-deletion confirmation.

## Creating graph data

Creation saves immediately to the connected database. Right-click empty canvas and choose **Create new node** to save an unlabeled node with no properties at that position and select it. Use **Edit** to add labels and properties afterward.

To connect nodes, hover just outside a source node's edge and drag. A blue ring appears around the node when the pointer is in the relationship-drawing zone and creation is available. The dim arrow points from the source to its target. Drop on an existing node to save one outgoing `UNNAMED` relationship with no properties. Drop on empty canvas to create an unlabeled, empty target node and its relationship in one transaction. The saved relationship is selected. Parallel relationships and self-loops are supported; separate gestures create separate relationships. Dragging a node's body moves it through the live layout without writing graph data.

Press **Escape**, release outside the canvas, or leave the browser window to abandon an unfinished draw. No write occurs for an abandoned gesture. Previews disappear on drop and the original graph remains while saving; confirmed entities appear only after completion. Errors retain the previous graph. Query, exploration, Dismiss and additional creation are blocked while a save is pending; pan, zoom, selection and disconnect remain available. Drawing temporarily pauses force movement so source, target and previews stay steady; forces resume after drop or cancellation. Created-node coordinates seed the layout once, then nodes move with the forces. Creation checks available exploration display capacity before writing. If necessary, increase/apply those limits first.

An interrupted save may already have committed. The app never retries creation automatically and pauses further creation until verification. **Check saved entities** performs only reads using entity identifiers received before the failure; a positive result reconciles saved data. Missing entities or a failed read do not prove rollback. If no identifiers were received, inspect the database with a safe query, then use **I checked the database**. Queries stay available for that verification. A confirmed creation from an old connection is reported without restoring its graph into the current workspace. No database undo is provided.

The **Gesture demo** link opens the preserved milestone-1 fixture at `?demo`, isolated from database connections. Drag a node body to move it or its edge to draw; drop on a node/empty space; Escape cancels. All demo changes stay in memory.

## Editing and deleting graph data

Choose **Edit** in the inspector. Add/remove node labels, replace the selected relationship’s type, and add/remove or edit primitive properties. Label/type pickers search case-insensitive prefixes and preserve exact spelling. Press Enter to accept the exact typed name, or use Arrow Down/Up and Enter to select a suggestion. Escape closes the picker. New and case-distinct names are allowed. Labels have no rename action. Relationship type replacement affects only the selected edge and may give it a new `elementId`.

Double-click a relationship to open its focused type editor. Press Enter to save the type immediately, or use **Save type**; Escape cancels. Suggestions use the same prefix search. This edits only that relationship’s type and protects any unsaved inspector draft before opening. Failed saves retain the entered name and show the error in the dialog. Normal inspector name selections remain local until **Save**.

Property types are explicit: String (including blank), Boolean, signed 64-bit Integer (entered exactly), and finite Float. Invalid primitive values show an error beside the input immediately; Save focuses and scrolls to the first invalid field. Existing temporal, spatial, list, byte and other unsupported values remain read only and are preserved; they can be explicitly removed. Missing properties differ from blank, zero and false. To change a property key, remove it and add the new key.

**Save** commits only changed fields and labels in one transaction. **Cancel** discards the local draft. Selection changes, queries, dismissal, deletion and connection changes offer **Save changes**, **Discard changes**, or **Cancel action** when a draft is dirty. Browser reload/close uses the browser’s own leave-page prompt. Drawing is paused while a draft is open. Save/delete requests serialize with queries and visual creation; competing actions are disabled while pending.

A save refetches the entity to detect observed changes to edited fields. Unrelated current properties and labels are retained. This is not a collaborative locking/version scheme: changes racing the final write can still conflict. Failed saves keep the draft and show the error/code. **Reload entity and discard draft** explicitly replaces the draft with the latest accessible entity. If a commit acknowledgement is lost, no write is retried; verify through reads or a safe query, then acknowledge **I verified the database** before another inspector mutation or creation. A missing read cannot prove rollback.

**Delete** in an entity’s context menu or inspector requires confirmation. Node deletion uses `DETACH DELETE`, removing all incident relationships, including hidden ones; neighboring nodes stay. Relationship deletion removes only that edge and preserves endpoints. Visible maps change after confirmed commit. **Dismiss** continues to hide entities without database writes. Metadata refreshes after confirmed visual creation, inspector saves and deletion. There is no database undo.

The client paths are covered by simulated-driver tests. Server-side name/property syntax, persisted type replacement/rollback and deletion scope still need the [milestone-6 live checks](documents/verification/milestone-6.md) on a designated disposable database.

## Appearance

The right-side **Appearance** panel lets you choose a label, set its color using presets or a six-digit hex value, and use either a property value or the label name as its caption. Changes apply immediately to the graph and label chips without saving to Neo4j, discarding inspector drafts, moving settled nodes or resetting the camera. The panel scrolls independently of the graph.

Move labels up or down in **Label priority**; the highest matching label controls both color and caption for a multi-label node. Explicit ranks come first, followed by newly discovered/unconfigured labels in deterministic alphabetical order. Default styles keep the existing stable label colors and use the `name` property. Missing, blank or unsupported caption values fall back to the controlling label. Zero, false and exact Neo4j integers remain meaningful captions; native values stay intact. Unlabeled nodes always use neutral gray and “Unlabeled”.

Preferences restore after reconnect/reload and belong to the normalized connection URL and **resolved database**, so a blank home-database choice and its explicit name share settings. Different endpoints/databases remain separate. Preferences are shared across accounts using the same database in this browser; no username is stored. Only label names, chosen colors, caption-property keys and explicit ranks are saved, never property values, graph maps, entity IDs, queries or credentials. **Use default style** resets one label’s color/caption; **Reset appearance** resets this database’s styles and priority.

Corrupt or unsupported saved versions use defaults with a notice. If browser storage is blocked or full, styling keeps working in memory and a notice explains that it will not persist. See [milestone 7 verification](documents/verification/milestone-7.md).

## Direct browser connections

- **Aura:** use the instance's `neo4j+s://…databases.neo4j.io` URL and credentials, with the instance running and network access permitted. TLS uses the browser's trust store.
- **Local/self-managed:** for local development, serve the app at Vite's `http://127.0.0.1:5173` URL and use, for example, `neo4j://localhost:7687` (routing) or `bolt://localhost:7687` (direct). Enable the server's Bolt connector and make its advertised host/port reachable from the browser. Routing may reveal other advertised endpoints, which must also be reachable.
- The driver uses WebSockets, not the server's HTTP port (commonly 7474). Use the Bolt address (commonly 7687). HTTPS-hosted apps generally need an encrypted `+s` or explicitly chosen `+ssc` connection; browsers can block insecure WebSockets as mixed content. Browser/OS local-network permissions, firewalls, VPNs, and certificate trust can also block connections. A self-signed certificate may require explicit browser trust; `+ssc` does not override browser security restrictions.
- Supported schemes are `neo4j://`, `neo4j+s://`, `neo4j+ssc://`, `bolt://`, `bolt+s://`, and `bolt+ssc://`. The app preserves your TLS choice. Enter the database separately; URLs with credentials, paths, query parameters, or fragments are rejected. No application proxy or backend is used.

See the official [browser driver guide](https://neo4j.com/docs/javascript-manual/current/browser-websockets/) and [connection URI documentation](https://neo4j.com/docs/javascript-manual/current/connect-advanced/). Use [the milestone-2 checklist](documents/verification/milestone-2.md#manual-live-acceptance-checklist) to record your live tests without sharing passwords.

## Checks

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:browser
```

Browser tests use installed Google Chrome. They automatically run `build:browser-tests`, compiling the app and an isolated query fixture into ignored `dist-browser-tests/`, then serve that directory locally. The fixture supplies simulated database results to the real application and NVL; it does not establish live Neo4j behavior. `npm run build` creates the normal deployable `dist/` without that fixture. `npm run preview` serves `dist/` for manual inspection. Deployment needs only those static files; no application server is required.

See [the roadmap](documents/ROADMAP.md), [architecture](documents/ARCHITECTURE.md), [query verification](documents/verification/milestone-3.md), [exploration verification](documents/verification/milestone-4.md), and [creation evidence/manual checklist](documents/verification/milestone-5.md). Live database checks remain distinct from simulated-driver verification. Creation's persisted counts, direction and rollback still require a designated live test database.
