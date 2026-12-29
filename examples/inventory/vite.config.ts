import { defineConfig } from 'vite'
import { mdui } from '@linghao-ai/mdui/vite'

export default defineConfig({
  plugins: [mdui({
    entry: './src/mdui.ts',
    build: { aiOnly: true, fileName: 'inventory.mjs' },
  })],
})
