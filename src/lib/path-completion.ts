import { readdir, stat } from "node:fs/promises"
import { homedir } from "node:os"
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path"

export type PathCompletion = {
  path: string
  display: string
  isDirectory: boolean
}

export function expandHome(input: string): string {
  if (input === "~") {
    return homedir()
  }

  if (input.startsWith("~/")) {
    return join(homedir(), input.slice(2))
  }

  return input
}

/** Replace the home directory prefix with `~` for display and storage. */
export function contractHome(input: string): string {
  const home = homedir()

  if (input === home) {
    return "~"
  }

  if (input.startsWith(`${home}${sep}`)) {
    return `~${input.slice(home.length)}`
  }

  return input
}

export async function listPathCompletions(input: string): Promise<PathCompletion[]> {
  const trimmed = input.trim()
  const expanded = resolveInputPath(trimmed)

  try {
    const stats = await stat(expanded)
    if (stats.isDirectory()) {
      return listDirectoryEntries(expanded)
    }
  } catch {
    // Path does not exist yet; try the parent directory.
  }

  const parent = dirname(expanded)
  const prefix = basename(expanded).toLowerCase()

  try {
    const entries = await listDirectoryEntries(parent)
    return entries.filter((entry) => entry.display.toLowerCase().startsWith(prefix))
  } catch {
    return []
  }
}

/**
 * Resolve user input for completion. `~` goes to the home directory, bare
 * relative names start from home, and `./` or `../` stay relative to the
 * current working directory.
 */
export function resolveInputPath(input: string): string {
  if (input === "") {
    return homedir()
  }

  if (input.startsWith("~")) {
    return expandHome(input)
  }

  if (isAbsolute(input)) {
    return input
  }

  if (input === "." || input === ".." || input.startsWith("./") || input.startsWith("../")) {
    return resolve(input)
  }

  return join(homedir(), input)
}

async function listDirectoryEntries(dir: string): Promise<PathCompletion[]> {
  let entries: string[]

  try {
    entries = await readdir(dir)
  } catch {
    return []
  }

  const results: PathCompletion[] = []

  for (const name of entries) {
    if (name.startsWith(".")) {
      continue
    }

    const path = join(dir, name)

    try {
      const stats = await stat(path)
      if (stats.isDirectory()) {
        results.push({ path, display: name, isDirectory: true })
      }
    } catch {
      // Skip entries we cannot stat.
    }
  }

  results.sort((a, b) => a.display.localeCompare(b.display))
  return results
}

export function normalizeWorkspacePath(input: string): string {
  return resolve(resolveInputPath(input.trim()))
}
