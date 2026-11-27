# Neo4j Visual Editor

A static React/TypeScript application using Neo4j Needle, NVL, and the official Neo4j browser driver. Connect to a database, run Cypher, and explore its graph results in one workspace. See the verification records for automated evidence and remaining live checks.

## Local setup

Use Node.js 22.12+ (Node 24 LTS recommended) and npm.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite, then choose **Connect**. Enter the connection URL, optional database, username, and password. A blank database uses your default database; its resolved name and the reported server version appear after verification. This increment targets **Neo4j 2025.06+ with Cypher 25** and verifies it with the read-only statement `CYPHER 25 RETURN 1 AS connected`.

Reconnect opens the same form with non-secret details prefilled and the password blank. Submitting it closes the old driver and clears the graph scope. Disconnect or cancelling a pending connection closes the driver and clears connection-scoped state. Passwords stay in memory, clear from the form on submission/close, and must be re-entered to reconnect. Nothing is saved to browser storage.

The catalog, Cypher editor, NVL canvas, and inspector/appearance panel form one workspace. Connection verification only reads from the database. Custom Cypher runs exactly as entered and can write to your database.

## Running Cypher

Enter one statement and choose **Run**, or press **Ctrl/⌘ + Enter**. Language directives and query text are preserved. Browser colon commands and multi-statement scripts are outside this release's scope.

Open **Parameters and display limits** to supply an optional JSON object and change the default display budget of 1,000 nodes / 5,000 relationships. Ordinary JSON values are supported; non-finite numbers and integers outside ±9007199254740991 are rejected. For a larger precise integer, use a Cypher literal. Advanced driver-native parameter editors are deferred.

Nodes, relationships, paths, and graph entities nested in lists/maps are rendered. Relationship-only results load missing endpoint nodes through separate, parameterized reads. Mixed results identify omitted values; scalar-only, empty, and write-only results show the relevant success notice and available update counts. Successful queries replace the graph. Failed queries retain the previous successful graph and the entered query for correction.

Display caps limit retained entities and never rewrite your Cypher or stop result consumption. A truncated view is clearly identified. Increase the limits before a safe future read; repeating a write solely to expand its display can change your database again. **Refresh endpoints** retries only endpoint reads when some returned relationships cannot be drawn.

Run is disabled while a query/endpoint refresh is pending. Statements are never retried automatically. A transport failure or disconnect can leave a write outcome uncertain; check the database before manually repeating it. If a late final summary confirms completion, the app reports the previous connection's result counts without restoring its graph into the new workspace.

The graph uses a force-directed layout and supports pan, zoom, fit, node dragging, and selection. Native property values stay intact in memory. No graph data, query parameters, or credentials are persisted to browser storage.

## Catalog, exploration and inspection

The database catalog loads labels and relationship types independently, with a refresh button for each. Clicking a label replaces the graph with up to 25 nodes of that exact label, subject to the current display budget. The sample is identified in the status area; it leaves your query text and parameters intact. Labels have stable colors shared by the catalog, graph and inspector.

Select a node or relationship to inspect its labels or type, exact `elementId`, properties and directed endpoints. Values are read only and carry type indicators. Integers retain all 64 bits; temporal, spatial, list and byte values have presentation formatters. Unrecognized native values stay intact and are identified as unsupported. Editing follows in a later milestone.

Double-click a node, choose **Expand** in its right-click menu, or use the inspector's Expand button to reveal directly connected relationships and neighbors in either direction. **Show all relationships** on the canvas reveals relationships between currently visible nodes. The node menu restricts that action to relationships incident to that node, including self-loops. Parallel relationships keep their own identities and direction.

Each exploration action requests up to 25 new relationships plus one lookahead to detect more results. **Load more relationships** continues by excluding already visible edges. **Exploration limits** configures the total visible graph budget, initially 1,000 nodes / 5,000 relationships and reset to your chosen query budget after a successful query. If a budget blocks growth, increase it, apply it, then load more. Reducing limits does not remove existing entities. Settled nodes keep their positions as new neighbors settle around them; exploration preserves the camera. Use **Fit graph** when you want to include new nodes in the view.

**Dismiss** only hides the targeted entity. Dismissing a node also hides its visible incident relationships and keeps its neighbors. It makes no database call; later queries or exploration can reveal the data again. A query, dismissal or connection change invalidates older exploration responses. Right-click selects the entity under the pointer. For keyboard actions, focus the graph and press **Shift+F10**; Escape closes the menu. Delete remains disabled until the deletion milestone.

## Creating graph data

Creation saves immediately to the connected database. Right-click empty canvas and choose **Create new node** to save an unlabeled node with no properties at that position and select it. Inspector editing follows in milestone 6.

To connect nodes, hover just outside a source node's edge and drag. The dim arrow points from the source to its target. Drop on an existing node to save one outgoing `UNNAMED` relationship with no properties. Drop on empty canvas to create an unlabeled, empty target node and its relationship in one transaction. The saved relationship is selected. Parallel relationships and self-loops are supported; separate gestures create separate relationships. Dragging a node's body only moves it in this view.

Press **Escape**, release outside the canvas, or leave the browser window to abandon an unfinished draw. No write occurs for an abandoned gesture. Previews disappear on drop and the original graph remains while saving; confirmed entities appear only after completion. Errors retain the previous graph. Query, exploration, Dismiss and additional creation are blocked while a save is pending; pan, zoom, selection and disconnect remain available. Creation waits for layout to settle and checks available exploration display capacity before writing. If necessary, increase/apply those limits first.

An interrupted save may already have committed. The app never retries creation automatically and pauses further creation until verification. **Check saved entities** performs only reads using entity identifiers received before the failure; a positive result reconciles saved data. Missing entities or a failed read do not prove rollback. If no identifiers were received, inspect the database with a safe query, then use **I checked the database**. Queries stay available for that verification. A confirmed creation from an old connection is reported without restoring its graph into the current workspace. No database undo is provided.

The **Gesture demo** link opens the preserved milestone-1 fixture at `?demo`, isolated from database connections. Drag a node body to move it or its edge to draw; drop on a node/empty space; Escape cancels. All demo changes stay in memory.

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
