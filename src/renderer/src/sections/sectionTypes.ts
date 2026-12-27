import type { ReactNode } from 'react'

/** What a section's content is given to act on its section. */
export interface SectionActions {
  /** Removes the section; behind the content's own "Remove section" button (RWB-10). */
  onRemove: () => void
}

/**
 * The content of one section. It lives from the first time its section is shown until the section is
 * gone, across the mounts and unmounts of what `render` returns (RWB-17).
 */
export interface SectionContent {
  /** What the section shows. Called on every render: no hooks and no side effects. */
  render: (actions: SectionActions) => ReactNode
  /**
   * Frees what the content holds (RWB-18). Called once. What `render` returned can still be mounted
   * then, and unmount later.
   */
  dispose: () => void
}

/** A kind of section (RWB-13), and the factory of its content (RWB-15). */
export interface SectionType {
  id: string
  /** Follows "Add" on the type's button (RWB-14). */
  label: string
  /** Width in px of a new section (RWB-9). */
  defaultWidth: number
  /** Smallest width in px; the deck's own default when absent. */
  minWidth?: number
  /**
   * Makes the content of a section. May have side effects, so it is never called while rendering.
   *
   * `sectionId` is unique only within the current state of one workbench. The same id can be passed
   * again while earlier content for it is still ending, as under StrictMode or in a reopened
   * workbench, so do not use it as the id of anything outside the content, such as a process.
   */
  create: (sectionId: string) => SectionContent
}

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
