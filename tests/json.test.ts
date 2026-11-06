import { describe, expect, test } from "bun:test"
import { formatJson } from "../src/lib/json"

describe("formatJson", () => {
  test("pretty-prints objects with two-space indentation", () => {
    expect(formatJson('{"name":"tote","nested":{"ok":true}}')).toBe(
      [
        "{",
        '  "name": "tote",',
        '  "nested": {',
        '    "ok": true',
        "  }",
        "}",
      ].join("\n"),
    )
  })

  test("pretty-prints arrays", () => {
    expect(formatJson('["one",2,false,null]')).toBe(
      ["[", '  "one",', "  2,", "  false,", "  null", "]"].join("\n"),
    )
  })

  test("ignores surrounding whitespace", () => {
    expect(formatJson('\n  {"ok":true}  \n')).toBe('{\n  "ok": true\n}')
  })

  test("keeps string escapes intact", () => {
    expect(formatJson('{"line":"one\\ntwo"}')).toBe('{\n  "line": "one\\ntwo"\n}')
  })

  test("returns null for invalid JSON", () => {
    expect(formatJson('{"name":}')).toBeNull()
    expect(formatJson('{"name":"tote",}')).toBeNull()
    expect(formatJson("plain text")).toBeNull()
  })

  test("returns null for empty text", () => {
    expect(formatJson("")).toBeNull()
    expect(formatJson("   \n")).toBeNull()
  })

  test("accepts JSON primitives", () => {
    expect(formatJson("42")).toBe("42")
    expect(formatJson('"hello"')).toBe('"hello"')
    expect(formatJson("null")).toBe("null")
  })
})
