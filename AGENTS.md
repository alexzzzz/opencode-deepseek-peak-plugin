# @alexzzzz/opencode-deepseek-peak-plugin

## Agent skills

### Issue tracker

Opening, reading or triaging an issue: `docs/agents/issue-tracker.md`.

### Triage labels

Applying or reading triage labels: `docs/agents/triage-labels.md`.

### Domain docs

Glossary and ADR conventions: `docs/agents/domain.md`.

## Codebase

**Seam.** `src/peak-line.ts` holds the tested line seam: `renderSidebarLine({ body, now, cacheAgeMs })` returns the line a reader sees. `evaluateSchedule` is that same evaluation plus the prefix, state word, duration and tone the wiring colours. `now` is a parameter, never an internal clock read. A line behaviour change lands as a case in `tests/peak-line.test.ts` that fails before and passes after. `src/refresh-policy.ts` holds the pure refresh decision, `src/tick-schedule.ts` holds the pure delay to the next UTC minute boundary, and `src/version-guard.ts` holds the pure host check; each has its own table-driven test suite. `src/refresh-schedule.ts` holds the refresh write gate, the shared schedule view and the immediate repaint after a successful write, with injected fetch, cache update, clock and displayed-moment inputs, so its suite runs offline.

**Slots.** `SIDEBAR_SLOT` and `STATUS_SLOT` in `src/slots.ts` are the only slot names in the codebase; `src/tui.tsx` imports them. `SIDEBAR_SLOT` carries the line; `STATUS_SLOT` carries the fallback dot for terminals where the sidebar does not mount. Relocating either is a one-token change to that constant.

**Guard.** `setup` throws unless `context.app.version` satisfies `SUPPORTED_OPENCODE_RANGE` via `assertSupportedHost` in `src/version-guard.ts`. The host reads no plugin version field, so the check lives in code.

**Wiring.** `src/tui.tsx` is thin by decision: durable cache, one shared schedule view, refresh through the pure policy (retry cooldown, single in-flight request, timeout, abort on cleanup), one UTC-minute-boundary timer that reschedules from each tick, two slots, and the theme lookup that maps a tone to a colour. The slot line and dot bind the shared view reactively, so a boundary tick repaints them. `tests/tui-boundary.test.ts` runs `setup` offline under a fake clock and drives the sidebar slot into OpenTUI's test renderer. `src/server.ts` is a no-op server entry: it exists only so the server lists the package for `/plugins` updates.

**Build.** `dist/` is committed because `opencode plugin add github:...` installs straight from the repository, so a `src/` change and a `bun run build` belong in the same commit. The build then loads the bundle it just wrote, so an entry the host cannot evaluate fails the build instead of failing at startup. See [CONTRIBUTING.md](./CONTRIBUTING.md) for what the bundle keeps external.

**Publish.** Pushing `main` publishes: the pre-push hook runs `publish:registry`; when the version is taken it bumps it, commits `chore: release <version>` and stops the push, so push again. Then run `opencode plugin update @alexzzzz/opencode-deepseek-peak-plugin@latest` and `opencode plugin check`; the host loads the published package from the registry, never a local copy. Registry, hook and manual-publish procedure: "Плагины OpenCode" in the global `AGENTS.md`.

**Verify.** Commands are `package.json` scripts: `bun test`, `bun run test:live`, `bun run build`, `bunx tsc --noEmit`. After changing `src/tui.tsx`, run the live check in [docs/live-check.md](./docs/live-check.md) by hand; it cannot be automated without a live opencode.