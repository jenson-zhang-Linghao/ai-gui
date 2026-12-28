import { build } from 'vite'
import { readFile, writeFile } from 'node:fs/promises'

const { dependencies } = JSON.parse(await readFile('package.json', 'utf8'))
const runtime = Object.fromEntries(Object.entries(dependencies).filter(([name]) =>
  name.startsWith('@earendil-works/') || name === 'smol-toml'))
await build({
  configFile: false, publicDir: false,
  build: {
    ssr: true, outDir: 'dist-agent', target: 'node22', minify: false,
    rollupOptions: {
      input: { agent: 'examples/remote-agent.ts', server: 'examples/agent-server.ts' },
      output: { entryFileNames: '[name].mjs' },
    },
  },
  ssr: { noExternal: ['@linghao-ai/markdown-browser'] },
})
await writeFile('dist-agent/package.json', JSON.stringify({
  private: true, type: 'module', dependencies: runtime,
}, null, 2) + '\n')
