# Contributing

Thanks for taking a look. Two commands cover everything.

```sh
bun install        # install dependencies
bun test           # the fixture suite, no network
bun run test:live  # the live contract test, fetches the real OpenCode Go page
bunx tsc --noEmit  # typecheck against the installed @opencode/plugin types
```

## What to keep intact

The feature is tested at exactly one seam: `renderSidebarLine({ body, now, cacheAgeMs })`
in `src/peak-line.ts` returns the line a reader would see. Tests assert on that
string and nothing else. Keep it that way when you change behaviour: add a case
to `tests/peak-line.test.ts` that fails before your change and passes after it.

The current time is a parameter of the seam, never an internal clock call. That
is what keeps every test deterministic and identical on Windows, macOS and Linux.

`src/tui.tsx` is wiring only: storage, one fetch, one 30-second tick, one slot.
No host-boundary test seam exists by decision; the live check is written down in
`docs/live-check.md` instead.

## Live contract test

The schedule is announced in prose and has already been reworded twice. The live
test fetches `https://opencode.ai/v2/docs/console/go/` and asserts the parser
still finds both peak windows. It is excluded from `bun test` on purpose, so a
docs outage never fails a local build; run it yourself with `bun run test:live`
when you want to check the page.