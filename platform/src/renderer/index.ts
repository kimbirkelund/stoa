/**
 * What the renderer half of a plugin is written against: the plugin itself, the channel to its main
 * half, and the section types it contributes with their content. Types only, so import them with
 * `import type`.
 *
 * @packageDocumentation
 */

export type { PluginChannel, RendererContribution, RendererHost, RendererPlugin } from './plugin'
export type { SectionContent, SectionContext, SectionType } from './sections'
