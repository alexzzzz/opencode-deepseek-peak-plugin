#!/usr/bin/env node
// Pre-push auto-publish for pushes to main.
//
// The publish scripts keep package.json bumped after a successful upload.
// This hook runs that script, commits the bump as `chore: release <version>`,
// and asks for one more `git push` so the release commit is included. A marker
// in the git directory makes that second push skip the publish step.
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { spawnSync } from "node:child_process"
import path from "node:path"
import process from "node:process"

const cwd = process.cwd()
const ZERO_SHA = /^0+$/

function fail(message) {
  console.error(`[pre-push] ${message}`)
  process.exit(1)
}

function git(args, options = {}) {
  return spawnSync("git", args, { cwd, encoding: "utf8", ...options })
}

function runGit(args) {
  const result = git(args)
  if (result.error) fail(`git ${args.join(" ")} failed: ${result.error.message}`)
  if (result.status !== 0) fail(result.stderr.trim() || `git ${args.join(" ")} exited with ${result.status}`)
  return result.stdout.trim()
}

function readPackage() {
  try {
    return JSON.parse(readFileSync(packageJsonPath, "utf8"))
  } catch (error) {
    fail(`cannot read package.json: ${error.message}`)
  }
}

function normalizePackagedPath(entry) {
  return entry.replace(/^\.\//, "").replace(/\/+$/, "")
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function hasGlobMagic(pattern) {
  return /[*?[{]/.test(pattern)
}

function expandBraces(pattern) {
  const open = pattern.indexOf("{")
  if (open === -1) return [pattern]
  let depth = 0
  let close = -1
  for (let index = open; index < pattern.length; index++) {
    if (pattern[index] === "{") depth += 1
    else if (pattern[index] === "}") {
      depth -= 1
      if (depth === 0) {
        close = index
        break
      }
    }
  }
  if (close === -1) return [pattern]
  const body = pattern.slice(open + 1, close)
  const alternatives = []
  let start = 0
  depth = 0
  for (let index = 0; index < body.length; index++) {
    if (body[index] === "{") depth += 1
    else if (body[index] === "}") depth -= 1
    else if (body[index] === "," && depth === 0) {
      alternatives.push(body.slice(start, index))
      start = index + 1
    }
  }
  alternatives.push(body.slice(start))
  if (alternatives.length === 1) return [pattern]
  const prefix = pattern.slice(0, open)
  const suffix = pattern.slice(close + 1)
  const expanded = []
  for (const alternative of alternatives) {
    for (const result of expandBraces(prefix + alternative + suffix)) expanded.push(result)
  }
  return expanded
}

function globSource(pattern) {
  let source = ""
  for (let index = 0; index < pattern.length; index++) {
    const char = pattern[index]
    if (char === "*") {
      if (pattern[index + 1] === "*") {
        while (pattern[index + 1] === "*") index += 1
        if (pattern[index + 1] === "/") {
          index += 1
          source += "(?:.*/)?"
        } else {
          source += ".*"
        }
      } else {
        source += "[^/]*"
      }
    } else if (char === "?") {
      source += "[^/]"
    } else if (char === "[") {
      const match = /^\[([!^]?)([^\]]+)\]/.exec(pattern.slice(index))
      if (match === null) {
        source += "\\["
      } else {
        source += `[${match[1] === "" ? "" : "^"}${match[2].replace(/\\/g, "\\\\")}]`
        index += match[0].length - 1
      }
    } else {
      source += escapeRegExp(char)
    }
  }
  return source
}

function createPathMatcher(entry) {
  if (!hasGlobMagic(entry)) {
    return (file) => file === entry || file.startsWith(`${entry}/`)
  }
  const regexes = expandBraces(entry).map((pattern) => new RegExp(`^${globSource(pattern)}$`))
  return (file) => {
    if (regexes.some((regex) => regex.test(file))) return true
    let slash = file.indexOf("/")
    while (slash !== -1) {
      if (regexes.some((regex) => regex.test(file.slice(0, slash)))) return true
      slash = file.indexOf("/", slash + 1)
    }
    return false
  }
}

function packagedRules(pkg) {
  const entries = ["package.json", ...(Array.isArray(pkg.files) ? pkg.files.map(String) : [])]
  const rules = []
  for (const raw of entries) {
    const entry = raw.trim()
    if (entry === "") continue
    const negated = entry.startsWith("!")
    const pattern = normalizePackagedPath(negated ? entry.slice(1) : entry)
    if (pattern === "") continue
    rules.push({ negated, pattern, matches: createPathMatcher(pattern) })
  }
  return rules
}

function isPackagedPath(file, rules) {
  if (file === "package.json") return true
  if (rules.some((rule) => rule.negated && rule.matches(file))) return false
  return rules.some((rule) => !rule.negated && rule.matches(file))
}

function packagedSearchPaths(rules) {
  const roots = new Set(["package.json"])
  for (const rule of rules) {
    if (rule.negated) continue
    const magic = rule.pattern.search(/[*?[{]/)
    if (magic === -1) {
      roots.add(rule.pattern)
      continue
    }
    const literal = rule.pattern.slice(0, magic)
    const slash = literal.lastIndexOf("/")
    roots.add(slash === -1 ? "." : literal.slice(0, slash) || ".")
  }
  return [...roots]
}

function untrackedFiles(rules) {
  const roots = packagedSearchPaths(rules)
  const files = new Set()
  // npm's `files` whitelist overrides .gitignore, so ignored files under
  // packaged paths can still be packed; list both sets within those roots.
  for (const extraArgs of [["--exclude-standard"], ["--ignored", "--exclude-standard"]]) {
    const result = git(["ls-files", "--others", ...extraArgs, "-z", "--", ...roots])
    if (result.error) fail(`git ls-files failed: ${result.error.message}`)
    if (result.status !== 0) fail(result.stderr.trim() || `git ls-files exited with ${result.status}`)
    for (const file of result.stdout.split("\0")) {
      if (file !== "") files.add(file)
    }
  }
  return [...files]
}

const input = readFileSync(0, "utf8")
const mainUpdates = input
  .split(/\r?\n/)
  .filter(Boolean)
  .map((line) => line.trim().split(/\s+/))
  .filter(
    (parts) =>
      parts.length >= 4 &&
      parts[2] === "refs/heads/main" &&
      !ZERO_SHA.test(parts[1]) &&
      parts[1] !== parts[3],
  )

if (mainUpdates.length === 0) process.exit(0)

const head = runGit(["rev-parse", "HEAD"])
if (!mainUpdates.some((parts) => parts[1] === head)) {
  fail("Only a push of the checked-out main commit can auto-publish. Switch to main and push it.")
}

const packageJsonPath = path.join(cwd, "package.json")
const publishScript = path.join(cwd, "scripts", "publish-registry.mjs")
if (!existsSync(packageJsonPath) || !existsSync(publishScript)) {
  fail("package.json or scripts/publish-registry.mjs is missing; cannot publish.")
}

let pkg = readPackage()
const name = pkg.name ?? "package"
const rules = packagedRules(pkg)
const untrackedPackaged = untrackedFiles(rules).filter((file) => isPackagedPath(file, rules))
if (untrackedPackaged.length > 0) {
  fail(
    `Untracked files under packaged paths would be published but are not in the pushed commit:\n${untrackedPackaged
      .map((file) => `  ${file}`)
      .join("\n")}\nAdd them to the commit or remove them before pushing main.`,
  )
}

const gitDir = runGit(["rev-parse", "--absolute-git-dir"])
const markerPath = path.join(gitDir, "pre-push-published-head")

if (existsSync(markerPath) && readFileSync(markerPath, "utf8").trim() === head) {
  console.log(`[pre-push] ${name}@${pkg.version} was already published for ${head.slice(0, 7)}; continuing push.`)
  process.exit(0)
}

const dirty = runGit(["status", "--porcelain", "--untracked-files=no"])
if (dirty !== "") {
  fail("Working tree has uncommitted tracked changes. Commit or stash them before pushing main so the published package matches the commit.")
}

console.log(`[pre-push] Publishing ${name}@${pkg.version} before pushing main...`)
const published = spawnSync(process.execPath, [publishScript], { cwd, stdio: "inherit", env: process.env })
if (published.error) fail(`Could not run publish-registry.mjs: ${published.error.message}`)
if (published.status !== 0) fail(`Publish failed with exit code ${published.status ?? "unknown"}; push aborted.`)

pkg = readPackage()
const version = pkg.version ?? "unknown"
const changed = runGit(["status", "--porcelain", "--untracked-files=no"])

if (changed !== "") {
  const staged = git(["add", "--update"])
  if (staged.status !== 0) {
    fail(`Published ${name}@${version}, but staging the release changes failed. Commit them manually before pushing.`)
  }
  const committed = spawnSync("git", ["commit", "-m", `chore: release ${version}`], { cwd, stdio: "inherit" })
  if (committed.error || committed.status !== 0) {
    fail(`Published ${name}@${version}, but committing the release changes failed. Commit them manually before pushing.`)
  }
  const releaseHead = runGit(["rev-parse", "HEAD"])
  writeFileSync(markerPath, `${releaseHead}\n`, "utf8")
  console.log(`[pre-push] Published ${name}@${version} and created release commit ${releaseHead.slice(0, 7)}. Push again to send it.`)
  process.exit(1)
}

writeFileSync(markerPath, `${head}\n`, "utf8")
console.log(`[pre-push] Published ${name}@${version}.`)
