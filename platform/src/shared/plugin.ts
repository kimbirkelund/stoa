declare const clientIdBrand: unique symbol

/**
 * Identifies one window that runs the renderer half of a plugin, to the plugin's main half. One main
 * half serves every window, so it is told which one each message comes from, and names the one an
 * event goes to.
 *
 * Opaque: the host makes it. Compare it and use it as a key, but read nothing into its value.
 *
 * @since 1.0
 */
export type ClientId = string & { readonly [clientIdBrand]: 'ClientId' }

/**
 * Names a call or an event between the two halves of a plugin. The plugin chooses its names freely:
 * they are private to it and cannot clash with those of another plugin.
 *
 * @since 1.0
 */
export type PluginMessageName = string

/**
 * What a call or an event carries, as the arguments given by the sender. They are copied between
 * processes with the structured clone algorithm: plain data, arrays, maps and typed arrays arrive
 * intact. An instance of a class arrives as a plain object, without its prototype and with no
 * warning. A value that cannot be copied, such as a function or a DOM node, makes the call fail:
 * `invoke` rejects, `send` and `emit` throw.
 *
 * Typed `unknown` because they come from another process: check them before use.
 *
 * @since 1.0
 */
export type PluginMessageArgs = unknown[]
