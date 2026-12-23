import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test"
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { tmpdir } from "node:os"
import path from "node:path"

const repoRoot = path.resolve(import.meta.dir, "..")
const TEST_TIMEOUT = 120_000
setDefaultTimeout(TEST_TIMEOUT)
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

function run(command: string, args: string[], cwd: string) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8" })
  if (result.error) throw result.error
  return result
}

function git(args: string[], cwd: string) {
  const result = run("git", args, cwd)
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr || result.stdout}`)
  }
  return result
}

interface FixtureOptions {
  readonly files?: string[]
  readonly gitignore?: string
}

function createFixture(options: FixtureOptions = {}) {
  const root = mkdtempSync(path.join(tmpdir(), "peak-pre-push-"))
  tempDirs.push(root)
  const remote = path.join(root, "remote.git")
  const repo = path.join(root, "repo")
  mkdirSync(remote)
  mkdirSync(repo)

  git(["init", "--bare"], remote)
  git(["init", "-b", "main"], repo)

  cpSync(path.join(repoRoot, ".githooks"), path.join(repo, ".githooks"), { recursive: true })
  chmodSync(path.join(repo, ".githooks", "pre-push"), 0o755)
  mkdirSync(path.join(repo, "scripts"))
  writeFileSync(
    path.join(repo, "scripts", "publish-registry.mjs"),
    [
      'import { writeFileSync } from "node:fs"',
      'writeFileSync("publish-called.txt", process.cwd())',
      "",
    ].join("\n"),
  )
  writeFileSync(
    path.join(repo, "package.json"),
    `${JSON.stringify(
      {
        name: "@test/peak-plugin",
        version: "1.0.0",
        files: options.files ?? ["dist", "src", "README.md", "LICENSE"],
      },
      null,
      2,
    )}\n`,
  )
  if (options.gitignore !== undefined) {
    writeFileSync(path.join(repo, ".gitignore"), options.gitignore)
  }
  mkdirSync(path.join(repo, "src"))
  mkdirSync(path.join(repo, "dist"))
  writeFileSync(path.join(repo, "README.md"), "# fixture\n")
  writeFileSync(path.join(repo, "LICENSE"), "MIT\n")
  writeFileSync(path.join(repo, "src", "index.ts"), "export const value = 1\n")
  writeFileSync(path.join(repo, "dist", "index.js"), "export const value = 1\n")

  git(["add", "."], repo)
  git(
    ["-c", "user.email=test@example.com", "-c", "user.name=Test User", "commit", "-m", "initial"],
    repo,
  )

  return { root, remote, repo }
}

function pushMain(repo: string, remote: string) {
  return run("git", ["-c", "core.hooksPath=.githooks", "push", "-u", remote, "main"], repo)
}

describe("pre-push hook", () => {
  for (const packagedPath of ["src/untracked.ts", "dist/untracked.js"]) {
    test(`refuses a push to main with untracked ${packagedPath} before publishing`, () => {
      const { repo, remote } = createFixture()
      writeFileSync(path.join(repo, packagedPath), "export const extra = 1\n")

      const pushed = pushMain(repo, remote)

      expect(pushed.status).not.toBe(0)
      expect(`${pushed.stdout}\n${pushed.stderr}`).toContain(packagedPath)
      expect(existsSync(path.join(repo, "publish-called.txt"))).toBe(false)
    }, TEST_TIMEOUT)
  }

  test("reaches the publisher for a clean committed tree", () => {
    const { repo, remote } = createFixture()

    const pushed = pushMain(repo, remote)

    expect(pushed.status).toBe(0)
    expect(existsSync(path.join(repo, "publish-called.txt"))).toBe(true)
    expect(git(["rev-parse", "refs/heads/main"], remote).stdout.trim()).toBe(
      git(["rev-parse", "HEAD"], repo).stdout.trim(),
    )
  }, TEST_TIMEOUT)

  test("ignores untracked files outside packaged paths", () => {
    const { repo, remote } = createFixture()
    writeFileSync(path.join(repo, "scratch.txt"), "not packaged\n")

    const pushed = pushMain(repo, remote)

    expect(pushed.status).toBe(0)
    expect(existsSync(path.join(repo, "publish-called.txt"))).toBe(true)
  }, TEST_TIMEOUT)

  test("refuses gitignored untracked files under packaged paths before publishing", () => {
    const { repo, remote } = createFixture({ gitignore: "*.tmp\ntemp/\n" })

    for (const packagedPath of ["src/ignored.tmp", "dist/ignored.tmp", "src/temp/ignored.ts"]) {
      mkdirSync(path.dirname(path.join(repo, packagedPath)), { recursive: true })
      writeFileSync(path.join(repo, packagedPath), "ignored but packaged\n")

      const pushed = pushMain(repo, remote)

      expect(pushed.status).not.toBe(0)
      expect(`${pushed.stdout}\n${pushed.stderr}`).toContain(packagedPath)
      expect(existsSync(path.join(repo, "publish-called.txt"))).toBe(false)
      rmSync(path.join(repo, packagedPath))
    }
  }, TEST_TIMEOUT)

  test("ignores gitignored untracked files outside packaged paths", () => {
    const { repo, remote } = createFixture({ gitignore: "*.tmp\n" })
    writeFileSync(path.join(repo, "scratch.tmp"), "not packaged\n")

    const pushed = pushMain(repo, remote)

    expect(pushed.status).toBe(0)
    expect(existsSync(path.join(repo, "publish-called.txt"))).toBe(true)
  }, TEST_TIMEOUT)

  test("matches glob entries in files when refusing untracked files", () => {
    const { repo, remote } = createFixture({ files: ["dist/*.js", "src/**/*.ts"] })

    for (const packagedPath of ["dist/extra.js", "src/nested/extra.ts"]) {
      mkdirSync(path.dirname(path.join(repo, packagedPath)), { recursive: true })
      writeFileSync(path.join(repo, packagedPath), "glob matched\n")

      const pushed = pushMain(repo, remote)

      expect(pushed.status).not.toBe(0)
      expect(`${pushed.stdout}\n${pushed.stderr}`).toContain(packagedPath)
      expect(existsSync(path.join(repo, "publish-called.txt"))).toBe(false)
      rmSync(path.join(repo, packagedPath), { recursive: true, force: true })
    }

    writeFileSync(path.join(repo, "dist", "unmatched.txt"), "outside glob\n")
    const pushed = pushMain(repo, remote)
    expect(pushed.status).toBe(0)
    expect(existsSync(path.join(repo, "publish-called.txt"))).toBe(true)
  }, TEST_TIMEOUT)

  test("honors negated files entries when refusing untracked files", () => {
    const { repo, remote } = createFixture({ files: ["dist", "!dist/secret.*"] })

    writeFileSync(path.join(repo, "dist", "other.js"), "packaged\n")
    const refused = pushMain(repo, remote)
    expect(refused.status).not.toBe(0)
    expect(`${refused.stdout}\n${refused.stderr}`).toContain("dist/other.js")
    expect(existsSync(path.join(repo, "publish-called.txt"))).toBe(false)

    rmSync(path.join(repo, "dist", "other.js"))
    writeFileSync(path.join(repo, "dist", "secret.js"), "excluded\n")
    const allowed = pushMain(repo, remote)
    expect(allowed.status).toBe(0)
    expect(existsSync(path.join(repo, "publish-called.txt"))).toBe(true)
  }, TEST_TIMEOUT)
})
