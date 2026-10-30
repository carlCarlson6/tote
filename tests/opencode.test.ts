import { afterEach, describe, expect, test } from "bun:test"
import {
  closeOpencodeSplit,
  createOpencodeSplit,
  findOpencode,
  isGhostty,
  isOpencodeEnabled,
  type OpencodeSplit,
} from "../src/lib/opencode"

const originalArgv = process.argv.slice()
const originalEnv = { ...process.env }
const originalPlatform = process.platform

afterEach(() => {
  process.argv = originalArgv.slice()
  process.env = { ...originalEnv }
  Object.defineProperty(process, "platform", { value: originalPlatform })
})

function setDarwinGhostty(): void {
  Object.defineProperty(process, "platform", { value: "darwin" })
  process.env.TERM_PROGRAM = "ghostty"
}

describe("isOpencodeEnabled", () => {
  test("is enabled by default", () => {
    expect(isOpencodeEnabled()).toBe(true)
  })

  test("is disabled by --no-opencode", () => {
    process.argv = [...originalArgv, "--no-opencode"]
    expect(isOpencodeEnabled()).toBe(false)
  })

  test("is disabled by TOTE_OPENCODE=0", () => {
    process.env.TOTE_OPENCODE = "0"
    expect(isOpencodeEnabled()).toBe(false)
  })
})

describe("isGhostty", () => {
  test("is true when running in Ghostty on macOS", () => {
    setDarwinGhostty()
    expect(isGhostty()).toBe(true)
  })

  test("is false on non-macOS", () => {
    process.env.TERM_PROGRAM = "ghostty"
    Object.defineProperty(process, "platform", { value: "linux" })
    expect(isGhostty()).toBe(false)
  })

  test("is false for other terminals", () => {
    Object.defineProperty(process, "platform", { value: "darwin" })
    process.env.TERM_PROGRAM = "iTerm.app"
    expect(isGhostty()).toBe(false)
  })
})

describe("findOpencode", () => {
  test("returns the absolute path when opencode is on PATH", () => {
    expect(findOpencode()).toMatch(/opencode$/)
  })

  test("falls back to 'opencode' when not found", () => {
    process.env.PATH = "/usr/bin:/bin"
    expect(findOpencode()).toBe("opencode")
  })
})

describe("createOpencodeSplit", () => {
  test("returns null when not in Ghostty", async () => {
    Object.defineProperty(process, "platform", { value: "darwin" })
    process.env.TERM_PROGRAM = "iTerm.app"

    const runner = () => {
      throw new Error("should not be called")
    }

    expect(await createOpencodeSplit("/tmp", runner)).toBeNull()
  })

  test("returns null when disabled", async () => {
    setDarwinGhostty()
    process.argv = [...originalArgv, "--no-opencode"]

    const runner = () => {
      throw new Error("should not be called")
    }

    expect(await createOpencodeSplit("/tmp", runner)).toBeNull()
  })

  test("returns the terminal id from AppleScript", async () => {
    setDarwinGhostty()

    const runner = (script: string): string => {
      expect(script).toContain("split currentTerm direction right")
      expect(script).toContain(findOpencode())
      expect(script).toContain('"/Users/test"')
      return "  terminal-id-123  \n"
    }

    expect(await createOpencodeSplit("/Users/test", runner)).toEqual({
      terminalId: "terminal-id-123",
    })
  })

  test("returns null when AppleScript fails", async () => {
    setDarwinGhostty()

    const runner = (): string => {
      throw new Error("AppleScript error")
    }

    expect(await createOpencodeSplit("/Users/test", runner)).toBeNull()
  })
})

describe("closeOpencodeSplit", () => {
  test("does nothing when split is null", () => {
    closeOpencodeSplit(null, () => {
      throw new Error("should not be called")
    })
  })

  test("closes the terminal by id", () => {
    const split: OpencodeSplit = { terminalId: "terminal-id-123" }
    const calls: string[] = []

    closeOpencodeSplit(split, (script) => {
      calls.push(script)
      return ""
    })

    expect(calls).toHaveLength(1)
    expect(calls[0]).toContain('close terminal id "terminal-id-123"')
  })

  test("swallows errors when the terminal is already closed", () => {
    const split: OpencodeSplit = { terminalId: "terminal-id-123" }

    closeOpencodeSplit(split, () => {
      throw new Error("terminal not found")
    })
  })
})
