import { readdir, mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  emptyWorkspace,
  findStoredName,
  isValidWorkspaceName,
  parseWorkspace,
  serializeWorkspace,
  validateNewWorkspaceName,
  type Workspace
} from '../shared/workspace'

// Workspaces are stored as `<name>.yaml` files in an app-managed directory
// (model A, C-3). The config root is overridable via STOA_CONFIG_DIR (used by
// tests and the acceptance suite to point at a throwaway directory).
export function configDir(): string {
  return process.env.STOA_CONFIG_DIR ?? join(homedir(), '.config', 'stoa')
}

export function workspacesDir(): string {
  return join(configDir(), 'workspaces')
}

function workspaceFile(name: string): string {
  return join(workspacesDir(), `${name}.yaml`)
}

// RWS-3: the persisted workspaces, by name, sorted. Missing dir → none yet.
export async function listWorkspaceNames(): Promise<string[]> {
  try {
    const entries = await readdir(workspacesDir())
    return entries
      .filter((f) => f.endsWith('.yaml'))
      .map((f) => f.slice(0, -'.yaml'.length))
      .sort((a, b) => a.localeCompare(b))
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw err
  }
}

// The name under which a new workspace is to be stored. Throws on an invalid name
// (RWL-4) and on a case-insensitive duplicate (RWL-3).
export async function resolveNewWorkspaceName(name: string): Promise<string> {
  const existing = await listWorkspaceNames()
  const validation = validateNewWorkspaceName(name, existing)
  if (!validation.ok) {
    throw new Error(
      validation.reason === 'invalid'
        ? `Invalid workspace name: ${name}`
        : `A workspace named "${name.trim()}" already exists.`
    )
  }
  return validation.name
}

// RWL-2: create a new, empty workspace and persist it. Checks the name first.
export async function createWorkspace(name: string): Promise<Workspace> {
  const workspace = emptyWorkspace(await resolveNewWorkspaceName(name))
  await mkdir(workspacesDir(), { recursive: true })
  await writeFile(workspaceFile(workspace.name), serializeWorkspace(workspace), 'utf8')
  return workspace
}

// RWS-10: the name under which the workspace is stored, ignoring the casing of
// `name`. Throws on an invalid name before it reads anything (RWS-9), and if no
// single stored workspace matches (RWS-4).
export async function resolveWorkspaceName(name: string): Promise<string> {
  if (!isValidWorkspaceName(name)) throw new Error(`Invalid workspace name: ${name}`)
  const stored = findStoredName(name, await listWorkspaceNames())
  if (stored === undefined) {
    throw new Error(`No workspace named "${name}", or several that differ only in casing.`)
  }
  return stored
}

// RWS-1/RWL-1: load a workspace by name. Throws if missing or corrupt (RWS-4). The
// result has the name it is stored under, which is its identity, whatever the file says.
export async function readWorkspace(name: string): Promise<Workspace> {
  const stored = await resolveWorkspaceName(name)
  const text = await readFile(workspaceFile(stored), 'utf8')
  return { ...parseWorkspace(text), name: stored }
}
