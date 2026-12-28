import type { Plugin } from 'vite'
import type { Middleware } from './server.js'
import { compileTemplate } from './mdx/index.js'

export type PluginOptions = {
  middleware?: () => Middleware
  onTemplateChange?: (path: string) => void | Promise<void>
}

export function aiGui(options: PluginOptions = {}): Plugin {
  return {
    name: 'ai-gui',
    enforce: 'pre',
    async transform(code, id) {
      if (id.endsWith('.ai.mdx')) return { code: await compileTemplate(code, id), map: null }
    },
    configureServer(server) {
      if (options.middleware) server.middlewares.use(options.middleware())
      const { onTemplateChange } = options
      if (!onTemplateChange) return
      server.watcher.on('change', async path => {
        if (!path.endsWith('.ai.mdx')) return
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
