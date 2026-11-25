# Instructions for Codex

## Purpose and reading order

Build a standalone Neo4j visual graph editor. Users run Cypher, explore the resulting graph, and create, update, or delete graph data visually. Work in small, working increments rather than attempting the entire application at once.

Before implementation, read:

1. [Product vision](documents/PRODUCT_VISION.md).
2. [Architecture](documents/ARCHITECTURE.md).
3. [Roadmap](documents/ROADMAP.md).
4. The screenshots in `documents/screenshots/` and the supplied [NVL example](documents/example/nvl-wrapper.tsx).

The latest explicit user instruction takes precedence. Keep the documents consistent when a decision changes. The vision defines intended behavior, the architecture defines implementation boundaries, and the roadmap defines sequence and completion criteria. Resolve routine implementation details yourself and document consequential choices. Ask about an actual blocker or material product ambiguity rather than repeatedly seeking approval for ordinary development.

## Non-negotiable constraints

- Pure frontend: React and TypeScript, with static build output. No application server, API proxy, serverless function, or backend database for the app.
- Use Neo4j Needle components and design tokens for the interface, and Neo4j NVL for graph rendering and interaction.
- Connect directly to Neo4j using the official JavaScript driver in the browser.
- One query editor and one graph workspace. No result-card stream, workspace tabs, table results, or raw/text result viewers. Inspector property fields and status/error messages are required and are not alternative result viewers.
- Support Aura and self-managed connections, including a locally hosted database where the browser's networking and security rules allow it.
- Do not require APOC or private Neo4j packages.
- Use `elementId` strings for database entity identity in exploration and mutation operations. Do not use legacy numeric IDs or an application's `id` property.
- Execute custom Cypher as supplied, including writes and user-specified language directives. Do not add `LIMIT`, prepend a language directive, or rewrite arbitrary user queries.
- Node labels can be added and removed, never renamed. A relationship's single type can be renamed for that selected relationship only.
- Distinguish Dismiss from Delete. Node deletion uses `DETACH DELETE`; relationship deletion uses `DELETE`. Never delete neighboring nodes as a side effect.
- Completed creation gestures save immediately. Inspector changes remain a local draft until Save; Cancel discards the draft. No staged workspace transaction or database undo in the initial release.

## Implementation approach

Start with the first incomplete roadmap milestone unless instructed otherwise. Finish a usable vertical slice, verify it, and update the corresponding checkboxes. Subtask completion does not imply milestone completion. Keep all boxes unchecked until the described behavior exists and its acceptance criteria have been verified.

At the start, verify the compatible React, Needle, NVL, and driver versions from package metadata, official documentation, and installed declarations. Pin the selected dependency versions and commit the lockfile. Do not invent APIs or suppress type errors to make an unsupported integration appear to work.

The supplied NVL example contains internal imports such as `@nx/state`, `@nx/ui-primitives/nvl-control-button`, and `../utils`. It is reference material, not a module to import into the application. Adapt the drawing callbacks and interaction coordination using public dependencies and small local components. Preserve the original example unchanged. The early NVL spike must verify edge-drag creation and ghost previews against the actual installed version; report a missing capability precisely instead of substituting a different graph library or dropping the requirement.

Keep database access out of React components. Separate driver/session management, query operations, result extraction, typed property conversion, graph state, visualization mapping, and UI. Use a small explicit state model; do not add frameworks or abstraction layers without a concrete need.

## Data integrity and interaction rules

- Parameterize entity IDs and values. Use supported dynamic label/type/property syntax for names; any unavoidable identifier interpolation must go through one audited, tested escaping function.
- Return full entities where the application needs them for visualization. Generic query-writing advice about returning scalar fields must not prevent graph rendering or the required label-click query.
- Keep native driver values intact. Never flatten property values through JSON serialization or convert all integers to JavaScript numbers.
- Inspector saves apply only explicitly changed properties and labels, atomically. Never replace all properties from the form; doing so would lose unsupported values and concurrent additions.
- Relationship type changes must preserve endpoints, direction, and all properties. If implemented by transactional replacement, consume the new `elementId` and reconcile graph state and selection after commit.
- Creation of a target node and its relationship is one transaction. Failed creation must leave neither an orphan node nor a committed-looking preview.
- Do not retry arbitrary user writes automatically. An uncertain commit outcome needs reconciliation rather than blind repetition.
- Keep transient drawing IDs separate from database IDs. Never send a preview ID to Neo4j.
- Scope asynchronous work to the current connection, database, and workspace generation. Late responses must not repopulate a newer graph or a disconnected workspace.
- Protect unsaved inspector drafts when selection, queries, deletion, or connection changes would discard them.
- Persist visualization preferences in browser local storage; never persist passwords, auth tokens, graph entities, or `elementId` references there.

## Verification and delivery

Use meaningful tests for graph normalization, operation semantics, typed value round trips, and failures that could corrupt data. Use component tests for important editing behavior and browser tests for the core user journeys. Validate NVL gestures in a real browser; a mocked canvas does not prove that drawing works.

Use a disposable Neo4j database or explicitly designated test database for integration writes. Never test destructive behavior against an unspecified user database. If infrastructure is unavailable, record exactly which live checks remain unverified; do not mark their milestone complete.

Run the project's type check, lint, relevant tests, and production build before reporting an increment complete. Keep scripts discoverable in `package.json`, with a documented local setup once code exists. When updating the roadmap, record concise verification evidence and any remaining limitation.

Avoid unrelated changes and premature features. In particular, do not add multiple workspaces, backend services, global schema refactoring, account systems, or database undo while delivering the initial scope.

Report what works, what was verified, and any actual blocker. Continue independently through routine implementation choices within the requested scope.
