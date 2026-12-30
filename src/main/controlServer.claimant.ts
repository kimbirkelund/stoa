import { basename, dirname, join } from 'node:path'
import { claim } from './controlServer'
import { tryLockFile } from './fileLock'

// A process for controlServer.test.ts, which runs several of them at once. It claims
// each address it is sent and reports the outcome, takes only the lock of an address and
// keeps it, or hangs.
export type ClaimantMessage = { claim: string } | { lock: string } | { hang: true }

// Kept here, because a lock is released when it is garbage collected.
const locks: unknown[] = []

process.on('message', (message: ClaimantMessage) => {
  if ('claim' in message) {
    void claim(message.claim, { workspace: 'work' }).then(
      ({ status }) => process.send?.(status),
      (err: unknown) => process.send?.(String(err))
    )
  } else if ('lock' in message) {
    const { lock: address } = message
    const lock = tryLockFile(join(dirname(address), `${basename(address, '.sock')}.lock`))
    locks.push(lock)
    process.send?.(lock ? 'locked' : 'not locked')
  } else {
    process.send?.('hanging', () => {
      for (;;);
    })
  }
})
process.on('disconnect', () => process.exit())
process.send?.('ready')
