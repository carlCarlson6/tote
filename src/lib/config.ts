import { homedir } from "node:os"
import { join, resolve } from "node:path"

function expandHome(input: string): string {
  if (input === "~") {
    return homedir()
  }

  if (input.startsWith("~/")) {
    return join(homedir(), input.slice(2))
  }

  return input
}

export function configDir(): string {
  const fromEnv = process.env.TOTE_CONFIG_DIR?.trim()
  if (fromEnv) {
    return resolve(expandHome(fromEnv))
  }

  return join(homedir(), ".tote", "config")
}

export function configFilePath(filename: string): string {
  return join(configDir(), filename)
}
