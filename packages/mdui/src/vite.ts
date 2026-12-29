import type { Plugin } from 'vite'
import type { Middleware } from './server.js'
import { compileTemplate } from './mdx/index.js'

export type PluginOptions = {
  middleware?: () => Middleware
  onTemplateChange?: (path: string) => void | Promise<void>
}

const template = /\.(ai|mdl)\.mdx$/

export function mdui(options: PluginOptions = {}): Plugin {
  return {
    name: 'mdui',
    enforce: 'pre',
    async transform(code, id) {
      if (template.test(id)) return { code: await compileTemplate(code, id), map: null }
    },
    configureServer(server) {
      if (options.middleware) server.middlewares.use(options.middleware())
      const { onTemplateChange } = options
      if (!onTemplateChange) return
      server.watcher.on('change', async path => {
        if (!template.test(path)) return
        try {
          await onTemplateChange(path)
        } catch (error) {
          server.ws.send({ type: 'error', err: { message: String(error), stack: '', id: path } })
        }
      })
    },
    configurePreviewServer(server) {
      if (options.middleware) server.middlewares.use(options.middleware())
    },
  }
}

// Preserve existing Vite configurations when only the package import changes.
export { mdui as aiGui }
