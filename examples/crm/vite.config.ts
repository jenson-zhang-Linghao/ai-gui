import { defineConfig } from 'vite'
import { mdui } from '@linghao-ai/mdui/vite'
import { basePath, mount } from './host.mjs'

export default defineConfig({
  build: { outDir: 'dist/web' },
  plugins: [mdui({
    entry: './src/mdui.ts',
    build: { outDir: 'dist/ai', fileName: 'crm.mjs', singleFile: true },
    middleware(server) {
      // Reuse the middleware (and its context key) until Vite reloads the module.
      let current: unknown
      let handler: ReturnType<typeof mount>
      return async (req, res, next) => {
        if (!req.url?.startsWith(basePath)) return next()
        try {
          const { default: mod } = 'ssrLoadModule' in server
            ? await server.ssrLoadModule('/src/mdui.ts')
            : await import(new URL('./dist/ai/crm.mjs', import.meta.url).href)
          if (mod !== current) {
            handler = mount(mod)
            current = mod
          }
          handler(req, res, next)
        } catch (error) {
          next(error)
        }
      }
    },
  })],
})
