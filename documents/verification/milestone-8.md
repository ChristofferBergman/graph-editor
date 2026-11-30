# Milestone 8: initial release verification

Date: 2026-11-30. The user completed the first six milestone-8 checks before this increment and reported **Aura Free on Neo4j 2026.10** as the live target. Their checked items are retained as user verification, not described as agent-run integration tests. This record supersedes earlier milestones' outstanding user acceptance notes while preserving their historical evidence.

## Environment and evidence matrix

| Environment | Evidence | Scope / limit |
| --- | --- | --- |
| Aura Free, Neo4j 2026.10 | User reported live testing and checked the release acceptance items | Browser, OS and app origin were not specified. No credentials or connection URLs were recorded. |
| Google Chrome 158.0.8127.89, macOS 26.7.3, pixel ratios 1 and 2 | Automated real-browser checks with actual Needle/NVL | Simulated driver for successful database operations; does not independently prove server transactions. |
| Self-managed / localhost, Neo4j 2025.06+ with Cypher 25 | Implemented connection policy and browser-driver failure/cancellation checks | No separate successful live self-managed target was reported for this release. Reachability, TLS and browser networking rules still apply. |
| GitHub Pages production path `/graph-editor/` | Normal static production build served locally, real Chrome at both pixel densities | Pages is configured for Actions/HTTPS. The first hosted run stopped in browser tests; successful publication is not yet confirmed. |
| Development / build | Node 24.22.1, npm 11.19.1; CI selects Node 24 | Pinned React 19.3.1, Needle React 5.7.0/base 5.4.3, NVL 2.1.0 and driver 6.3.2 retained. |

The supported server baseline remains Neo4j 2025.06+ with Cypher 25, checked by the connection probe. This is a minimum policy, not an exhaustive tested-version matrix. Aura 2026.10 is the recorded live release target.

## User-verified acceptance

The user marked the following complete in the roadmap before this work:

- Connect → query → expand → create → edit → dismiss/delete against a disposable database.
- Routed read-after-write behavior and review of the documented support matrix.
- Pending operations, failed saves, disconnects, stale responses, dirty drafts, duplicate completion events and uncertain outcomes.
- Keyboard access, context-menu focus/Escape, accessible form labels and visible focus.
- Honest limits for large results and high-degree expansions without rewriting Cypher or broadening deletion scope.
- Type check, lint, tests, production build and real-browser smoke checks.

The agent has not received or used a live database for this increment. Earlier simulated-driver evidence and the user's live acceptance are distinct. The original detailed checklists remain useful for future regressions/new environments; they no longer imply that this user acceptance is still outstanding.

## Deployment implementation

`.github/workflows/deploy-pages.yml` triggers on pushes to `main` or a manual run. The build job uses Node 24 and `npm ci --prefer-offline`, reads Pages metadata, supplies `base_path + '/'` as `GRAPH_EDITOR_BASE_PATH`, and type-checks/builds the normal production `dist/` once. It also runs lint, unit/component tests and Chrome smoke checks against that exact artifact with `GRAPH_EDITOR_PAGES_PREBUILT=1`. In parallel, a browser matrix runs all 51 checks for each of `chrome` and `chrome-retina` on separate runners, with one worker per runner. A deployment job waits for the build and both browser jobs, then deploys only from `main`. Failed checks prevent publication. A concurrency group lets an active run finish and keeps the latest queued revision. Failed jobs upload reports/screenshots/traces for seven days.

Official checkout/setup-node/Pages actions are pinned by commit SHA. Build permissions are repository read and Pages read; deployment receives Pages write and OIDC permissions. No personal token, Neo4j secret, generated `gh-pages` branch, backend or database proxy is introduced. The one-time prerequisite is **Settings → Pages → Source: GitHub Actions**. GitHub settings and git pushes remain with the user.

Vite defaults to `/` for development/ordinary builds and reads the optional base path for Pages. The Pages metadata supports repository subpaths, account-root sites and configured custom domains without hard-coding this repository in application code. The only fixed `/graph-editor/` value is the representative project path in the smoke-test config.

The Pages config reuses browser settings but replaces the web server with a normal production preview server. Local runs build the representative project path first; CI uses the prebuilt artifact and configured actual path, including `/` for root sites. It does not serve the simulated-driver fixture. Smoke checks cover the editor, reload, connection-dialog masking/Escape, prefixed JavaScript/CSS/fonts/worker requests, successful worker-asset retrieval, lazy demo import and return navigation. NVL terminates its unused hierarchical worker in d3 mode, which can yield `ERR_ABORTED`; that specific expected cancellation is followed by an explicit HTTP/MIME check of the worker resource rather than being accepted as a missing asset.

The [README](../../README.md) now covers setup, automatic Pages activation, scripts, connection requirements, capabilities and limitations. Detailed daily-use behavior moved to the [user guide](../USER_GUIDE.md). Architecture/product/roadmap records distinguish the live Aura result, automated checks, self-managed compatibility policy and unexecuted hosted deployment.

## Verification commands

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:browser
npm run test:pages
```

Type check, lint and **168 unit/component tests** pass. The normal and project-path production builds pass, as do all **102 normal/Retina Chrome regression checks** and the **four production Pages checks**. The script lists exactly those four checks. Workflow YAML was parsed locally, checking the `main` trigger, manual dispatch, deployment gates, immutable action references and `dist` artifact path. Local Markdown links and production fixture exclusion were checked. The original workflow subsequently ran on GitHub and failed as detailed below; the revised workflow still needs its hosted run.

[Production editor at the Pages project path](milestone-8-pages.png). No test driver or fixture data enters the published output. The existing large-bundle advisory remains; optimizing it is later polish, not a reason to alter the initial-release scope.

## Workflow failure and runtime follow-up (2026-11-30)

The [first hosted run](https://github.com/ChristofferBergman/graph-editor/actions/runs/46385877471) failed before deployment. Unit tests passed (168/168), and browser checks passed 101/102. The dirty-navigation scenario timed out waiting for Edit after Discard started a replacement query. Closing the dialog did not mean that query and its new NVL canvas were ready; the test immediately sampled/clicked an old node position. It now waits for Run to be enabled, canvas readiness, settled layout and hit-test repaint before sampling coordinates. A deliberately delayed replacement query exercises that boundary. The scenario passed six repeated normal/Retina checks after the fix, and the full 102-check suite passes. No product behavior or database operation was changed to accommodate the test.

Measured timings from GitHub's step metadata:

| Part of original run | Duration |
| --- | --- |
| Whole workflow | 7m35s |
| Browser regression step, including fixture build and failed-test timeout | 5m19s |
| Dependency installation | 1m20s |
| Chrome installation | 25s |

The revised workflow retains all coverage, puts normal/Retina suites on separate runners, runs the build/Pages job alongside them, and removes the second production build by smoke-testing the artifact that will be uploaded. `npm ci --prefer-offline` uses the existing npm cache; the successful build job can now save its cache even if a browser job fails. No test retries or increased timeouts hide a failed assertion. CI uses per-test list output plus an HTML report, and failure artifacts retain the report, screenshots and traces. Workflow structure/action contracts were validated locally; the new GitHub duration cannot be measured until the updated workflow runs. These changes reduce the serial critical path rather than promising an unmeasured time target.

The prebuilt project-path smoke checks pass without rebuilding, and root-path support is also checked with the same prebuilt mode. The repository Pages API confirms `build_type: workflow` and HTTPS enabled, so its publishing-source setting already matches the workflow. The next action is to push the fixes to `main`.

## First successful hosted run

After pushing the fixes to `main`, check successful build/browser/deploy jobs and open the environment URL. Reload the editor, open/close Connect, visit the gesture demo and return. Recheck the actual Aura connection from that HTTPS origin, since browser network permissions and credential/preferences storage belong to the app origin. Successful publication remains unverified until it happens. The overall milestone-8 checkbox remains open for this final confirmation, with the user's completed checks preserved.
