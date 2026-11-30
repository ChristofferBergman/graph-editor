# Milestone 2 verification

> Release update (2026-11-30): this file records the original implementation run. The user subsequently completed initial-release acceptance against Aura Free / Neo4j 2026.10. See [milestone 8](milestone-8.md) for current live/automated evidence, support limits and hosted-deployment status; the pending checklists below are historical.

Date: 2026-11-26. Environment: Node 24.22.1, npm 11.19.1, installed Google Chrome on macOS. The existing React/Needle/NVL/driver pins were retained; installed declarations and official driver connection/WebSocket documentation were checked.

## Implemented

Needle connection dialog with URL, optional database, username, and password; connecting/connected/disconnected/failed states; cancellation; reconnect with a new password; session/driver cleanup; resolved database and server version display; a single catalog/query/canvas/inspector shell. The real connection adapter verifies connectivity and executes one read-only Cypher 25 probe. No database writes or user queries are executed in this increment. Run remains disabled until milestone 3.

Connection/workspace generations clear scoped entities and selection, reject stale reads, and prevent late connection responses from reviving a disconnected or replaced connection. Passwords clear from the form on submission and close; only the active driver keeps its authentication token in memory. Errors redact password echoes. No storage persistence is added.

## Automated verification

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:browser
```

- Strict type checking and lint pass; all dependency declarations remain checked.
- 33 unit/component tests pass. They cover URL validation, TLS preservation, credential/error handling, default database resolution, lifecycle/session cleanup, connection and read races, workspace invalidation, UI reconnect/disconnect/cancel behavior, and Strict Mode cleanup, plus the existing drawing controller tests.
- Component and adapter tests use injected/mocked driver handles. They establish application behavior, not a successful live Neo4j connection. The component canvas is mocked; actual NVL rendering/drawing is verified separately in Chrome.
- 18 production-browser checks run at pixel ratios 1 and 2: eight connection/shell checks plus the ten existing NVL gesture checks. The connection checks cover the actual NVL empty canvas, one editor/workspace, dialog labels/password masking, URL validation, Escape/focus restoration, real-driver unreachable-endpoint errors, empty browser storage, no password in captured logs, and cancellation of a held WebSocket handshake. The held transport is a Playwright fixture, not a live Neo4j server.
- Screenshots retained here: [workspace](milestone-2-workspace.png), [connection form](milestone-2-dialog.png), [connection error](milestone-2-error.png). The error dialog is also checked at 1280×800 to ensure dismissal remains accessible.
- The build remains static HTML/CSS/JS/fonts plus the NVL worker. The existing large-bundle advisory remains (roughly 2.11 MB / 517 KB gzip main JS, 1.90 MB / 191 KB gzip CSS, and a separate 9 KB demo chunk). Bundle optimization is deferred.

## Manual live acceptance checklist

At delivery, the user planned to test connections on a new instance; no live environment was available to the agent. The roadmap's milestone-2 completion boxes were already checked when milestone-3 work began. The table below still awaits non-secret environment details. The automated evidence above establishes client behavior and does not substitute for live server checks. The checklist describes milestone 2's connection-only increment; Run is now enabled by milestone 3.

1. Run `npm run dev` and open Vite's local URL. Use an Aura and a self-managed localhost target running Neo4j 2025.06+ with Cypher 25. Test the HTTPS deployment/origin separately if applicable.
2. Choose Connect and enter the target URL/username/password. Leave Database blank. Confirm the dialog closes, status becomes Connected, and the expected actual database, server version, and Cypher 25 appear. No graph should load yet, and Run is disabled.
3. Reconnect with an explicit valid database. Confirm it is selected. Open Reconnect again: password must be blank. Cancel and confirm the existing connection remains ready.
4. Retry with an incorrect password, then an unavailable database. Confirm useful messages/codes, no stale Connected state, and a blank password after submission. Correct the values and reconnect successfully.
5. Disconnect. Confirm the target details disappear from the status/catalog, the graph remains empty, and a new Connect form has a blank password. Repeat connect/reconnect/disconnect and cancel a pending attempt; no late response should restore an old connection.
6. Check browser local/session storage and console output for credential persistence; passwords must be absent. Avoid sharing logs or screenshots that contain entered credentials. Record only non-secret test evidence below.

| Target | Server version | Browser / origin | Default + explicit database | Invalid credentials / unavailable DB | Disconnect / reconnect | Result |
| --- | --- | --- | --- | --- | --- | --- |
| Aura | Pending | Pending | Pending | Pending | Pending | Pending user test |
| Self-managed localhost | Pending | Pending | Pending | Pending | Pending | Pending user test |

Socket/session closure on disconnect is verified with driver mocks. Live closure and actual routed read-after-write behavior require live checks; write semantics and persisted edits are later milestones. No writes were attempted against an unspecified database.
