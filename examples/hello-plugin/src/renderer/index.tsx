import { reactContent } from '@stoa/plugin-api/react'
import type { PluginChannel, RendererPlugin } from '@stoa/plugin-api/renderer'
import { useEffect, useState } from 'react'
import './hello.css'

type HelloSectionProps = { channel: PluginChannel; onRemove: () => void }

/** Sends a name to the main half, and shows its answer and the event it emits. */
function HelloSection({ channel, onRemove }: HelloSectionProps) {
  const [name, setName] = useState('')
  const [answer, setAnswer] = useState('')
  const [event, setEvent] = useState('')

  // `on` returns the function that stops listening, which is what an effect returns to clean up.
  useEffect(() => channel.on('greeted', (message) => setEvent(String(message))), [channel])

  const send = () => {
    channel.invoke('greet', name).then(
      (greeting) => setAnswer(String(greeting)),
      (error: Error) => setAnswer(`Failed: ${error.message}`)
    )
  }

  return (
    <div className="hello-section">
      <label>
        Name <input value={name} onChange={(change) => setName(change.target.value)} />
      </label>
      <button type="button" onClick={send}>
        Send
      </button>
      <label>
        Answer <output>{answer}</output>
      </label>
      <label>
        Event <output>{event}</output>
      </label>
      <button type="button" onClick={onRemove}>
        Remove section
      </button>
    </div>
  )
}

const plugin: RendererPlugin = {
  id: 'hello',
  activate: ({ channel }) => ({
    sectionTypes: [
      {
        id: 'hello',
        label: 'hello',
        defaultWidth: 320,
        create: (_sectionId, { remove }) =>
          reactContent(() => <HelloSection channel={channel} onRemove={remove} />)
      }
    ]
  })
}

export default plugin
