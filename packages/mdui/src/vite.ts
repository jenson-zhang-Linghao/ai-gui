import { build, type Plugin, type PreviewServer, type ResolvedConfig, type ViteDevServer } from 'vite'
import { moduleConfig, type ModuleBuildOptions } from './vite-build.js'
import type { Middleware } from './server.js'
import { compileTemplate } from './mdx/index.js'

export type PluginOptions = {
  onTemplateChange?: (path: string) => void | Promise<void>
} & ({
  entry?: undefined
  build?: never
  middleware?: () => Middleware
} | {
  entry: string
  build?: ModuleBuildOptions
  middleware?: (server: ViteDevServer | PreviewServer) => Middleware
})

const template = /\.(ai|mdl)\.mdx$/

export function mdui(options: PluginOptions = {}): Plugin {
  let config: ResolvedConfig
  function attach(server: ViteDevServer | PreviewServer) {
    if (!options.middleware) return
    // Existing middleware factories may have optional business arguments.
    server.middlewares.use(options.entry === undefined ? options.middleware() : options.middleware(server))
  }
  return {
    name: 'mdui',
    enforce: 'pre',
    config(user, env) {
      if (env.command === 'build' && options.entry && options.build?.aiOnly)
        return moduleConfig(user.root ?? process.cwd(), options.entry, options.build)
    },
    configResolved(resolved) {
      config = resolved
      if (options.build && !options.entry) throw Error('MDUI build 需要指定 entry')
    },
    async writeBundle() {
      if (!options.entry || options.build?.aiOnly || config.build.ssr) return
      // Run the same module-only build without inheriting the Web plugin graph.
      const { root, mode, logLevel, resolve: { alias } } = config
      await build({
        configFile: false, root, mode, logLevel, resolve: { alias },
        plugins: [mdui({ entry: options.entry, build: { ...options.build, aiOnly: true } })],
      })
    },
    async transform(code, id) {
      if (template.test(id)) return { code: await compileTemplate(code, id), map: null }
    },
    configureServer(server) {
      attach(server)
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
    configurePreviewServer: attach,
  }
}

/** @deprecated Use mdui() instead. */
export const aiGui = mdui
