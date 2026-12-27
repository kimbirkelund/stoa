import type { SectionContent, SectionContext, SectionType } from '@stoa/plugin-api/renderer'
import { failedContent } from './failedContent'

/**
 * The content instances of a workbench by section id. A store outside React, because content outlives
 * the components that show it; `subscribe` and `peek` fit `useSyncExternalStore`.
 */
export class SectionContents {
  private readonly contents = new Map<string, SectionContent>()
  private readonly attached = new Set<SectionContent>()
  private readonly listeners = new Set<() => void>()

  /** The section's content, or undefined when it has none. Safe while rendering. */
  peek(sectionId: string): SectionContent | undefined {
    return this.contents.get(sectionId)
  }

  /**
   * The section's content, created by `type` when it has none (RWB-16). Not while rendering. When that
   * fails, it is logged and the section gets content that says so, and `type` is not asked again.
   */
  get(sectionId: string, type: SectionType, context: SectionContext): SectionContent {
    let content = this.contents.get(sectionId)
    if (!content) {
      content = create(sectionId, type, context)
      this.contents.set(sectionId, content)
      this.notify()
    }
    return content
  }

  /**
   * Attaches the section's content to `container` (RPL-7) and returns the function that detaches it
   * (RPL-8). Does nothing when `content` is no longer the section's, as when StrictMode runs effects
   * again after the content they were for has been disposed.
   */
  attach(sectionId: string, content: SectionContent, container: HTMLElement): () => void {
    if (this.peek(sectionId) !== content) return () => {}
    this.attached.add(content)
    logFailure(`Attaching the content of ${sectionId}`, () => content.attach(container))
    return () => this.detach(sectionId, content)
  }

  private detach(sectionId: string, content: SectionContent): void {
    if (!this.attached.delete(content)) return
    logFailure(`Detaching the content of ${sectionId}`, () => content.detach())
  }

  /** Disposes the section's content, if any, detached first (RPL-9). A failure is logged, so that other content still goes. */
  dispose(sectionId: string): void {
    const content = this.contents.get(sectionId)
    if (!content) return
    this.contents.delete(sectionId)
    this.detach(sectionId, content)
    logFailure(`Disposing the content of ${sectionId}`, () => content.dispose())
    this.notify()
  }

  disposeAll(): void {
    for (const id of [...this.contents.keys()]) this.dispose(id)
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private notify(): void {
    for (const listener of [...this.listeners]) listener()
  }
}

function create(sectionId: string, type: SectionType, context: SectionContext): SectionContent {
  try {
    const content = type.create(sectionId, context) as SectionContent | undefined
    if (!content) throw new Error(`The section type "${type.id}" returned no content.`)
    return content
  } catch (error) {
    console.error(`Creating the content of ${sectionId} failed`, error)
    return failedContent(error, context)
  }
}

function logFailure(what: string, action: () => void): void {
  try {
    action()
  } catch (error) {
    console.error(`${what} failed`, error)
  }
}
