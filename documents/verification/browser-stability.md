# Browser creation-drag stability follow-up

Investigated 2026-12-01 after a milestone 11 GitHub Actions run failed one of 61 Retina checks. The failed assertion was in `creation.spec.ts`: after creating a free node, a body drag needed to move it more than 60 pixels. A later successful milestone 12 run did not remove that timing dependency.

## Reproduction and correction

The original test failed **1 of 10 repeated Retina runs** with Chrome CPU throttled to 6×. The reproduced failure had the same movement assertion as CI. Its trace showed `data-gesture="drawing"` and `data-layout-state="paused"`: the intended body drag had landed in the relationship-drawing margin. The test sampled coordinates immediately after a layout completion indication, while the final seeded-position/canvas update could still change the node's location before mouse-down.

`settledPoint` now requires layout readiness and stable node/viewport coordinates across six animation frames before returning the pointer target. Any position, scale or canvas-bounds change restarts the condition check. This uses rendered-frame observations rather than a fixed sleep. The test also checks `data-gesture="moving"` immediately after movement, so an incorrectly targeted draw produces a direct diagnostic.

The affected test retains 6× CPU throttling as regression coverage at both pixel densities. Its original movement threshold, immediate creation, zoom/pan, exact pin-position preservation and mutation-count checks remain. Production graph behavior, the force layout and deployment gates are unchanged. No retries were added.

## Verification

```sh
npm run test:browser -- --grep 'creates free nodes' --repeat-each=10
npm run test:browser -- tests/browser/creation.spec.ts
npm run lint
npm test
npm run build
```

All **20 stress repeats** (10 per pixel density) and **18 creation-suite browser checks** pass with the correction. Type check, lint, **287 unit/component tests** and the production build also pass. These are local Chrome runs; a subsequent GitHub Actions run will verify the Ubuntu runner. GitHub Actions retains failed screenshots and traces in its existing `browser-diagnostics-<project>` artifact for seven days.
