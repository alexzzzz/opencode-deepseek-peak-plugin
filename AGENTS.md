# @alexzzzz/opencode-deepseek-peak-plugin

## Agent skills

### Issue tracker

Issues live in GitHub Issues (`alexzzzz/opencode-deepseek-peak-plugin`), driven by the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default canonical role names: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Codebase

**Seam.** `src/peak-line.ts` holds the one tested seam: `renderSidebarLine({ body, now, cacheAgeMs })` returns the line a reader sees. `evaluateSchedule` is that same evaluation plus the prefix, state word, duration and tone the wiring colours. `now` is a parameter, never an internal clock read. A behaviour change lands as a case in `tests/peak-line.test.ts` that fails before and passes after.

**Slots.** `SIDEBAR_SLOT` and `STATUS_SLOT` in `src/tui.tsx` are the only slot names in the codebase. `SIDEBAR_SLOT` carries the line; `STATUS_SLOT` carries the fallback dot for terminals where the sidebar does not mount. Relocating either is a one-token change to that constant.

**Guard.** `setup` throws unless `context.app.version` satisfies `SUPPORTED_OPENCODE_RANGE`. The host reads no plugin version field, so the check lives in code.

**Wiring.** `src/tui.tsx` is thin by decision: durable cache, one fetch, one 30-second tick, two slots, and the theme lookup that maps a tone to a colour. No host-boundary test seam exists.

**Build.** `dist/` is committed because `opencode plugin add github:...` installs straight from the repository, so a `src/` change and a `bun run build` belong in the same commit. The build then loads the bundle it just wrote, so an entry the host cannot evaluate fails the build instead of failing at startup. See [CONTRIBUTING.md](./CONTRIBUTING.md) for what the bundle keeps external.

**Publish.** `bun run publish:registry` publishes to the private registry `https://npm.bunny-kingsnake.ts.net/`; see [CONTRIBUTING.md](./CONTRIBUTING.md#publishing).

**Verify.** Commands are `package.json` scripts: `bun test`, `bun run test:live`, `bun run build`, `bunx tsc --noEmit`. After changing `src/tui.tsx`, run the live check in [docs/live-check.md](./docs/live-check.md) by hand; it cannot be automated without a live opencode.