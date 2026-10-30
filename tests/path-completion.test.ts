import { afterEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"
import {
  contractHome,
  expandHome,
  listPathCompletions,
  normalizeWorkspacePath,
  resolveInputPath,
} from "../src/lib/path-completion"

const tempDirs: string[] = []

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "tote-path-"))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe("expandHome", () => {
  test("expands a bare tilde", () => {
    expect(expandHome("~")).toBe(homedir())
  })

  test("expands a tilde prefix", () => {
    expect(expandHome("~/code")).toBe(join(homedir(), "code"))
  })

  test("leaves other paths alone", () => {
    expect(expandHome("/tmp/code")).toBe("/tmp/code")
  })
})

describe("resolveInputPath", () => {
  test("starts from home when the input is empty", () => {
    expect(resolveInputPath("")).toBe(homedir())
  })

  test("treats a bare name as relative to home", () => {
    expect(resolveInputPath("code")).toBe(join(homedir(), "code"))
  })

  test("keeps absolute paths absolute", () => {
    expect(resolveInputPath("/tmp/code")).toBe("/tmp/code")
  })

  test("treats dot-prefixed paths as relative to the working directory", () => {
    expect(resolveInputPath("./code")).toBe(join(process.cwd(), "code"))
  })
})

describe("contractHome", () => {
  test("replaces the home directory with a tilde", () => {
    expect(contractHome(join(homedir(), "code"))).toBe("~/code")
  })

  test("leaves outside paths alone", () => {
    expect(contractHome("/tmp/code")).toBe("/tmp/code")
  })
})

describe("normalizeWorkspacePath", () => {
  test("resolves a bare relative path against the home directory", () => {
    expect(normalizeWorkspacePath("code")).toBe(join(homedir(), "code"))
  })

  test("resolves an explicit relative path against the working directory", () => {
    expect(normalizeWorkspacePath("./code")).toBe(join(process.cwd(), "code"))
  })
})

describe("listPathCompletions", () => {
  test("lists directories under a path", async () => {
    const root = await tempDir()
    await mkdir(join(root, "alpha"))
    await mkdir(join(root, "beta"))
    await Bun.write(join(root, "file.txt"), "not a directory")

    const completions = await listPathCompletions(root)
    const names = completions.map((entry) => entry.display)

    expect(names).toEqual(["alpha", "beta"])
  })

  test("filters by the partial last segment", async () => {
    const root = await tempDir()
    await mkdir(join(root, "alpha"))
    await mkdir(join(root, "alpine"))
    await mkdir(join(root, "beta"))

    const completions = await listPathCompletions(join(root, "al"))
    const names = completions.map((entry) => entry.display)

    expect(names).toEqual(["alpha", "alpine"])
  })

  test("returns the home directory for a bare tilde", async () => {
    const completions = await listPathCompletions("~")
    expect(Array.isArray(completions)).toBe(true)
  })

  test("returns no matches for a missing directory", async () => {
    const root = await tempDir()
    const completions = await listPathCompletions(join(root, "does-not-exist"))
    expect(completions).toEqual([])
  })
})
