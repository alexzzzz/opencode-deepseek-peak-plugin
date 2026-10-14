# Live-session verification

These steps cannot be run in the test suite; they require a real `opencode` TUI.
Nothing below was performed by an agent — run them by hand.

## 1. Install the working copy locally

Add the absolute path of this checkout to the terminal client plugin list.

Unix (`~/.config/opencode/cli.json` or `~/.config/opencode/opencode.json`):

```json
{
  "plugins": ["/absolute/path/to/opencode-deepseek-peak-plugin/.worktrees/t5-docs"]
}
```

Windows (`%APPDATA%\opencode\cli.json`):

```json
{
  "plugins": ["G:/repos/opencode-deepseek-peak-plugin/.worktrees/t5-docs"]
}
```

Then restart `opencode`.

Expected: `opencode` starts without a crash and `bun test` in the checkout stays green.

## 2. Find the line

Start `opencode` and open a session.

Expected: exactly one line appears in the sidebar reading one of

```
DeepSeek: peak (Nh MMm)
DeepSeek: off-peak (Nh MMm)
DeepSeek: unknown
```

Failure: no line, or more than one line, or a line containing a model name.

## 3. Narrow-terminal sub-test

Shrink the terminal width below where the sidebar shows.

Expected: the line disappears exactly when the sidebar stops mounting.

If it does: `SIDEBAR_SLOT` in `src/tui.tsx` is not mounting under the automatic sidebar mode — change it to another valid slot (one token) and repeat.

## 4. Reload sub-test

Run `opencode` twice in quick succession.

Expected: the second start shows a single line only; no duplicate timers. Re-run `bun test` after each run — it must stay green.

## 5. Outage sub-test

Block `opencode.ai` (for example via `/etc/hosts`: `127.0.0.1 opencode.ai`) or a firewall, after deleting or ageing the cache, then restart `opencode`.

Expected: the line reads `DeepSeek: unknown`, never a stale figure or an exception.

Restore the hosts entry (or firewall rule) afterwards.

## Automated vs manual

| Check | Automated | Performed by agent |
| --- | --- | --- |
| `bunx tsc --noEmit`, `bun test` | yes | yes |
| live contract (`bun run test:live`) | yes, network-dependent | not this run |
| Steps 1–5 above | no | no — maintainer runs them |