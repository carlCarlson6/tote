import { stat } from "node:fs/promises"
import { basename } from "node:path"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  checkoutBranch as checkoutBranchOnDisk,
  listBranches,
  loadConfig,
  saveConfig,
  scanWorkspace,
  type GitConfig,
} from "../lib/git"
import { contractHome, resolveInputPath } from "../lib/path-completion"
import type { Branch, Project, Workspace } from "../types"

export type GitStore = {
  workspaces: Workspace[]
  projects: Project[]
  branches: Map<string, Branch[]>
  rows: GitTreeRow[]
  selectedKey: string | null
  loading: boolean
  loadError: string | null
  statusMessage: string | null
  expandedKeys: Set<string>
  addWorkspace: (path: string) => Promise<boolean>
  removeWorkspace: (id: string) => Promise<boolean>
  refreshWorkspace: (id: string) => Promise<void>
  refreshProject: (projectPath: string) => Promise<void>
  checkoutBranch: (projectPath: string, branchName: string) => Promise<boolean>
  toggleExpand: (key: string) => void
  expand: (key: string) => void
  collapse: (key: string) => void
  selectKey: (key: string) => void
  moveSelection: (delta: number) => void
  setStatusMessage: (message: string | null) => void
}

export type GitTreeRow =
  | {
      kind: "workspace"
      id: string
      name: string
      path: string
      depth: number
      expanded: boolean
    }
  | {
      kind: "project"
      id: string
      name: string
      path: string
      workspaceId: string
      depth: number
      expanded: boolean
    }
  | {
      kind: "branch"
      name: string
      projectPath: string
      current: boolean
      depth: number
    }

export function workspaceRowKey(id: string): string {
  return `workspace:${id}`
}

export function projectRowKey(id: string): string {
  return `project:${id}`
}

export function branchRowKey(projectPath: string, branchName: string): string {
  return `branch:${projectPath}:${branchName}`
}

export function gitRowKey(row: GitTreeRow): string {
  switch (row.kind) {
    case "workspace":
      return workspaceRowKey(row.id)
    case "project":
      return projectRowKey(row.id)
    case "branch":
      return branchRowKey(row.projectPath, row.name)
  }
}

export function useGit(): GitStore {
  const [config, setConfig] = useState<GitConfig>({ workspaces: [] })
  const [projects, setProjects] = useState<Project[]>([])
  const [branches, setBranches] = useState<Map<string, Branch[]>>(new Map())
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set())
  const [selectedKey, setSelectedKey] = useState<string | null>(null)

  const configRef = useRef(config)
  configRef.current = config
  const projectsRef = useRef(projects)
  projectsRef.current = projects

  useEffect(() => {
    let cancelled = false

    setLoading(true)
    setLoadError(null)

    loadConfig()
      .then(async (loaded) => {
        if (cancelled) {
          return
        }

        setConfig(loaded)
        const scannedProjects: Project[] = []
        const scannedBranches = new Map<string, Branch[]>()

        for (const workspace of loaded.workspaces) {
          const workspaceProjects = await scanWorkspace(workspace)
          scannedProjects.push(...workspaceProjects)

          for (const project of workspaceProjects) {
            const projectBranches = await listBranches(project.path)
            scannedBranches.set(project.path, projectBranches)
          }
        }

        if (cancelled) {
          return
        }

        setProjects(scannedProjects)
        setBranches(scannedBranches)
        setLoading(false)
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return
        }

        setLoadError(formatError(error))
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  const persistConfig = useCallback(
    async (next: GitConfig): Promise<boolean> => {
      try {
        await saveConfig(next)
        setConfig(next)
        return true
      } catch (error) {
        setStatusMessage(`config error: ${formatError(error)}`)
        return false
      }
    },
    [],
  )

  const addWorkspace = useCallback(
    async (path: string): Promise<boolean> => {
      const trimmed = path.trim()
      if (!trimmed) {
        setStatusMessage("workspace path is empty")
        return false
      }

      const resolved = resolveInputPath(trimmed)
      const name = basename(resolved)

      if (!name) {
        setStatusMessage("workspace path is invalid")
        return false
      }

      try {
        const stats = await stat(resolved)
        if (!stats.isDirectory()) {
          setStatusMessage("workspace path is not a directory")
          return false
        }
      } catch {
        setStatusMessage("workspace path does not exist")
        return false
      }

      const id = slugify(name)
      const uniqueId = makeUniqueId(id, configRef.current.workspaces.map((w) => w.id))
      const storedPath = contractHome(trimmed.startsWith("~") ? trimmed : resolved)

      const next: GitConfig = {
        workspaces: [
          ...configRef.current.workspaces,
          { id: uniqueId, name, path: storedPath },
        ],
      }

      if (!(await persistConfig(next))) {
        return false
      }

      const workspace = next.workspaces[next.workspaces.length - 1]!
      const workspaceProjects = await scanWorkspace(workspace)
      setProjects((current) => [...current, ...workspaceProjects])

      for (const project of workspaceProjects) {
        const projectBranches = await listBranches(project.path)
        setBranches((current) => {
          const updated = new Map(current)
          updated.set(project.path, projectBranches)
          return updated
        })
      }

      setExpandedKeys((current) => {
        const nextSet = new Set(current)
        nextSet.add(workspaceRowKey(workspace.id))
        return nextSet
      })

      setSelectedKey(workspaceRowKey(workspace.id))
      setStatusMessage(null)
      return true
    },
    [persistConfig],
  )

  const removeWorkspace = useCallback(
    async (id: string): Promise<boolean> => {
      const next: GitConfig = {
        workspaces: configRef.current.workspaces.filter((w) => w.id !== id),
      }

      if (!(await persistConfig(next))) {
        return false
      }

      setProjects((current) => current.filter((p) => p.workspaceId !== id))
      setBranches((current) => {
        const updated = new Map(current)
        for (const project of projectsRef.current) {
          if (project.workspaceId === id) {
            updated.delete(project.path)
          }
        }
        return updated
      })

      setExpandedKeys((current) => {
        const updated = new Set(current)
        for (const key of current) {
          if (key === workspaceRowKey(id) || key.startsWith(`${workspaceRowKey(id)}:`)) {
            updated.delete(key)
          }
        }
        return updated
      })

      setSelectedKey((current) => (current?.startsWith(workspaceRowKey(id)) ? null : current))
      setStatusMessage(null)
      return true
    },
    [persistConfig],
  )

  const refreshWorkspace = useCallback(
    async (id: string): Promise<void> => {
      const workspace = configRef.current.workspaces.find((w) => w.id === id)
      if (!workspace) {
        return
      }

      setStatusMessage(`refreshing ${workspace.name}…`)

      const workspaceProjects = await scanWorkspace(workspace)

      setProjects((current) => {
        const withoutOld = current.filter((p) => p.workspaceId !== id)
        return [...withoutOld, ...workspaceProjects].sort((a, b) =>
          a.workspaceId === b.workspaceId
            ? a.name.localeCompare(b.name)
            : a.workspaceId.localeCompare(b.workspaceId),
        )
      })

      const newBranches = new Map(branches)
      for (const project of projectsRef.current) {
        if (project.workspaceId === id) {
          newBranches.delete(project.path)
        }
      }

      for (const project of workspaceProjects) {
        const projectBranches = await listBranches(project.path)
        newBranches.set(project.path, projectBranches)
      }

      setBranches(newBranches)
      setStatusMessage(null)
    },
    [branches],
  )

  const refreshProject = useCallback(
    async (projectPath: string): Promise<void> => {
      const projectBranches = await listBranches(projectPath)
      setBranches((current) => {
        const updated = new Map(current)
        updated.set(projectPath, projectBranches)
        return updated
      })
    },
    [],
  )

  const checkoutBranch = useCallback(
    async (projectPath: string, branchName: string): Promise<boolean> => {
      const project = projectsRef.current.find((p) => p.path === projectPath)
      const label = project ? project.name : projectPath

      setStatusMessage(`checking out ${branchName}…`)
      const result = await checkoutBranchOnDisk(projectPath, branchName)

      if (!result.ok) {
        setStatusMessage(`${label}: ${result.error}`)
        return false
      }

      await refreshProject(projectPath)
      setStatusMessage(`${label}: switched to ${branchName}`)
      return true
    },
    [refreshProject],
  )

  const toggleExpand = useCallback((key: string) => {
    setExpandedKeys((current) => {
      const next = new Set(current)
      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })
  }, [])

  const expand = useCallback((key: string) => {
    setExpandedKeys((current) => {
      if (current.has(key)) {
        return current
      }
      return new Set([...current, key])
    })
  }, [])

  const collapse = useCallback((key: string) => {
    setExpandedKeys((current) => {
      const next = new Set(current)
      next.delete(key)
      return next
    })
  }, [])

  const selectKey = useCallback((key: string) => {
    setSelectedKey(key)
  }, [])

  const rows = useMemo<GitTreeRow[]>(() => {
    const rows: GitTreeRow[] = []

    for (const workspace of config.workspaces) {
      const workspaceKey = workspaceRowKey(workspace.id)
      const workspaceExpanded = expandedKeys.has(workspaceKey)

      rows.push({
        kind: "workspace",
        id: workspace.id,
        name: workspace.name,
        path: workspace.path,
        depth: 0,
        expanded: workspaceExpanded,
      })

      if (!workspaceExpanded) {
        continue
      }

      const workspaceProjects = projects.filter((p) => p.workspaceId === workspace.id)
      for (const project of workspaceProjects) {
        const projectKey = projectRowKey(project.id)
        const projectExpanded = expandedKeys.has(projectKey)

        rows.push({
          kind: "project",
          id: project.id,
          name: project.name,
          path: project.path,
          workspaceId: project.workspaceId,
          depth: 1,
          expanded: projectExpanded,
        })

        if (!projectExpanded) {
          continue
        }

        const projectBranches = branches.get(project.path) ?? []
        for (const branch of projectBranches) {
          rows.push({
            kind: "branch",
            name: branch.name,
            projectPath: project.path,
            current: branch.current,
            depth: 2,
          })
        }
      }
    }

    return rows
  }, [config.workspaces, projects, branches, expandedKeys])

  const moveSelection = useCallback(
    (delta: number) => {
      if (rows.length === 0) {
        return
      }

      const currentIndex = selectedKey
        ? rows.findIndex((row) => gitRowKey(row) === selectedKey)
        : -1
      const nextIndex = Math.min(
        rows.length - 1,
        Math.max(0, (currentIndex === -1 ? 0 : currentIndex) + delta),
      )
      setSelectedKey(gitRowKey(rows[nextIndex]!))
    },
    [rows, selectedKey],
  )

  return {
    workspaces: config.workspaces,
    projects,
    branches,
    rows,
    selectedKey,
    loading,
    loadError,
    statusMessage,
    expandedKeys,
    addWorkspace,
    removeWorkspace,
    refreshWorkspace,
    refreshProject,
    checkoutBranch,
    toggleExpand,
    expand,
    collapse,
    selectKey,
    moveSelection,
    setStatusMessage,
  }
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
}

function makeUniqueId(base: string, existing: string[]): string {
  if (!existing.includes(base)) {
    return base
  }

  let index = 2
  while (existing.includes(`${base}-${index}`)) {
    index++
  }

  return `${base}-${index}`
}

function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }

  return String(error)
}
