import { afterEach, beforeEach, expect, it, vi, type MockInstance } from 'vitest'
import { inOrder, QuitHold, type QuitTask } from './quitHold'

/** A task that is done once its `end` was called and `finish` or `fail` settled it. */
class FakeTask implements QuitTask {
  isDone = false
  finish!: () => void
  fail!: (error: Error) => void
  end = vi.fn(
    () =>
      new Promise<void>((resolve, reject) => {
        this.finish = () => {
          this.isDone = true
          resolve()
        }
        this.fail = reject
      })
  )
}

const quit = vi.fn()
const forceQuit = vi.fn()
const settle = () => new Promise((resolve) => setTimeout(() => setImmediate(resolve)))

/** Whether the hold let the quit continue. */
function willQuit(hold: QuitHold): boolean {
  const preventDefault = vi.fn()
  hold.onWillQuit({ preventDefault })
  return preventDefault.mock.calls.length === 0
}

let logged: MockInstance<typeof console.error>
beforeEach(() => {
  vi.clearAllMocks()
  logged = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

it('lets the quit continue when every task is done', () => {
  const task = new FakeTask()
  task.isDone = true
  expect(willQuit(new QuitHold([task], { quit, forceQuit }))).toBe(true)
  expect(task.end).not.toHaveBeenCalled()
})

it('ends all tasks together, then quits once and lets that quit continue', async () => {
  const [first, second, done] = [new FakeTask(), new FakeTask(), new FakeTask()]
  done.isDone = true
  const hold = new QuitHold([first, second, done], { quit, forceQuit })
  expect(willQuit(hold)).toBe(false)
  expect(first.end).toHaveBeenCalledOnce()
  expect(second.end).toHaveBeenCalledOnce()
  expect(done.end).not.toHaveBeenCalled()

  first.finish()
  await settle()
  expect(quit).not.toHaveBeenCalled()
  second.finish()
  await settle()
  expect(quit).toHaveBeenCalledOnce()
  expect(willQuit(hold)).toBe(true)
  expect(forceQuit).not.toHaveBeenCalled()
})

it('quits only after the event that was held, also when the tasks end at once', async () => {
  const task: QuitTask = { isDone: false, end: () => Promise.resolve() }
  willQuit(new QuitHold([task], { quit, forceQuit }))
  // Everything that needs no new turn of the event loop has run by then.
  await new Promise<void>((resolve) => queueMicrotask(() => process.nextTick(resolve)))
  expect(quit).not.toHaveBeenCalled()
  await settle()
  expect(quit).toHaveBeenCalledOnce()
})

it('holds a repeated quit without ending the tasks again', () => {
  const task = new FakeTask()
  const hold = new QuitHold([task], { quit, forceQuit })
  willQuit(hold)
  expect(willQuit(hold)).toBe(false)
  expect(task.end).toHaveBeenCalledOnce()
})

it('holds a later quit anew when the one that followed did not end the app', async () => {
  const task = new FakeTask()
  const hold = new QuitHold([task], { quit, forceQuit })
  willQuit(hold)
  task.finish()
  await settle()
  expect(quit).toHaveBeenCalledOnce()

  // There is something to end again.
  task.isDone = false
  expect(willQuit(hold)).toBe(false)
  expect(task.end).toHaveBeenCalledTimes(2)
  task.finish()
  await settle()
  expect(quit).toHaveBeenCalledTimes(2)
  expect(willQuit(hold)).toBe(true)
})

it('logs a failure, and ends the process by force once every task has settled', async () => {
  const [first, second] = [new FakeTask(), new FakeTask()]
  const hold = new QuitHold([first, second], { quit, forceQuit })
  willQuit(hold)
  const failure = new Error('still running')
  first.fail(failure)
  await settle()
  expect(forceQuit).not.toHaveBeenCalled()
  second.finish()
  await settle()
  expect(logged).toHaveBeenCalledWith(expect.any(String), failure)
  expect(forceQuit).toHaveBeenCalledOnce()
  expect(quit).not.toHaveBeenCalled()
})

it('ends tasks in order, also after a failure, which it passes on', async () => {
  const [first, done, last] = [new FakeTask(), new FakeTask(), new FakeTask()]
  done.isDone = true
  const task = inOrder(first, done, last)
  const ended = expect(task.end()).rejects.toThrow('still running')
  await settle()
  expect(last.end).not.toHaveBeenCalled()

  first.fail(new Error('still running'))
  await settle()
  expect(done.end).not.toHaveBeenCalled()
  expect(last.end).toHaveBeenCalledOnce()
  expect(task.isDone).toBe(false)
  last.finish()
  await ended
})
