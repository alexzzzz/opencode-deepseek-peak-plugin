# Live-session verification

These steps need a real `opencode` TUI, so they cannot run in the test suite.
Steps 1–6 were not run by an agent; run them by hand.

## 1. Publish and install the package

Every change to the plugin is published and installed from the private npm registry.
From the checkout commit the change and push `main`; the pre-push hook runs
`bun run publish:registry` and, when the version is already published, commits
`chore: release <version>` so run `git push` once more. Then in OpenCode run
`opencode plugin update @alexzzzz/opencode-deepseek-peak-plugin@latest` and
`opencode plugin check`; the package must show `(current)`. The package ships a no-op
server entry beside the TUI entry, so the host lists it as a server package and serves
its TUI part from the same cached package. Do not install a local copy or shim under
`~/.config/opencode/plugins/`: it duplicates the plugin id `deepseek-peak` and one of
the two fails to load.

Restart `opencode`. Expected: it starts without a crash, and `bun test` in the checkout
stays green.

## 2. Find the line

Start `opencode` and open a session.

Expected: exactly one line appears in the sidebar reading one of

```
DeepSeek: peak (Nh MMm)
DeepSeek: off-peak (Nh MMm)
DeepSeek: unknown
```

Failure: no line, more than one line, or a line containing a model name.

## 3. Check the colour

Only the state word carries colour; the prefix and the duration stay muted.

| State | Expected colour |
| --- | --- |
| `peak` | pink, always |
| `off-peak` with over 15 minutes left in the run | green |
| `off-peak` with 5–15 minutes left | yellow |
| `off-peak` with under 5 minutes left | red |
| `unknown` | muted |

The colour and the figure in brackets read the same quantity: the time left in
the run that is in effect now. For `off-peak` that run ends when the next peak
window opens. To see the
yellow and red states without waiting, check the clock against 01:00 and 06:00
UTC: the five minutes before either is red, the fifteen before that is yellow.

## 4. Narrow-terminal sub-test

Shrink the terminal until the sidebar stops mounting.

Expected: the sidebar line disappears and a single coloured dot appears in the
prompt footer status row instead, coloured by the same rules.

Failure: both are visible at once, or neither. If the dot never appears, the
mount detector in `src/tui.tsx` did not see the sidebar unmount; if the line is
always gone, `SIDEBAR_SLOT` does not mount under this terminal configuration and
should change to another valid slot name (one token).

## 5. Reload sub-test

Run `opencode` twice in quick succession.

Expected: the second start shows a single line only; no duplicate timers. Re-run
`bun test` after each run — it must stay green.

Two-instance scenario: delete or age the durable cache entry so it is absent or
expired, then start two `opencode` instances side by side. Let one instance
refresh the schedule while the other stays on its own boundary tick.

Expected: the instance that refreshed shows the real `peak` or `off-peak` line,
and the other instance shows the same real line as soon as it receives the
shared cache update, never `unknown`, without waiting for its next boundary tick.

Failure: the instance that did not fetch flashes `unknown` until its next
boundary tick.

## 6. Outage sub-test

Block `opencode.ai` (for example via `/etc/hosts`: `127.0.0.1 opencode.ai`) or a
firewall, after deleting or ageing the cache, then restart `opencode`.

Expected: the line reads `DeepSeek: unknown`, never a stale figure or an
exception.

Restore the hosts entry (or firewall rule) afterwards.

## Automated vs manual

| Check | Automated | Performed by agent |
| --- | --- | --- |
| `bunx tsc --noEmit`, `bun test` | yes | yes |
| live contract (`bun run test:live`) | yes, network-dependent | yes |
| Steps 1–6 above | no | no — maintainer runs them |