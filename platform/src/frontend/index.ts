/**
 * What the frontend of a plugin is written against: the plugin itself, the channel to its backend,
 * and the section types it contributes with their content. Types only, so import them with
 * `import type`.
 *
 * @packageDocumentation
 */

export type { FrontendContribution, FrontendHost, FrontendPlugin, PluginChannel } from './plugin'
export type { SectionContent, SectionContext, SectionType } from './sections'
