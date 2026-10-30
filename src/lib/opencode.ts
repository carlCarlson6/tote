import { execFile, execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { promisify } from "node:util"

const execFileAsync = promisify(execFile)

export type OpencodeSplit = {
  terminalId: string
}

export type AppleScriptRunner = (script: string) => string | Promise<string>

function defaultRunner(script: string): string {
  return execFileSync("osascript", ["-e", script], { encoding: "utf8" })
}

function defaultAsyncRunner(script: string): Promise<string> {
  return execFileAsync("osascript", ["-e", script]).then(({ stdout }) => stdout)
}

export function isOpencodeEnabled(): boolean {
  if (process.argv.includes("--no-opencode")) {
    return false
  }

  if (process.env.TOTE_OPENCODE === "0") {
    return false
  }

  return true
}

export function isGhostty(): boolean {
  return process.env.TERM_PROGRAM === "ghostty" && process.platform === "darwin"
}

export function findOpencode(): string {
  const paths = (process.env.PATH ?? "").split(":")

  for (const dir of paths) {
    if (!dir) {
      continue
    }

    const candidate = join(dir, "opencode")
    if (existsSync(candidate)) {
      return candidate
    }
  }

  return "opencode"
}

export async function createOpencodeSplit(
  cwd: string,
  runner: AppleScriptRunner = defaultAsyncRunner,
): Promise<OpencodeSplit | null> {
  if (!isGhostty() || !isOpencodeEnabled()) {
    return null
  }

  const opencodePath = findOpencode()

  const script = `
tell application "Ghostty"
    set currentTerm to focused terminal of selected tab of front window
    set cfg to new surface configuration
    set command of cfg to ${JSON.stringify(opencodePath)}
    set initial working directory of cfg to ${JSON.stringify(cwd)}
    set newTerm to split currentTerm direction right with configuration cfg
    focus currentTerm
    return id of newTerm
end tell
  `.trim()

  try {
    const terminalId = (await runner(script)).trim()
    if (!terminalId) {
      return null
    }

    return { terminalId }
  } catch (error) {
    console.warn("tote: could not open OpenCode split:", error)
    return null
  }
}

export function closeOpencodeSplit(
  split: OpencodeSplit | null | undefined,
  runner: AppleScriptRunner = defaultRunner,
): void {
  if (!split) {
    return
  }

  const script = `
tell application "Ghostty"
    try
        close terminal id ${JSON.stringify(split.terminalId)}
    end try
end tell
  `.trim()

  try {
    runner(script)
  } catch {
    // The user may have already closed the split manually.
  }
}
