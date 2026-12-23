# @alexzzzz/opencode-deepseek-peak-plugin

## Agent skills

### Issue tracker

Issues live in GitHub Issues (`alexzzzz/opencode-deepseek-peak-plugin`), driven by the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default canonical role names: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Codebase

**Seam.** `src/peak-line.ts` holds the tested line seam: `renderSidebarLine({ body, now, cacheAgeMs })` returns the line a reader sees. `evaluateSchedule` is that same evaluation plus the prefix, state word, duration and tone the wiring colours. `now` is a parameter, never an internal clock read. A line behaviour change lands as a case in `tests/peak-line.test.ts` that fails before and passes after. `src/refresh-policy.ts` holds the pure refresh decision, `src/tick-schedule.ts` holds the pure delay to the next UTC minute boundary, and `src/version-guard.ts` holds the pure host check; each has its own table-driven test suite. `src/refresh-schedule.ts` holds the refresh write gate, the shared schedule view and the immediate repaint after a successful write, with injected fetch, cache update, clock and displayed-moment inputs, so its suite runs offline.

**Slots.** `SIDEBAR_SLOT` and `STATUS_SLOT` in `src/slots.ts` are the only slot names in the codebase; `src/tui.tsx` imports them. `SIDEBAR_SLOT` carries the line; `STATUS_SLOT` carries the fallback dot for terminals where the sidebar does not mount. Relocating either is a one-token change to that constant.

**Guard.** `setup` throws unless `context.app.version` satisfies `SUPPORTED_OPENCODE_RANGE` via `assertSupportedHost` in `src/version-guard.ts`. The host reads no plugin version field, so the check lives in code.

**Wiring.** `src/tui.tsx` is thin by decision: durable cache, one shared schedule view, refresh through the pure policy (retry cooldown, single in-flight request, timeout, abort on cleanup), one UTC-minute-boundary timer that reschedules from each tick, two slots, and the theme lookup that maps a tone to a colour. The slot line and dot bind the shared view reactively, so a boundary tick repaints them. `tests/tui-boundary.test.ts` runs `setup` offline under a fake clock and drives the sidebar slot into OpenTUI's test renderer. `src/server.ts` is a no-op server entry: it exists only so the server lists the package for `/plugins` updates.

**Build.** `dist/` is committed because `opencode plugin add github:...` installs straight from the repository, so a `src/` change and a `bun run build` belong in the same commit. The build then loads the bundle it just wrote, so an entry the host cannot evaluate fails the build instead of failing at startup. See [CONTRIBUTING.md](./CONTRIBUTING.md) for what the bundle keeps external.

**Publish.** Pushing `main` publishes to the private registry `https://npm.bunny-kingsnake.ts.net/` through the tracked `.githooks/pre-push` hook (enabled by `prepare`, or run `git config core.hooksPath .githooks` once). The hook refuses uncommitted tracked changes and untracked files that `npm pack` would include from the manifest's `files` patterns (globs and `!` exclusions), always-packed `package.json`, README, LICENSE/LICENCE and `main`/`bin` targets, including gitignored files, except gitignored files under `publishGenerated` paths, which the publish check rebuilds; it skips branches, tags, and up-to-date pushes. If the local version is unpublished, it publishes and the push continues; if the version is already published, the script bumps the patch version, the hook commits `chore: release <version>`, and the push stops; run `git push` again. To publish manually instead, run `bun run publish:registry`, commit the bumped manifest, and push with `git push --no-verify`. `scripts/publish-registry.mjs` picks the first unpublished version with `scripts/publish-version.mjs` (refusing anything not newer than registry `latest`), runs `npm run check`, packs the tarball and uploads it over SSH to the registry host. After every change to the plugin, push `main` and then run `opencode plugin update @alexzzzz/opencode-deepseek-peak-plugin@latest` and `opencode plugin check`; the host loads the published package from the registry, never a local copy. A change that is not published and updated is not done.

**Verify.** Commands are `package.json` scripts: `bun test`, `bun run test:live`, `bun run build`, `bunx tsc --noEmit`. After changing `src/tui.tsx`, run the live check in [docs/live-check.md](./docs/live-check.md) by hand; it cannot be automated without a live opencode.