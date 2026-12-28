import type { PluginPage } from '../pluginLoader'

/** The page of this window, for loading plugins into. */
export const pluginPage: PluginPage = {
  addStylesheet: (url) => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = url
    const loaded = new Promise<void>((resolve, reject) => {
      link.addEventListener('load', () => resolve())
      link.addEventListener('error', () =>
        reject(new Error(`The stylesheet ${url} could not be loaded.`))
      )
    })
    document.head.append(link)
    return { loaded, remove: () => link.remove() }
  },
  importModule: (url) => import(/* @vite-ignore */ url)
}
