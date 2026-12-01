# Milestone 10: temporal values and durations

Implemented 2026-11-30. Live database acceptance remains pending: no disposable Neo4j instance was available to the agent. The earlier user-reported Aura Free / Neo4j 2026.10 release acceptance does not verify these new editors.

## Behavior and decisions

- Date, LocalTime, Time, LocalDateTime, DateTime and Duration have explicit scalar editors and homogeneous list element types on nodes and relationships. Local/zoned picker labels and type-specific ISO format guidance distinguish their meanings.
- Inputs retain nanoseconds, offsets, named zones and separate duration calendar/time components. Decimal digits and BigInt avoid fractional floating-point parsing; public driver constructors receive native values. The installed driver's fractional string parsers are deliberately not used.
- Gregorian calendar/leap rules, clock ranges, offset components, precision and signed 64-bit duration component bounds are validated locally. Edited zoned values require an explicit offset. Optional IANA zones are checked against that instant, including both DST-overlap occurrences and rejection of gaps/mismatched offsets.
- Intl is used only for named-zone validation, never as the source of committed temporal fields or nanoseconds. Browser timezone rules/calendar limits apply to that check. Offset-only DateTime and local/date editors support the wider driver year range. Neo4j enforces its own timezone database, duration aggregate limits and constraints.
- Duration inputs support whole signed Y/M/W/D/H/M units and fractional seconds, with leading/component minus signs. Native four-component durations remain editable without converting months/days to approximate seconds. The read/edit formatter removes the pinned driver's trailing bare `T` on calendar-only durations.
- Existing native values are not reparsed or encoded unless edited, including zone-only driver DateTime objects outside the explicit input subset. Scalar-only saves omit temporal/list values; native object identity stays intact in the local fixture.
- Save/Cancel, failures, dirty navigation and atomic changed-field patches use the existing mutation pipeline. List Add/Remove/reorder and empty-list behavior are shared with milestone 9. Long property names and temporal guidance wrap inside the inspector.

## Automated verification

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:browser
```

Type check, lint, **233 unit/component tests across 26 files**, the static production build and **114 Chrome checks** pass. The inspector suite also receives a focused rerun after the final layout and BCE timezone-validation fixes. Dependencies remain pinned and unchanged; `npm ls --depth=0` resolves the installed peer graph. The existing large-chunk advisory remains.

Codec tests exercise all six native scalar/list types, nanoseconds including `000000015` and `999999999`, leap years, year zero/BCE/expanded dates, browser calendar limits, explicit offsets including seconds, invalid local/zoned inputs, DST overlaps/gaps, signed/fractional durations, exact large duration components and overflow rejection. Controller tests save/reread both entity kinds and verify untouched native fields/lists survive scalar saves and rejected edits. Component tests exercise actual Needle temporal fields, inline focus/validation, list type changes/reordering and Save.

The real App/Needle/NVL Chrome journeys use a disposable simulated driver at normal and Retina pixel densities. The new journeys add all six scalar types and their lists to nodes and relationships, Save, rerun a query, reopen the draft and check exact canonical values; later scalar-only saves omit them. Validation/rejected-save/Cancel journeys verify focused visible errors and retained local drafts. Screenshots of the editors and inline errors were visually inspected. These tests do not prove a live server round trip.

## Pending live acceptance

Use a disposable or explicitly designated test database. Record the server/browser versions; enter passwords only in the app connection dialog.

- [ ] Save and query-reload all six temporal types and their homogeneous lists on a node and a relationship. Verify returned native types, fields, list order and empty lists.
- [ ] Include `2028-02-29`, nanoseconds `000000015`/`123456789`/`999999999`, positive/negative offsets (including seconds where supported), offset-only DateTime and DateTime with an IANA zone.
- [ ] Verify both `2026-10-25T02:30:00+02:00[Europe/Stockholm]` and `2026-10-25T02:30:00+01:00[Europe/Stockholm]` keep their selected instants. Confirm invalid zone/offset combinations and the spring DST gap remain local errors.
- [ ] Test zero, negative, fractional-second and mixed-sign durations, calendar-only durations, and representable large components. Confirm native months/days/seconds/nanoseconds after reload. Server range/constraint rejection must retain the draft without partial changes.
- [ ] Change another scalar/label while temporal scalars/lists exist; confirm their exact native values survive. Check Cancel, list Add/Remove/reorder, empty versus absent properties and dirty-navigation choices.

Spatial points and their lists were read only at milestone 10 delivery. Their editors are now implemented in [milestone 11](milestone-11.md), with live acceptance tracked separately.
