# opencode-deepseek-peak-plugin

Shows whether DeepSeek is currently in a peak or off-peak rate window, and how long until that window closes. The schedule comes from [OpenCode's published Go page](https://opencode.ai/v2/docs/console/go/); the plugin never guesses and never carries stale data.

## Install

The package is not on npm yet. Install from the repository:

```sh
opencode plugin add github:alexzzzz/opencode-deepseek-peak-plugin
```

Or add the repository to the `plugins` array in `opencode.json` (or `opencode.jsonc`, or `cli.json`):

```json
{
  "plugins": ["github:alexzzzz/opencode-deepseek-peak-plugin"]
}
```

Once published, installing by package name works:

```sh
opencode plugin add opencode-deepseek-peak-plugin
opencode plugin add opencode-deepseek-peak-plugin@0.1.0
```

This is a TUI plugin. When you install it through the package manager, the CLI loads it automatically; you do not hand-edit `~/.config/opencode/plugins/`.

## Configuration

None. Installing is sufficient; there are no options to configure.

## What the line says

```
DeepSeek: peak (1h 44m)
DeepSeek: off-peak (15h 00m)
DeepSeek: unknown
```

- `peak` — a peak rate window is in effect now. The figure is how long remains until it closes.
- `off-peak` — an off-peak rate is in effect now. The figure is how long remains until the next peak window ends, including across weekends and evenings.
- `unknown` — the schedule could not be confirmed (see Reliability).

## Colour

Only the state word is coloured. The `DeepSeek: ` prefix and the duration stay
muted, so the eye lands on the state rather than on decoration.

| Word | Colour | When |
| --- | --- | --- |
| `peak` | pink | always; a peak window is open right now |
| `off-peak` | green | more than 15 minutes left in the current off-peak run |
| `off-peak` | yellow | 5–15 minutes left |
| `off-peak` | red | under 5 minutes left |
| `unknown` | muted | the rate is not confirmed, so it is not coloured like one |

Pink is an explicit constant (`PEAK_COLOUR` in `src/tui.tsx`); the theme carries
no pink token. Every other colour comes from the theme, so it follows the
reader's palette.

The countdown that decides the `off-peak` colour is the time left in the current
off-peak run, which ends when the next peak window **opens** (01:00 or 06:00 UTC).
The figure in brackets is different: it counts to when that window **closes**.

## Where it appears

The sidebar, as one appended line. It does not replace your prompt, footer, or
anything else, and the plugin registers no commands, keybindings, routes, or
dialogs.

When the sidebar does not mount — a narrow terminal under the host's automatic
sidebar mode — the line is replaced by a single coloured dot in the prompt
footer status row (`prompt.footer.status`), coloured by the rules above. The
word is not repeated there, only the dot.

## Where the schedule comes from

The rates are read from OpenCode's published Go page, not guessed: <https://opencode.ai/v2/docs/console/go/>. OpenCode's page is the authority, not DeepSeek's own page.

**The schedule has no holiday calendar.** OpenCode's published page states a Monday–Friday rule and omits the holiday exclusion that DeepSeek's own page states; during a week when the underlying provider charges off-peak, the plugin may report `peak`. It errs toward the reader assuming a cost is higher, never lower. The rule as of the last verification: peak 01:00–04:00 and 06:00–10:00 UTC, Monday through Friday; everything else is off-peak.

## Reliability

If the schedule could not be confirmed — a fetch failure, or a cached entry older than 24 hours — the line says `unknown`, never a stale figure.

The schedule is fetched at most once per day and is not fetched at all if a fresh cache exists at startup, so opencode starts instantly. Restarting repeatedly does not re-fetch.

## Moving the line

Two constants in `src/tui.tsx` name every slot, and nothing else names one:

- `SIDEBAR_SLOT` is `"sidebar.content"`, where the line lives.
- `STATUS_SLOT` is `"prompt.footer.status"`, where the fallback dot lives.

If your terminal configuration does not mount the sidebar in narrow widths,
change `SIDEBAR_SLOT` to another valid slot name — a one-token change. There are
no other options.

## Supported opencode versions

`>=2.0.0 <3.0.0`. The host reads no plugin version field, so `setup` checks
`context.app.version` and throws a readable error on anything outside that range
rather than rendering a rate from an API it has not been reasoned about.

## Development

```sh
bun install
bun run build     # bundles src/tui.tsx to dist/tui.js plus type declarations
bun test           # fixture suite, no network
bun run test:live  # live contract test against the real page
bunx tsc --noEmit
```

See [CONTRIBUTING.md](./CONTRIBUTING.md) for the test seam and the rules that
keep it stable, and [docs/live-check.md](./docs/live-check.md) for the manual
check in a live opencode session.

## License

WTFPL v2 (DO WHAT THE FUCK YOU WANT TO PUBLIC LICENSE, Version 2, December
2004). See [LICENSE](./LICENSE).

The package field stays `"license": "WTFPL"` on purpose: the SPDX identifier
carries no version number, the version lives in the licence text.

## Troubleshooting

- The line says `unknown`: confirm `opencode.ai` is reachable from the machine running opencode. The plugin writes nothing to the terminal, so check connectivity with `curl` or your browser. A cached entry older than 24 hours also renders `unknown`.
- The sidebar line never appears, at any width: the plugin probably is not loaded. Follow step 1 of [docs/live-check.md](./docs/live-check.md), which explains why a bare path in `plugins` is not enough for a TUI-only package.
- Switching models does not change the state, because both DeepSeek models share one schedule.
- The plugin does not name a specific model: the roster has rotated more than once and the plugin follows the page, not a model name.