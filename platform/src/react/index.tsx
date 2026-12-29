/**
 * An optional helper for the renderer half of a plugin that draws its sections with React. It uses
 * the `react` and `react-dom` that the plugin's own project installs. No other entry needs them.
 *
 * @packageDocumentation
 */

import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { SectionContent } from '../renderer'
import { ContentTree } from './ContentTree'

/**
 * Makes the content of a section from React. `render` returns what the section shows; it is called
 * as a component, so it can use hooks.
 *
 * The content has a React root of its own, using your plugin's copy of React. The tree stays mounted
 * while the section is not shown, with its state, and is unmounted shortly after `dispose`. An effect
 * therefore runs once, not each time the section is shown. The first render follows shortly after the
 * first `attach`; the section can have been detached again by then.
 *
 * The tree is in an element as high as the section's content area. When the tree throws while
 * rendering, that element shows the error instead.
 *
 * To free something of your own with the content, extend it:
 *
 * ```ts
 * const content = reactContent(() => <Clock timer={timer} />)
 * return {
 *   ...content,
 *   dispose: () => {
 *     content.dispose()
 *     timer.stop()
 *   }
 * }
 * ```
 *
 * @since 1.0
 */
export function reactContent(render: () => ReactNode): SectionContent {
  const element = document.createElement('div')
  element.style.height = '100%'
  const root = createRoot(element)
  let rendered = false

  return {
    attach: (container) => {
      container.append(element)
      if (rendered) return
      rendered = true
      root.render(<ContentTree render={render} />)
    },
    detach: () => {
      // Removing a focused element does not tell it that it lost focus.
      const focused = document.activeElement
      if (focused instanceof HTMLElement && element.contains(focused)) focused.blur()
      element.remove()
    },
    dispose: () => {
      // Not at once: a host that uses the same copy of React can be in the middle of its own work, and
      // React cannot unmount a root then.
      queueMicrotask(() => root.unmount())
    }
  }
}
