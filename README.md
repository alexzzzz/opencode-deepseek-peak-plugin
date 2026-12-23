# @alexzzzz/opencode-deepseek-peak-plugin

Shows whether DeepSeek is currently in a peak or off-peak rate window, and how long remains until the rate changes. The schedule comes from [OpenCode's public Go model catalog](https://opencode.ai/inference/go/v1/models); the plugin never guesses and never carries stale data.

## Install

The package lives in the private registry `https://npm.bunny-kingsnake.ts.net/`. Install from the registry:

```sh
opencode plugin add @alexzzzz/opencode-deepseek-peak-plugin
```

Or keep `@alexzzzz/opencode-deepseek-peak-plugin@latest` in the `plugins` array of
`~/.config/opencode/opencode.jsonc`. Update with
`opencode plugin update @alexzzzz/opencode-deepseek-peak-plugin@latest`.

This is a TUI plugin with a no-op server entry. The server entry lets the server list the package, so `/plugins` can check and update the whole package; the TUI part still draws the line. When you install it through the package manager, the CLI loads it automatically; you do not hand-edit `~/.config/opencode/plugins/`.

## Configuration

None. Installing is sufficient; there are no options to configure.

## What the line says

```
DeepSeek: peak (1h 44m)
DeepSeek: off-peak (15h 00m)
DeepSeek: unknown
```

- `peak` — a peak rate window is in effect now. The figure is how long remains until it closes.
- `off-peak` — an off-peak rate is in effect now. The figure is how long remains until the rate changes, which is when the next peak window opens, including across nights and weekends.
- `unknown` — the schedule could not be confirmed (see Reliability).

The figure is always a duration, never a clock time. It counts the run that is in
effect now: the rest of the open window for `peak`, and the run up to the next
rate change for `off-peak`.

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

The figure in brackets and the colour read the same quantity: the time left in
the run that is in effect now. So `DeepSeek: off-peak (12h 00m)` is green
because more than 15 minutes of the current off-peak run remain, and
`DeepSeek: off-peak (11m)` is yellow because only 11 minutes of the current
off-peak run remain.

## Where it appears

The sidebar, as one appended line. It does not replace your prompt, footer, or
anything else, and the plugin registers no commands, keybindings, routes, or
dialogs.

When the sidebar does not mount — a narrow terminal under the host's automatic
sidebar mode — the line is replaced by a single coloured dot in the prompt
footer status row (`prompt.footer.status`), coloured by the rules above. The
word is not repeated there, only the dot.

## Where the schedule comes from

The rates are read from the structured price multipliers for DeepSeek in [OpenCode's public Go model catalog](https://opencode.ai/inference/go/v1/models), not guessed. The catalog is the authority, not DeepSeek's own page. See the [model list API documentation](https://opencode.ai/docs/console/api/models) for the response format.

**The schedule has no holiday calendar.** The catalog names UTC weekdays and time windows but no holiday exclusion that DeepSeek's own page states; during a week when the underlying provider charges off-peak, the plugin may report `peak`. It errs toward the reader assuming a cost is higher, never lower.

## Reliability

If the schedule could not be confirmed — a catalog fetch failure, a missing DeepSeek multiplier, or a cached entry older than 24 hours or timestamped in the future — the line says `unknown`, never a stale figure.

A fresh cache renders immediately without a network request, so opencode starts instantly and restarting repeatedly does not re-fetch. In a long-running session the plugin refreshes an expired or unusable cache automatically. Only one request runs at a time, a request times out after 15 seconds, and a failed fetch is retried at most every five minutes; if a recorded failure time is in the future after a backwards clock correction, no cooldown starts and the next refresh tick retries.

## Supported opencode versions

`>=2.0.0 <3.0.0`. The host reads no plugin version field, so `setup` checks
`context.app.version` and throws a readable error on anything outside that range
rather than rendering a rate from an API it has not been reasoned about.

## Development

See [CONTRIBUTING.md](./CONTRIBUTING.md) for the test seam and the build, and
[docs/live-check.md](./docs/live-check.md) for the manual check in a live
opencode session.

## License

WTFPL v2. See [LICENSE](./LICENSE).

## Troubleshooting

- The line says `unknown`: confirm `https://opencode.ai/inference/go/v1/models` is reachable from the machine running opencode. The plugin writes nothing to the terminal, so check connectivity with `curl` or your browser. A cached entry older than 24 hours also renders `unknown`.
- The sidebar line never appears, at any width: the plugin probably is not loaded. Follow step 1 of [docs/live-check.md](./docs/live-check.md), which explains how to publish and install the package from the registry.
- Switching models does not change the state, because the DeepSeek models share one schedule.
- The plugin does not name a specific model: the roster rotates, and the plugin follows the DeepSeek provider in the catalog.