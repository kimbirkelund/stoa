/**
 * The window position arguments for a launch by the system tests: the top-left corner of the screen,
 * so that the windows of a local run do not open in the middle of the developer's work. None in CI,
 * or when `args` name a position.
 */
export function windowPositionArgs(args: readonly string[]): string[] {
  if (process.env['CI'] !== undefined) return []
  if (args.some((arg) => arg.startsWith('--position'))) return []
  return ['--position=0,0']
}
