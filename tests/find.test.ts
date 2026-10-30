import { describe, expect, test } from "bun:test"
import {
  findMatches,
  matchIndexFromOffset,
  previousMatchIndexFromOffset,
  replaceMatches,
} from "../src/lib/find"

describe("findMatches", () => {
  test("returns nothing for an empty query", () => {
    expect(findMatches("some text", "")).toEqual([])
  })

  test("matches case-insensitively by default", () => {
    expect(findMatches("Body and body", "body")).toEqual([
      { start: 0, end: 4 },
      { start: 9, end: 13 },
    ])
  })

  test("matches case-sensitively when requested", () => {
    expect(findMatches("Body and body", "body", { caseSensitive: true })).toEqual([
      { start: 9, end: 13 },
    ])
  })

  test("finds non-overlapping matches", () => {
    expect(findMatches("aaaa", "aa")).toEqual([
      { start: 0, end: 2 },
      { start: 2, end: 4 },
    ])
  })

  test("treats the query literally", () => {
    expect(findMatches("a.b axb a.b", "a.b")).toEqual([
      { start: 0, end: 3 },
      { start: 8, end: 11 },
    ])
  })

  test("uses string offsets for non-ASCII text", () => {
    expect(findMatches("café body café", "body")).toEqual([{ start: 5, end: 9 }])
  })
})

describe("find cursor helpers", () => {
  const matches = findMatches("one two one three one", "one")

  test("finds the first match at or after an offset", () => {
    expect(matchIndexFromOffset(matches, 0)).toBe(0)
    expect(matchIndexFromOffset(matches, 1)).toBe(1)
  })

  test("wraps around at the end", () => {
    expect(matchIndexFromOffset(matches, 100)).toBe(0)
  })

  test("finds the previous match before an offset", () => {
    expect(previousMatchIndexFromOffset(matches, 19)).toBe(2)
    expect(previousMatchIndexFromOffset(matches, 4)).toBe(0)
  })

  test("wraps around at the start", () => {
    expect(previousMatchIndexFromOffset(matches, 0)).toBe(2)
  })
})

describe("replaceMatches", () => {
  test("replaces every match in one pass", () => {
    const text = "one two one three"
    const matches = findMatches(text, "one")

    expect(replaceMatches(text, matches, "1")).toBe("1 two 1 three")
  })

  test("keeps text around matches intact", () => {
    expect(replaceMatches("a-b-a", findMatches("a-b-a", "a"), "")).toBe("-b-")
  })
})
