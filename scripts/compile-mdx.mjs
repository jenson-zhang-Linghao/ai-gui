import { compileTemplate } from '@linghao-ai/mdui/mdx'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

async function compileDirectory(pages, target) {
  const files = await readdir(pages).catch(error => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  for (const name of files) {
    if (!/\.(ai|mdl)\.mdx$/.test(name)) continue
    await mkdir(target, { recursive: true })
    const path = join(pages, name)
    const value = await readFile(path, 'utf8')
    const result = await compileTemplate(value, path)
    const output = join(target, name + '.js')
    const code = '// Generated from ' + path + '\n' + String(result)
    const previous = await readFile(output, 'utf8').catch(() => '')
    if (previous !== code) await writeFile(output, code)
  }
}

for (const dir of await readdir('examples', { withFileTypes: true })) {
  if (!dir.isDirectory()) continue
  const app = join('examples', dir.name)
  await compileDirectory(join(app, 'pages'), join(app, 'generated'))
}
