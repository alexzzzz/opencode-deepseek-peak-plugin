# Contributing

Thanks for taking a look. These commands cover everything.

```sh
bun install        # install dependencies
bun run build      # bundle src/tui.tsx and src/server.ts to dist/ + dist/*.d.ts
bun test           # the fixture suite, no network
bun run test:live  # the live contract test, fetches the public Go model catalog
bunx tsc --noEmit  # typecheck against the installed @opencode/plugin types
```

`bun test` runs `tests/solid-client-preload.ts` via `bunfig.toml` so bare
`solid-js` imports use the client runtime the host supplies, not Bun's
non-reactive server build. `tests/tui-boundary.test.ts` drives plugin `setup`
under a fake clock and OpenTUI's test renderer offline.

`dist/` is committed on purpose: the package entry points resolve to files in
`dist/`, so the entry point has to exist without a build step.
`bun run build` regenerates it, and `prepublishOnly` runs the same command before
`npm publish`. The bundle keeps `@opencode/plugin`, `@opentui/*` and `solid-js`
external, because the host supplies those and a second copy would break the
renderer.

The build ends by importing its own output. A bundle compiled against the DOM
renderer imports `solid-js/web`, which the host resolves to the SSR stub, and the
stub throws while the module evaluates, so the build would otherwise succeed and
only a reader of the running TUI would see the failure. Loading the bundle here
turns that into a failed build. `@opentui/core`, `@opentui/solid` and `solid-js`
sit in `devDependencies` so the check runs locally; keep them on the versions the
host line declares, because the check has to load the same renderer the host does.

## What to keep intact

The rendered line is tested at one seam: `renderSidebarLine({ body, now, cacheAgeMs })`
in `src/peak-line.ts` returns the line a reader would see. Tests assert on that
string, and on the colour that goes with it, never on internal objects or call
order. Keep it that way when you change line behaviour: add a case to
`tests/peak-line.test.ts` that fails before your change and passes after it.
The refresh policy (`src/refresh-policy.ts`), tick schedule
(`src/tick-schedule.ts`), version guard (`src/version-guard.ts`) and publish
version selection (`scripts/publish-version.mjs`) have their own pure
table-driven tests. `src/refresh-schedule.ts` holds the refresh write gate and
the immediate repaint after a successful write; its tests inject fetch, cache
update, clock and displayed-moment inputs, so they need no network or host.

`evaluateSchedule()` is the same evaluation, returning the line plus the pieces
the wiring needs — the prefix, the state word, the duration, and the tone that
drives the colour. It calls the same internals; it is not a second source of
truth. The tests assert that the pieces concatenate back into the line.

The current time is a parameter of the seam, never an internal clock call. That
is what keeps every test deterministic and identical on Windows, macOS and Linux.

`src/tui.tsx` is wiring only: storage, one shared schedule view, refresh through
the pure policy, one UTC-minute-boundary timer that reschedules from each tick,
two slots, a mount detector that decides whether the sidebar line or the footer
dot is shown, and the theme lookup that maps a tone to a colour. The slot line
and dot bind the shared view reactively, so a boundary tick repaints them.
`tests/tui-boundary.test.ts` runs `setup` offline under a fake clock with
OpenTUI's test renderer; the remaining live check is written down in
`docs/live-check.md` instead.

## Live contract test

The schedule is carried as structured DeepSeek price multipliers. The live test
fetches `https://opencode.ai/inference/go/v1/models` and asserts the parser still
finds both peak windows. It is excluded from `bun test` on purpose, so a catalog
outage never fails a local build; run it yourself with `bun run test:live` when
you want to check the source.