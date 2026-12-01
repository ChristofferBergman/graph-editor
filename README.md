# Neo4j Visual Editor

A standalone React/TypeScript editor using Neo4j Needle, NVL and the official JavaScript driver. Query, explore and visually edit a Neo4j database directly from your browser. Deployment is static: no application server, proxy or APOC required.

## Run locally

Use Node.js **22.12+** (CI uses Node 24) and npm.

```sh
npm ci
npm run dev
```

Open the printed URL and choose **Connect**. Enter the Bolt URL, username/password and optional database. A blank database uses your default database. The app requires **Neo4j 2025.06+ with Cypher 25**; the user verified the release with **Aura Free on Neo4j 2026.10**.

## Automatic GitHub Pages deployment

1. In the repository’s **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.
2. Commit and push these files to `main`. The [deployment workflow](.github/workflows/deploy-pages.yml) runs a build/Pages check job alongside separate normal/Retina browser jobs. Deployment waits for every job to pass before publishing `dist/`.
3. Open the deployment URL shown by the workflow’s **github-pages** environment. For this repository, the default project URL after a successful deployment is [christofferbergman.github.io/graph-editor/](https://christofferbergman.github.io/graph-editor/).

Every subsequent push to `main` redeploys after the checks pass. You can also run **Verify and deploy to GitHub Pages** manually from **Actions**, selecting `main`. A failed build leaves the previous published site in place. No Neo4j credentials, personal access token or `gh-pages` branch are needed.

All browser coverage is retained while the two resolutions run on separate runners. The Pages checks reuse the exact production build, and npm prefers cached packages. Failed jobs upload HTML reports, screenshots and traces as `browser-diagnostics-*` or `pages-smoke-diagnostics` artifacts, retained for seven days.

Vite reads `GRAPH_EDITOR_BASE_PATH`; the workflow sets it from GitHub Pages metadata, supporting project paths, account sites and configured custom domains. Local builds default to `/`. To inspect a project-path build yourself:

```sh
GRAPH_EDITOR_BASE_PATH=/graph-editor/ npm run build
GRAPH_EDITOR_BASE_PATH=/graph-editor/ npm run preview
```

Open `http://127.0.0.1:4173/graph-editor/`. Rebuild with plain `npm run build` to return to the root path. The user confirmed successful hosted deployment after the browser-test synchronization fix; milestone 8 is complete. See the [release record](documents/verification/milestone-8.md#workflow-failure-and-runtime-follow-up-2026-11-30).

See [Vite’s Pages guide](https://vite.dev/guide/static-deploy.html#github-pages) and [GitHub’s custom workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## What you can do

- Run one Cypher statement exactly as entered, including writes, with an optional JSON parameter map. Graph results replace the single workspace; scalar/empty/write-only results get a status message.
- Explore neighbors and reveal all relationships between visible nodes. Expansion has explicit limits and paging; **Show all relationships** loads every matching visible edge.
- Move nodes through a live force layout. Manually dragged nodes stay pinned until **Unpin**. Pan, zoom and Fit remain available.
- Create nodes and outgoing relationships by context menu or edge drag. Completed gestures save immediately.
- Edit labels, a selected relationship’s type, primitive properties, temporal values/durations, spatial points and homogeneous lists in the inspector. Lists have an explicit element type and add/remove/reorder controls. **Save** commits a draft; **Cancel** discards it. Unsaved drafts are protected during navigation.
- **Dismiss** only hides data. **Delete** confirms a database deletion; deleting a node detaches its relationships and preserves neighboring nodes.
- Configure label colors, captions and priority. Preferences restore per connection/resolved database without changing graph data.

See the [user guide](documents/USER_GUIDE.md) for gestures, shortcuts, exact save/delete behavior, limits, appearance and uncertain-commit recovery.

## Connection and storage requirements

Use the database’s Bolt address, usually port 7687, rather than its HTTP port. Aura supplies a `neo4j+s://…databases.neo4j.io` URL. Routing requires every advertised server address to be reachable from your browser.

GitHub Pages serves HTTPS: use a suitable TLS-enabled Neo4j endpoint. Mixed-content rules, browser/OS local-network permissions and certificate trust still apply; `+ssc` cannot bypass browser security. Local HTTP development can connect to self-managed/localhost where those rules allow it. See the official [browser driver guide](https://neo4j.com/docs/javascript-manual/current/browser-websockets/).

Connection URL/database and appearance settings are stored locally. Usernames, passwords, tokens, graph entities, property values and entity IDs are excluded from app storage. Password-manager autofill/save offers are controlled by your browser. Enter credentials in the connection dialog; deployments contain no database credentials.

## Development checks

| Script | Purpose |
| --- | --- |
| `npm run dev` | Local Vite development server |
| `npm run typecheck` / `npm run lint` | TypeScript and ESLint |
| `npm test` | Unit/component tests |
| `npm run test:browser` | Full real-Chrome journeys with an isolated simulated driver |
| `npm run test:pages` | Production build smoke checks at `/graph-editor/` |
| `npm run build` | Deployable static output in `dist/` |
| `npm run preview` | Inspect the built site locally |

Browser checks use Google Chrome at normal and Retina pixel densities. If Chrome is missing, install it with `npx playwright install --with-deps chrome`; the workflow does this automatically. The main browser suite builds its simulated-driver fixture into ignored `dist-browser-tests/`. Pages smoke checks use the normal production `dist/`, which excludes fixtures. `vite preview` is only a local preview server.

The free-node creation/drag test includes CPU throttling to exercise slow-frame timing. To repeat it at both pixel densities, run `npm run test:browser -- --grep 'creates free nodes' --repeat-each=10`. See the [browser stability follow-up](documents/verification/browser-stability.md) for the reproduced CI failure and correction.

## Current limits and verification

- Editors cover strings, booleans, exact signed 64-bit integers, finite floats, temporal values, Cartesian/WGS-84 points in 2D/3D, native UUIDs where supported, and homogeneous lists, including empty lists. Temporal inputs retain nanoseconds, offsets and named zones; point fields name the CRS and coordinates independently of graph layout. Byte arrays use a simple hex editor and remain distinct from integer lists. See the [property support matrix and UUID requirements](documents/PROPERTY_TYPES.md).
- Native vectors are read only and show their coordinate type and element count, without exposing thousands of coordinates. Long non-vector values have a **Show full value** action. Unsupported native values stay preserved; opaque driver placeholders show known type/protocol information and require a driver upgrade before changing or removing that property.
- No table/raw results, multiple workspaces, database undo, batch staging or automatic retry of uncertain writes. Verify uncertain commits through reads before repeating a write.
- The minimum server policy is a Cypher 25 runtime gate, not a promise that every Neo4j version, browser or network setup has been tested. The recorded live target is Aura Free / 2026.10; self-managed support is implemented, with no separate live result recorded for this release.
- The existing Vite large-bundle advisory remains. Vector editing and general large-graph performance tuning are outside this release.

The user completed the initial-release live checks in the [roadmap](documents/ROADMAP.md). See [milestone 8 verification](documents/verification/milestone-8.md) for the environment matrix, automated evidence and first-hosted-deployment status. Earlier milestone records preserve their original test runs; the release record supersedes their initial-release user acceptance notes. Expanded property editors have separate live checklists in [milestone 9](documents/verification/milestone-9.md), [milestone 10](documents/verification/milestone-10.md), [milestone 11](documents/verification/milestone-11.md) and [milestone 12](documents/verification/milestone-12.md). [Product vision](documents/PRODUCT_VISION.md) · [Architecture](documents/ARCHITECTURE.md).
