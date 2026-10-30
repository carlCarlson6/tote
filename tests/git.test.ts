import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"
import {
  checkoutBranch,
  configPath,
  isDirty,
  listBranches,
  loadConfig,
  saveConfig,
  scanWorkspace,
} from "../src/lib/git"
import type { Workspace } from "../src/types"

const tempDirs: string[] = []
let originalXdgConfigHome: string | undefined

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "tote-git-"))
  tempDirs.push(dir)
  return dir
}

beforeEach(async () => {
  originalXdgConfigHome = process.env.XDG_CONFIG_HOME
  const configDir = await tempDir()
  process.env.XDG_CONFIG_HOME = configDir
})

afterEach(async () => {
  process.env.XDG_CONFIG_HOME = originalXdgConfigHome
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function gitInit(dir: string): Promise<void> {
  const proc = Bun.spawn(["git", "init"], { cwd: dir })
  await proc.exited
  if (proc.exitCode !== 0) {
    throw new Error(`git init failed in ${dir}`)
  }
}

async function gitCommit(dir: string, message: string): Promise<void> {
  await Bun.spawn(["git", "config", "user.email", "test@example.com"], { cwd: dir }).exited
  await Bun.spawn(["git", "config", "user.name", "Test"], { cwd: dir }).exited
  await Bun.spawn(["git", "commit", "--allow-empty", "-m", message], { cwd: dir }).exited
}

async function gitBranch(dir: string, name: string): Promise<void> {
  const proc = Bun.spawn(["git", "branch", name], { cwd: dir })
  await proc.exited
  if (proc.exitCode !== 0) {
    throw new Error(`git branch ${name} failed in ${dir}`)
  }
}

describe("git config", () => {
  test("loadConfig returns empty workspaces when missing", async () => {
    const config = await loadConfig()
    expect(config.workspaces).toEqual([])
  })

  test("saveConfig persists workspaces", async () => {
    const config = {
      workspaces: [{ id: "code", name: "code", path: "/home/user/code" }],
    }

    await saveConfig(config)
    const loaded = await loadConfig()
    expect(loaded.workspaces).toEqual(config.workspaces)
    expect(configPath()).toEndWith(join("tote", "workspaces.json"))
  })
})

describe("scanWorkspace", () => {
  test("finds direct child git repositories", async () => {
    const workspace = await tempDir()
    const projectA = join(workspace, "project-a")
    const projectB = join(workspace, "project-b")
    const notGit = join(workspace, "not-git")

    await mkdir(projectA)
    await mkdir(projectB)
    await mkdir(notGit)
    await gitInit(projectA)
    await gitInit(projectB)

    const projects = await scanWorkspace({ id: "ws", name: basename(workspace), path: workspace })
    const names = projects.map((p) => p.name).sort()

    expect(names).toEqual(["project-a", "project-b"])
  })

  test("returns empty array when workspace is missing", async () => {
    const projects = await scanWorkspace({ id: "ws", name: "missing", path: "/does/not/exist" })
    expect(projects).toEqual([])
  })
})

describe("listBranches", () => {
  test("lists local branches and marks current", async () => {
    const repo = await tempDir()
    await gitInit(repo)
    await gitCommit(repo, "initial")
    await gitBranch(repo, "feature")

    const branches = await listBranches(repo)
    const names = branches.map((b) => b.name)

    expect(names).toContain("main")
    expect(names).toContain("feature")
    expect(branches.find((b) => b.name === "main")?.current).toBe(true)
    expect(branches.find((b) => b.name === "feature")?.current).toBe(false)
  })
})

describe("isDirty", () => {
  test("returns false for clean repo", async () => {
    const repo = await tempDir()
    await gitInit(repo)
    await gitCommit(repo, "initial")

    expect(await isDirty(repo)).toBe(false)
  })

  test("returns true when working tree has changes", async () => {
    const repo = await tempDir()
    await gitInit(repo)
    await writeFile(join(repo, "file.txt"), "change")

    expect(await isDirty(repo)).toBe(true)
  })
})

describe("checkoutBranch", () => {
  test("switches branch when clean", async () => {
    const repo = await tempDir()
    await gitInit(repo)
    await gitCommit(repo, "initial")
    await gitBranch(repo, "feature")

    const result = await checkoutBranch(repo, "feature")
    expect(result.ok).toBe(true)

    const branches = await listBranches(repo)
    expect(branches.find((b) => b.name === "feature")?.current).toBe(true)
  })

  test("blocks checkout when dirty", async () => {
    const repo = await tempDir()
    await gitInit(repo)
    await gitCommit(repo, "initial")
    await gitBranch(repo, "feature")
    await writeFile(join(repo, "file.txt"), "change")

    const result = await checkoutBranch(repo, "feature")
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toContain("dirty")
    }
  })
})
