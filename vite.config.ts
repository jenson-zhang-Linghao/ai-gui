import { defineConfig, type UserConfig } from 'vite'
import { execFileSync } from 'node:child_process'
import { mdui } from '@linghao-ai/mdui/vite'

export default defineConfig(async ({ mode }): Promise<UserConfig> => {
  const tasks = mode === 'tasks'
  const files = mode === 'files'
  const { middleware } = files ? await import('./examples/files/server') : tasks ? await import('./examples/tasks/server') : await import('./examples/commerce/server')
  return {
    build: { outDir: files ? 'dist-files' : tasks ? 'dist-tasks' : 'dist' },
    plugins: [mdui({
      middleware,
      onTemplateChange() {
        execFileSync(process.execPath, ['scripts/compile-mdx.mjs'])
      },
    })],
  }
})
