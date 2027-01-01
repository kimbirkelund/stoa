// @vitest-environment jsdom
import type { ClientId } from '@stoa/plugin-api/shared'
import { Loopback } from '@stoa/plugin-api/testing'
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import backendPlugin from '../backend'
import plugin from './index'

// Tells React that the tests wrap what changes the content in `act`.
vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)

const remove = vi.fn()
let container: HTMLElement
let dispose: () => Promise<void>

/** Shows a new section, connected to the plugin's own backend. */
beforeEach(async () => {
  const channel = new Loopback(backendPlugin).channelFor('window-1' as ClientId)
  const [sectionType] = plugin.activate({ channel }).sectionTypes
  const content = sectionType.create('section-1', { remove })
  container = document.createElement('div')
  document.body.append(container)
  await act(async () => content.attach(container))
  dispose = () =>
    act(async () => {
      content.detach()
      content.dispose()
    })
})
afterEach(async () => {
  await dispose()
  container.remove()
  remove.mockReset()
})

/** The field, or the output, with this label. */
function labelled(text: string): HTMLElement {
  const label = [...container.querySelectorAll('label')].find((candidate) =>
    candidate.textContent.startsWith(text)
  )
  if (!label?.control) throw new Error(`Nothing is labelled "${text}".`)
  return label.control
}

async function click(text: string) {
  const button = [...container.querySelectorAll('button')].find(
    (candidate) => candidate.textContent === text
  )
  if (!button) throw new Error(`There is no button "${text}".`)
  await act(async () => button.click())
}

async function enterName(name: string) {
  await act(async () => {
    const field = labelled('Name')
    // React overrides `value` on the element itself, and would miss a change made through that.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, name)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

it('shows the answer and the event for the name sent', async () => {
  await enterName('Ada')
  await click('Send')
  expect(labelled('Answer').textContent).toBe('Hello, Ada!')
  expect(labelled('Event').textContent).toBe('Greeted Ada')
})

it('shows why a call failed', async () => {
  await click('Send')
  expect(labelled('Answer').textContent).toBe('Failed: A name is required.')
  expect(labelled('Event').textContent).toBe('')
})

it('removes its section', async () => {
  await click('Remove section')
  expect(remove).toHaveBeenCalledOnce()
})
