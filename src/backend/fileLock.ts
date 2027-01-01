import { DatabaseSync } from 'node:sqlite'

const SQLITE_BUSY = 5

export interface FileLock {
  release(): void
}

/**
 * Locks the file at `path`, which it creates if needed; undefined if another process, or another
 * call in this one, has the lock.
 *
 * Node has no file locks of its own, but SQLite takes one that the operating system releases when
 * the process ends, however it ends. So a killed process never leaves the lock behind. The file
 * stays: removing it would let two processes lock different files at the same path.
 */
export function tryLockFile(path: string): FileLock | undefined {
  const file = new DatabaseSync(path, { timeout: 0 })
  try {
    // The journal in memory, as nothing is written and a file would be left beside this one.
    file.exec('PRAGMA journal_mode = MEMORY; BEGIN EXCLUSIVE')
  } catch (err) {
    file.close()
    if ((err as { errcode?: number }).errcode === SQLITE_BUSY) return undefined
    throw err
  }
  return { release: () => file.close() }
}
