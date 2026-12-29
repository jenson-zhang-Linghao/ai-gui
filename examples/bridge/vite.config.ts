import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  build: {
    rollupOptions: {
      input: ['host', 'app'].map(name => fileURLToPath(new URL(name + '.html', import.meta.url))),
    },
  },
})
