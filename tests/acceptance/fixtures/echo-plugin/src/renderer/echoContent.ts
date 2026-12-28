import type { PluginChannel, SectionContent } from '@stoa/plugin-api/renderer'
import './echo.css'

/** A text field whose text goes to the main half, and what comes back: the answer and the event. */
export function echoContent(channel: PluginChannel): SectionContent {
  const text = document.createElement('input')
  text.ariaLabel = 'Text'
  const send = document.createElement('button')
  send.textContent = 'Send'
  const answer = document.createElement('output')
  answer.ariaLabel = 'Answer'
  const event = document.createElement('output')
  event.ariaLabel = 'Event'

  const root = document.createElement('div')
  root.className = 'echo-section'
  root.append(text, send, answer, event)

  send.addEventListener('click', () => {
    channel.invoke('echo', text.value).then(
      (result) => (answer.textContent = String(result)),
      (error: unknown) => (answer.textContent = `Failed: ${String(error)}`)
    )
  })
  const stopListening = channel.on('echoed', (echoed) => (event.textContent = String(echoed)))

  return {
    attach: (container) => container.append(root),
    detach: () => root.remove(),
    dispose: stopListening
  }
}
