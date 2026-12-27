import type { SectionContent, SectionType } from '@stoa/plugin-api/renderer'

/**
 * The content instances of a workbench by section id. A store outside React, because content outlives
 * the components that show it; `subscribe` and `peek` fit `useSyncExternalStore`.
 */
export class SectionContents {
  private readonly contents = new Map<string, SectionContent>()
  private readonly listeners = new Set<() => void>()

  /** The section's content, or undefined when it has none. Safe while rendering. */
  peek(sectionId: string): SectionContent | undefined {
    return this.contents.get(sectionId)
  }

  /** The section's content, created by `type` when it has none (RWB-16). Not while rendering. */
  get(sectionId: string, type: SectionType): SectionContent {
    let content = this.contents.get(sectionId)
    if (!content) {
      content = type.create(sectionId)
      this.contents.set(sectionId, content)
      this.notify()
    }
    return content
  }

  /** Disposes the section's content, if any. A failure is logged, so that other content still goes. */
  dispose(sectionId: string): void {
    const content = this.contents.get(sectionId)
    if (!content) return
    this.contents.delete(sectionId)
    try {
      content.dispose()
    } catch (error) {
      console.error(`Disposing the content of ${sectionId} failed`, error)
    }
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
