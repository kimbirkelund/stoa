import { useEffect, useLayoutEffect, useRef, useState, type JSX } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor } from 'storybook/test'
import type { SectionContent } from '../renderer'
import { reactContent } from '.'

/** Stands in for the host: an element that content is attached to and detached from. */
function Host({ makeContent }: { makeContent: () => SectionContent }): JSX.Element {
  const [content] = useState(makeContent)
  const [shown, setShown] = useState(true)
  const container = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!shown || !container.current) return
    content.attach(container.current)
    return () => content.detach()
  }, [content, shown])
  return (
    <>
      <button type="button" onClick={() => setShown(!shown)}>
        {shown ? 'Detach' : 'Attach'}
      </button>
      <button
        type="button"
        onClick={() => {
          setShown(false)
          // As a host does: after the detach, while React may still be working.
          queueMicrotask(() => content.dispose())
        }}
      >
        Dispose
      </button>
      <div ref={container} data-testid="container" style={{ height: 200 }} />
    </>
  )
}

const mounted = fn()
const unmounted = fn()

function Counter(): JSX.Element {
  const [count, setCount] = useState(0)
  useEffect(() => {
    mounted()
    return () => {
      unmounted()
    }
  }, [])
  return (
    <button type="button" style={{ height: '100%' }} onClick={() => setCount(count + 1)}>
      Count {count}
    </button>
  )
}

const meta = {
  title: 'Platform/reactContent',
  component: Host,
  args: { makeContent: () => reactContent(() => <Counter />) },
  parameters: { a11y: { test: 'error' } },
  beforeEach: () => {
    mounted.mockClear()
    unmounted.mockClear()
  }
} satisfies Meta<typeof Host>

export default meta
type Story = StoryObj<typeof meta>

// RPL-8 — the same tree, with its state and elements, is there after every detach and attach.
export const KeepsState: Story = {
  play: async ({ canvas, userEvent }) => {
    const container = canvas.getByTestId('container')
    const counter = await canvas.findByRole('button', { name: 'Count 0' })
    await expect(counter.getBoundingClientRect().height).toBe(200)
    await userEvent.click(counter)
    for (let round = 0; round < 2; round++) {
      await userEvent.click(canvas.getByRole('button', { name: 'Detach' }))
      await waitFor(() => expect(container).toBeEmptyDOMElement())
      await userEvent.click(canvas.getByRole('button', { name: 'Attach' }))
      await expect(await canvas.findByRole('button', { name: 'Count 1' })).toBe(counter)
      await expect(container.childElementCount).toBe(1)
    }
    await expect(mounted).toHaveBeenCalledOnce()
    await expect(unmounted).not.toHaveBeenCalled()
  }
}

// RPL-9 — the tree is unmounted when the content is disposed.
export const Disposes: Story = {
  play: async ({ canvas, userEvent }) => {
    await canvas.findByRole('button', { name: 'Count 0' })
    await userEvent.click(canvas.getByRole('button', { name: 'Dispose' }))
    await waitFor(() => expect(unmounted).toHaveBeenCalledOnce())
    await expect(canvas.getByTestId('container')).toBeEmptyDOMElement()
  }
}

function Broken(): JSX.Element {
  const [broken, setBroken] = useState(false)
  if (broken) throw new Error('out of order')
  return (
    <button type="button" onClick={() => setBroken(true)}>
      Break
    </button>
  )
}

// RPL-10 — an error in the tree shows a fallback in the container, and leaves the host alone.
export const ShowsFallback: Story = {
  args: { makeContent: () => reactContent(() => <Broken />) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Break' }))
    const fallback = await canvas.findByRole('alert')
    await expect(fallback).toHaveTextContent('out of order')
    await expect(canvas.getByTestId('container')).toContainElement(fallback)
    await expect(canvas.getByRole('button', { name: 'Detach' })).toBeVisible()
  }
}

// RPL-10 — also when the render function itself throws.
export const RenderFunctionThrows: Story = {
  args: {
    makeContent: () =>
      reactContent(() => {
        throw new Error('nothing to show')
      })
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('alert')).toHaveTextContent('nothing to show')
  }
}
