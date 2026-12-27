import type { SectionType } from '@stoa/plugin-api/renderer'
import { placeholderSectionType } from 'stoa-plugin-placeholder/renderer'

/**
 * The section types of the plugins shipped with the app. This is the only app file that may import
 * plugin packages (see docs/architecture.md).
 */
export const builtinSectionTypes: readonly SectionType[] = [placeholderSectionType]
