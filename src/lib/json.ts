/** Pretty-print a JSON value with two-space indentation. */
export function formatJson(text: string): string | null {
  if (text.trim().length === 0) {
    return null
  }

  try {
    const value: unknown = JSON.parse(text)
    return JSON.stringify(value, null, 2) ?? null
  } catch {
    return null
  }
}
