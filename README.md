# Neo4j Visual Editor

A static React/TypeScript application using Neo4j Needle, NVL, and the official Neo4j browser driver. The connection flow and single-workspace shell are implemented. Live Aura/self-managed acceptance checks are pending user testing.

## Local setup

Use Node.js 22.12+ (Node 24 LTS recommended) and npm.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite, then choose **Connect**. Enter the connection URL, optional database, username, and password. A blank database uses your default database; its resolved name and the reported server version appear after verification. This increment targets **Neo4j 2025.06+ with Cypher 25** and verifies it with the read-only statement `CYPHER 25 RETURN 1 AS connected`.

Reconnect opens the same form with non-secret details prefilled and the password blank. Submitting it closes the old driver and clears the graph scope. Disconnect or cancelling a pending connection closes the driver and clears connection-scoped state. Passwords stay in memory, clear from the form on submission/close, and must be re-entered to reconnect. Nothing is saved to browser storage.

The catalog, Cypher editor, empty NVL canvas, and inspector/appearance panel form one workspace. **Run is disabled until milestone 3.** Catalog queries, graph loading, and persisted edits are not implemented yet. Connection verification does not write to the database.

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

Browser tests use an installed Google Chrome and start a local server serving the production build. Run `npm run build` first. `npm run preview` serves `dist/` for manual inspection. Deployment needs only the static files in `dist/`; no application server is required.

See [the roadmap](documents/ROADMAP.md) for verified progress and [the architecture](documents/ARCHITECTURE.md) for dependency/API decisions and server compatibility limitations. `npm test` covers unit/component behavior; the browser suite checks the real driver failure/cancellation UI and NVL gestures. Successful live authentication and server compatibility remain manual checks until a designated test environment is available.
