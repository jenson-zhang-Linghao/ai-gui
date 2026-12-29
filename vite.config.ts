import { defineConfig, type UserConfig } from 'vite'
import { execFileSync } from 'node:child_process'
import { normalizeBasePath } from '@linghao-ai/markdown-browser/protocol'
import { mdui } from '@linghao-ai/mdui/vite'

export default defineConfig(async ({ mode }): Promise<UserConfig> => {
  const basePath = normalizeBasePath(process.env.MDUI_BASE_PATH)
  const tasks = mode === 'tasks'
  const files = mode === 'files'
  const { middleware } = files ? await import('./examples/files/server') : tasks ? await import('./examples/tasks/server') : await import('./examples/commerce/server')
  return {
    define: { 'import.meta.env.MDUI_BASE_PATH': JSON.stringify(basePath) },
    build: { outDir: files ? 'dist-files' : tasks ? 'dist-tasks' : 'dist' },
    plugins: [mdui({
      middleware: () => middleware(basePath),
      onTemplateChange() {
        execFileSync(process.execPath, ['scripts/compile-mdx.mjs'])
      },
    })],
  }
})
