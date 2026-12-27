// What stories need to look at a terminal and type in it.

/** The one element in `root` that matches; throws when there is none. */
export const element = (root: HTMLElement, selector: string): HTMLElement => {
  const found = root.querySelector<HTMLElement>(selector)
  if (!found) throw new Error(`No ${selector}`)
  return found
}

/** The rows of the first terminal in `root`, without trailing spaces. */
export const screenLines = (root: HTMLElement): string[] =>
  Array.from(element(root, '.xterm-rows').children, (row) =>
    (row.textContent ?? '').replaceAll('\u00a0', ' ').trimEnd()
  )

// By hand for keys that are not a plain character: xterm goes by the key code of the key, as browsers
// give it, and userEvent gives another one or none.
export const pressKey = (target: HTMLElement, key: KeyboardEventInit): void => {
  const init = { ...key, bubbles: true, cancelable: true }
  target.dispatchEvent(new KeyboardEvent('keydown', init))
  target.dispatchEvent(new KeyboardEvent('keyup', init))
}
