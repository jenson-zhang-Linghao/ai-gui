import { compile } from '@mdx-js/mdx'
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises'

// The built-in template must also load in plain Node ESM with no MDX compiler installed.
const source = await readFile('src/mdx/default.ai.mdx', 'utf8')
const code = String(await compile(source, { jsxImportSource: '.' }))
await writeFile('src/mdx/default.generated.js', code.replace('"./jsx-runtime"', '"./jsx-runtime.js"'))
await mkdir('dist/mdx', { recursive: true })
await copyFile('src/mdx/templates.d.ts', 'dist/mdx/templates.d.ts')
await copyFile('src/style.css', 'dist/style.css')
await writeFile('dist/style.css.d.ts', 'export {}\n')
