import type { RendererPlugin, SectionType } from '@stoa/plugin-api/renderer'
import type { PluginManifest } from '@stoa/plugin-api/shared'
import { isContainerType } from '../../shared/layout'
import type { PluginBridge } from '../../shared/pluginIpc'
import { withinLoadTimeout } from '../../shared/pluginTimeout'
import { pluginFileUrl } from '../../shared/pluginUrl'
import { pluginChannel } from './plugins/pluginChannel'

/** A stylesheet that was added to the page. */
export interface AddedStylesheet {
  /** Resolves when it applies; rejects when it cannot be loaded. */
  loaded: Promise<void>
  remove(): void
}

/** What the loader needs of the page, injected so that its rules can be tested without one. */
export interface PluginPage {
  addStylesheet(url: string): AddedStylesheet
  importModule(url: string): Promise<unknown>
}

/**
 * Loads the renderer half of every plugin that has one, and returns the section types they contribute,
 * in the order of the plugins (RPL-5). A plugin that fails is logged and left out (RPL-45).
 */
export async function loadPlugins(bridge: PluginBridge, page: PluginPage): Promise<SectionType[]> {
  // All at once, so that several that hang do not add up. Activation is in order, whichever is first.
  const loading = (await bridge.list()).flatMap((manifest) =>
    manifest.renderer === undefined ? [] : [startLoading(manifest, manifest.renderer, page)]
  )
  await Promise.allSettled(loading.map(({ half }) => half))

  const sectionTypes: SectionType[] = []
  for (const { id, half, stylesheet } of loading) {
    try {
      const contributed = activate(id, await half, bridge)
      refuseReservedIds(contributed)
      refuseTakenIds([...sectionTypes, ...contributed])
      sectionTypes.push(...contributed)
    } catch (error) {
      stylesheet?.remove()
      console.error(`Skipped the plugin "${id}".`, error)
    }
  }
  return sectionTypes
}

function startLoading({ id, stylesheet: path }: PluginManifest, entry: string, page: PluginPage) {
  const stylesheet = path === undefined ? undefined : page.addStylesheet(pluginFileUrl(id, path))
  const half = withinLoadTimeout(
    Promise.all([page.importModule(pluginFileUrl(id, entry)), stylesheet?.loaded]),
    `The renderer half of plugin "${id}"`
  ).then(([module]) => (module as { default?: RendererPlugin | null }).default)
  return { id, stylesheet, half }
}

// A plugin may have been written without type checking.
function activate(
  id: string,
  half: RendererPlugin | null | undefined,
  bridge: PluginBridge
): SectionType[] {
  if (typeof half !== 'object' || half === null) {
    throw new Error(`The renderer half of plugin "${id}" is not a default export.`)
  }
  // RPL-23. That no two plugins have the same id is seen to by the main process.
  if (half.id !== id) {
    throw new Error(`The renderer half with id "${half.id}" belongs to a manifest with id "${id}".`)
  }
  const contribution = half.activate({ channel: pluginChannel(bridge, id) }) as
    { sectionTypes?: unknown } | undefined
  if (!Array.isArray(contribution?.sectionTypes)) {
    throw new Error(`The activate of plugin "${id}" did not return a contribution.`)
  }
  const sectionTypes: unknown[] = contribution.sectionTypes
  if (!sectionTypes.every(isSectionType)) {
    throw new Error(`Plugin "${id}" contributes something that is not a section type.`)
  }
  return sectionTypes
}

// The workbench would fail to render with anything else, and leave the window blank.
function isSectionType(value: unknown): value is SectionType {
  if (typeof value !== 'object' || value === null) return false
  const { id, label, defaultWidth, create } = value as Record<keyof SectionType, unknown>
  return (
    typeof id === 'string' &&
    typeof label === 'string' &&
    Number.isFinite(defaultWidth) &&
    typeof create === 'function'
  )
}

/** Throws when a section type has the id of a container of the layout (RPL-57). */
function refuseReservedIds(sectionTypes: readonly SectionType[]): void {
  const reserved = sectionTypes.find(({ id }) => isContainerType(id))
  if (reserved) throw new Error(`The section type id "${reserved.id}" is reserved.`)
}

/** Throws when two of the section types have the same id, which is how the workbench finds them. */
function refuseTakenIds(sectionTypes: readonly SectionType[]): void {
  const ids = new Set<string>()
  for (const { id } of sectionTypes) {
    if (ids.has(id)) throw new Error(`The section type id "${id}" is already in use.`)
    ids.add(id)
  }
}
