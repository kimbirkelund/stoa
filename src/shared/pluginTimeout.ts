/**
 * How long the backend or frontend of a plugin may take to load. Without a limit, one that hangs
 * keeps the app from opening its window (RPL-47), or the window from showing its workbench
 * (RPL-48).
 */
export const PLUGIN_LOAD_TIMEOUT_MS = 10_000

/** Settles as `loading` does, or rejects with an error that names `what` when that takes too long. */
export async function withinLoadTimeout<T>(loading: Promise<T>, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_resolve, reject) => {
    const error = new Error(`${what} did not load within ${PLUGIN_LOAD_TIMEOUT_MS / 1000} seconds.`)
    timer = setTimeout(() => reject(error), PLUGIN_LOAD_TIMEOUT_MS)
  })
  try {
    // The race also handles a rejection of `loading` that comes after the timeout.
    return await Promise.race([loading, timeout])
  } finally {
    clearTimeout(timer)
  }
}
