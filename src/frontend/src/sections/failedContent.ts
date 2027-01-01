import type { SectionContent, SectionContext } from '@stoa/plugin-api/renderer'

/** Stands in for content that its section type failed to create: says why, and can be removed. */
export function failedContent(error: unknown, { remove }: SectionContext): SectionContent {
  let element: HTMLElement | undefined

  function build(): HTMLElement {
    const message = document.createElement('p')
    message.setAttribute('role', 'alert')
    message.textContent = `This section could not be shown: ${
      error instanceof Error ? error.message : String(error)
    }`
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'workbench__button'
    button.textContent = 'Remove section'
    button.addEventListener('click', remove)
    const root = document.createElement('div')
    root.className = 'workbench__placeholder'
    root.append(message, button)
    return root
  }

  return {
    attach: (container) => container.append((element ??= build())),
    detach: () => element?.remove(),
    dispose: () => {}
  }
}
