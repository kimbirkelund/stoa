/**
 * What the host gives a section's content to act on its section.
 *
 * @since 1.0
 */
export interface SectionContext {
  /** Removes the section, as when the user closes it. The host then disposes the content. */
  remove: () => void
}

/**
 * The content of one section. The host creates it when the section is first shown and keeps it until
 * the section is gone, also while the section is not shown, as when the user switches to another
 * tab. In between it attaches and detaches the content, any number of times.
 *
 * Content is made of plain DOM, so it can use any framework, or none. `@stoa/plugin-api/react` has a
 * helper that makes it from React.
 *
 * @since 1.0
 */
export interface SectionContent {
  /**
   * Shows the content in `container`: an empty element, in the page, that is for this content alone.
   * It has the size of the section's content area; content that is larger scrolls. The theme's CSS
   * custom properties apply in it.
   */
  attach(container: HTMLElement): void
  /**
   * Takes the content out of its container, because the section is no longer shown. Leave the
   * container empty, and keep what is needed to attach again, perhaps to another container.
   */
  detach(): void
  /**
   * Frees what the content holds. Called once, when the content is not attached, and nothing is
   * called on the content afterwards.
   */
  dispose(): void
}

/**
 * A kind of section that the user can add, and the factory of the content of its sections.
 *
 * @since 1.0
 */
export interface SectionType {
  /** Identifies the type, and must be unique among the types of all plugins. */
  id: string
  /** Follows "Add" on the button that adds a section of this type. */
  label: string
  /** Width in px of a new section. */
  defaultWidth: number
  /** Smallest width in px that the user can give a section; the host's own default when absent. */
  minWidth?: number
  /**
   * Makes the content of a section. May have side effects, such as starting a process: it is called
   * only when the content is about to be shown.
   *
   * `sectionId` is unique only among the sections that exist at one time in one window. The same id
   * can be passed again while earlier content for it is still ending, so do not use it as the id of
   * anything outside the content, such as a process.
   */
  create(sectionId: string, context: SectionContext): SectionContent
}
