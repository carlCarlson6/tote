import { describe, expect, test } from "bun:test"
import {
  countWords,
  deriveTitle,
  formatRelativeTime,
  slugify,
  truncate,
} from "../src/lib/text"

describe("deriveTitle", () => {
  test("uses the first non-empty line", () => {
    expect(deriveTitle("\n\n  # Hello world  \nBody")).toBe("Hello world")
  })

  test("returns Untitled for empty content", () => {
    expect(deriveTitle("")).toBe("Untitled")
    expect(deriveTitle("\n \n\t\n")).toBe("Untitled")
  })

  test("falls back when a line is only a heading marker", () => {
    expect(deriveTitle("#   \nBody")).toBe("Untitled")
  })

  test("truncates long titles", () => {
    const title = deriveTitle(`# ${"a".repeat(200)}`)
    expect(title.length).toBeLessThanOrEqual(80)
    expect(title.endsWith("…")).toBe(true)
  })
})

describe("slugify", () => {
  test("normalizes titles", () => {
    expect(slugify("Café plans & ideas!")).toBe("cafe-plans-ideas")
    expect(slugify("  Multiple   spaces  ")).toBe("multiple-spaces")
    expect(slugify("日本語")).toBe("untitled")
  })
})

describe("truncate", () => {
  test("keeps short text unchanged", () => {
    expect(truncate("short", 10)).toBe("short")
  })

  test("adds an ellipsis", () => {
    expect(truncate("abcdefghij", 6)).toBe("abcde…")
  })
})

describe("formatRelativeTime", () => {
  const now = new Date("2026-10-30T12:00:00Z").getTime()

  test("formats recent times", () => {
    expect(formatRelativeTime(now - 30_000, now)).toBe("just now")
    expect(formatRelativeTime(now - 5 * 60_000, now)).toBe("5m ago")
    expect(formatRelativeTime(now - 3 * 3_600_000, now)).toBe("3h ago")
    expect(formatRelativeTime(now - 2 * 86_400_000, now)).toBe("2d ago")
  })

  test("formats older dates", () => {
    expect(formatRelativeTime(now - 40 * 86_400_000, now)).toContain("Sep")
  })
})

describe("countWords", () => {
  test("counts whitespace-separated words", () => {
    expect(countWords("one two\nthree")).toBe(3)
    expect(countWords("   ")).toBe(0)
  })
})
