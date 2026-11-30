# Milestone 7 verification

Date: 2026-11-30. Implements the appearance editor and local preferences. Pinned React 19.3.1, Needle React 5.7.0/base 5.4.3, NVL 2.1.0 and driver 6.3.2 are unchanged. Installed package metadata/declarations and the [official NVL React wrapper documentation](https://neo4j.com/docs/nvl/current/react-wrappers/) were checked; `npm ls --depth=0` reports a resolved peer graph. The supplied NVL example remains unchanged.

## Delivered behavior

- The right panel offers label selection, preset/custom hex colors, property or label-name captions, and explicit priority through Raise/Lower buttons. Both priorities and controls work by keyboard. Label choices combine database metadata, visible labels and previously saved configuration.
- The highest applicable explicit rank chooses both color and caption. Unranked labels follow in deterministic code-point order. Defaults retain the stable color palette and `name` captions. Missing/null/blank/unsupported values fall back to the controlling label; false, zero and exact native integers remain meaningful. Unlabeled nodes stay neutral with an Unlabeled caption.
- Graph, sidebar and inspector label-chip styles share one settings snapshot. Updates preserve graph entities/native property values, settled world coordinates, manual pins, selection, camera and dirty inspector drafts. No query, metadata refresh, mutation, graph replacement, drop-position replay or Fit is triggered by a style change.
- Use default style resets one label's color/caption; Reset appearance resets this database's overrides and ranks. Other scopes retain their preferences.
- Browser preferences use a versioned namespace scoped to normalized endpoint and resolved database. Equivalent default-port/trailing-slash endpoints and blank/explicit home-database choices share settings. Other endpoints/databases stay separate. No username/auth fingerprint is included; accounts using the same endpoint/database in this browser share appearance intentionally.
- Only version, label names, chosen colors, caption configuration/property keys and priority are serialized. Validation rejects unexpected fields, malformed shapes, duplicate styles/ranks, invalid colors and malformed caption modes. Valid names such as `__proto__` and unusual property keys remain safe. Corrupt or unsupported versions fall back to defaults with a notice; there is no earlier appearance schema requiring migration. Blocked/full storage keeps styling usable in memory. Explicit valid updates replace a damaged record.

## Checks

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:browser
```

Type check, lint, **168 unit/component tests** and static production build pass. Twenty-five new unit/component cases cover priority and ordering, caption fallbacks, zero/false/lossless native values, arbitrary names, contrast, schema validation, scope normalization/isolation, restore/reset, corrupt/unsupported settings, unavailable/full storage, field validation and bounded priority controls. No dependency versions or backend services were added.

The new Chrome journeys run the actual App/Needle/NVL under Strict Mode at pixel ratios 1 and 2 with an isolated simulated driver. They verify immediate color/caption changes, readable chip contrast, label-name mode, keyboard priority changes on a multi-label node, neutral/missing-caption fallbacks, unchanged native coordinates/pins/zoom and an intact unsaved inspector draft. They assert no database calls during styling, restore through reload/reconnect, isolation across endpoints/databases, equivalent resolved-home scoping, current-scope reset, allowlisted storage without graph values/IDs/passwords, corrupt/unsupported-version recovery and continued editing when reads/writes fail. They also check for uncaught browser errors. Needle chip color transitions are awaited before checking their final computed color.

All **102 Chrome checks** pass at normal and Retina pixel densities, including the twelve new appearance checks and existing connection, query, exploration, manual-pin/Unpin, drawing/creation, inspector and deletion journeys.

[Appearance editor and styled graph](milestone-7-appearance.png), captured from the explicitly labeled simulated-driver fixture. The right panel scrolls independently; normal/Retina screenshots were visually inspected.

Production output remains static and excludes the browser-test fixture. The existing Vite large-chunk advisory remains (approximately 2.265 MB main JS / 564 KB gzip, plus CSS/fonts/worker/demo).

## Scope and limits

This milestone is presentation and browser persistence only; no live database writes were needed or performed. Earlier milestones' live database acceptance records remain separate. Colors accept six-digit hex, captions use the read-only native formatter and are capped at 100 characters. Unlabeled defaults remain fixed. Preferences belong to this browser/site origin and do not add account or cross-device synchronization.
