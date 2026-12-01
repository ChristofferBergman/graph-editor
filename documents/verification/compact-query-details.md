# Compact query details

Implemented 2026-12-01 in response to the smaller-display layout request. Dependencies and database operations are unchanged.

The Cypher editor retains its textarea sizing. The controls/help/status between it and the graph now share one Query details disclosure, initially collapsed. It contains Parameters and display limits, query instructions, detailed execution feedback and exploration feedback/limits. A compact live completion/progress label remains in the summary. Query errors, scope notices, truncated views, missing endpoints and available exploration follow-up actions expand it automatically, including when a new error follows a manually collapsed warning. Attention content scrolls into view within the bounded section. Ordinary successes stay collapsed unless the user has opened the section.

Opening/closing details changes only the layout: children stay mounted, query/parameter/limit values survive, and no query is run or graph instance recreated. The expanded section has a bounded scroll area. Removing the central/inspector 640-pixel minimum lets the default layout fit a 1280×720 browser viewport; the graph controls remain on screen.

## Verification

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:browser
```

Type check, lint, production build and **296 unit/component tests in 29 files** pass. New real-Chrome journeys at normal/Retina pixel densities pass, checking the 1280×720 layout, unchanged editor height, keyboard expansion/collapse, retained parameters/display limits and exact Cypher directives, stable zoom, and no execution from toggling. Attention checks cover errors and missing-endpoint actions becoming visible, plus a new error reopening an already-dismissed warning. Existing query/exploration checks open the disclosure when inspecting routine messages/settings; they retain their mutation-count and generated-operation assertions. The compact layout and automatically revealed endpoint action were also inspected in browser screenshots.

The full browser run completed with **137 passes out of 138 checks**. The unchanged relationship-drawing journey at `tests/browser/creation.spec.ts:162` timed out waiting for `data-layout-state="settled"` after its self-loop save in normal Chrome; its Retina run passed. All query, exploration and compact-layout checks passed. A focused repeat using `npm run test:browser -- tests/browser/creation.spec.ts --grep 'draws existing-node' --repeat-each=3` then passed **all 6 checks** (three normal Chrome, three Retina), without changing code or assertions. Creation code and tests are unchanged in this follow-up. The cause of the intermittent layout-settling timeout is unconfirmed.
