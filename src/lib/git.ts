import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { basename, join, resolve } from "node:path"
import type { Branch, Project, Workspace } from "../types"
import { expandHome } from "./path-completion"

export type GitConfig = {
  workspaces: Workspace[]
}

const CONFIG_FILE = "workspaces.json"

function configDir(): string {
  const xdgConfig = process.env.XDG_CONFIG_HOME?.trim()
  if (xdgConfig) {
    return join(resolve(expandHome(xdgConfig)), "tote")
  }

  return join(homedir(), ".config", "tote")
}

export function configPath(): string {
  return join(configDir(), CONFIG_FILE)
}

export async function loadConfig(): Promise<GitConfig> {
  const path = configPath()

  try {
    const raw = await readFile(path, "utf8")
    const parsed = JSON.parse(raw) as GitConfig
    return { workspaces: parsed.workspaces ?? [] }
  } catch (error) {
    if (isNotFound(error)) {
      return { workspaces: [] }
    }

    throw error
  }
}

export async function saveConfig(config: GitConfig): Promise<void> {
  const dir = configDir()
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, CONFIG_FILE), JSON.stringify(config, null, 2), "utf8")
}

export async function scanWorkspace(workspace: Workspace): Promise<Project[]> {
  const projects: Project[] = []
  const resolvedPath = expandHome(workspace.path)

  try {
    const entries = await readdir(resolvedPath, { withFileTypes: true })
    const directories = entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(resolvedPath, entry.name))

    const results = await Promise.all(
      directories.map(async (dir) => {
        const gitDir = join(dir, ".git")
        try {
          const stats = await stat(gitDir)
          if (!stats.isDirectory()) {
            return null
          }
        } catch {
          return null
        }

        return {
          id: `${workspace.id}:${basename(dir)}`,
          name: basename(dir),
          path: dir,
          workspaceId: workspace.id,
        }
      }),
    )

    for (const project of results) {
      if (project) {
        projects.push(project)
      }
    }
  } catch {
    // Workspace path may be missing or unreadable; return empty list.
  }

  return projects.sort((a, b) => a.name.localeCompare(b.name))
}

export async function listBranches(projectPath: string): Promise<Branch[]> {
  const output = await git(projectPath, ["branch", "--format=%(refname:short)|%(HEAD)"])
  const lines = output.split("\n").filter((line) => line.trim())

  return lines.map((line) => {
    const [name, headMarker] = line.split("|")
    return {
      name: name ?? line,
      current: headMarker === "*",
    }
  })
}

export async function isDirty(projectPath: string): Promise<boolean> {
  const output = await git(projectPath, ["status", "--porcelain"])
  return output.trim().length > 0
}

export async function checkoutBranch(
  projectPath: string,
  branchName: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const dirty = await isDirty(projectPath)
  if (dirty) {
    return { ok: false, error: "working tree is dirty" }
  }

  try {
    await git(projectPath, ["checkout", branchName])
    return { ok: true }
  } catch (error) {
    return { ok: false, error: formatError(error) }
  }
}

export async function currentBranch(projectPath: string): Promise<string | null> {
  try {
    const output = await git(projectPath, ["branch", "--show-current"])
    const name = output.trim()
    return name || null
  } catch {
    return null
  }
}

function git(cwd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = Bun.spawn(["git", ...args], {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
    })

    const stdout: string[] = []
    const stderr: string[] = []

    proc.stdout.pipeTo(
      new WritableStream({
        write(chunk) {
          stdout.push(new TextDecoder().decode(chunk))
        },
      }),
    )

    proc.stderr.pipeTo(
      new WritableStream({
        write(chunk) {
          stderr.push(new TextDecoder().decode(chunk))
        },
      }),
    )

    void proc.exited.then((code) => {
      const out = stdout.join("")
      const err = stderr.join("").trim()

      if (code !== 0) {
        reject(new Error(err || `git exited with code ${code}`))
      } else {
        resolve(out)
      }
    })
  })
}

function isNotFound(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT"
}

function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }

  return String(error)
}
