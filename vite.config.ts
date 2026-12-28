import { defineConfig, type UserConfig } from 'vite'
import { execFileSync } from 'node:child_process'
import { aiGui } from '@linghao-ai/ai-gui/vite'

export default defineConfig(async ({ mode }): Promise<UserConfig> => {
  const tasks = mode === 'tasks'
  const { middleware } = tasks ? await import('./examples/tasks/server') : await import('./examples/commerce/server')
  return {
    build: { outDir: tasks ? 'dist-tasks' : 'dist' },
    plugins: [aiGui({
      middleware,
      onTemplateChange() {
        execFileSync(process.execPath, ['scripts/compile-mdx.mjs'])
      },
    })],
  }
})
