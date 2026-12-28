import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const cwd = mkdtempSync(join(tmpdir(), 'ai-gui-consumer-'))
const run = (command, args) => execFileSync(command, args, { cwd, stdio: 'inherit' })
const write = (name, text) => writeFileSync(join(cwd, name), text)
const install = (...specs) => run('npm', ['install', '--ignore-scripts', '--prefer-offline', '--no-audit', '--no-fund', ...specs])

function pack(name) {
  execFileSync('npm', ['pack', '--workspace', '@linghao-ai/' + name, '--pack-destination', cwd, '--loglevel=error'], { stdio: 'inherit' })
  return join(cwd, readdirSync(cwd).find(file => file.startsWith('linghao-ai-' + name + '-') && file.endsWith('.tgz')))
}

try {
  write('package.json', JSON.stringify({ name: 'consumer', private: true, type: 'module' }))
  install(pack('markdown-browser'))
  assert.deepEqual(readdirSync(join(cwd, 'node_modules/@linghao-ai')), ['markdown-browser'])
  write('browser.mjs', `
    import assert from 'node:assert/strict'
    import { MarkdownBrowser } from '@linghao-ai/markdown-browser'
    const browser = new MarkdownBrowser({ url: 'https://example.invalid' })
    globalThis.fetch = async () => new Response('# Home\\n/ · v1 · view=private\\n[Go][3]\\n\\n[3]: action:go "click"', {
      headers: { 'Content-Type': 'text/markdown', 'X-Page-Version': '1' }
    })
    assert.equal(await browser.read(), '# Home\\n/ · v1\\n[Go](click:3)')
  `)
  run(process.execPath, ['browser.mjs'])
  console.log('✓ Standalone MarkdownBrowser runs without the framework or model SDK')
  install(process.argv[2] ? resolve(process.argv[2]) : pack('ai-gui'))
  assert.deepEqual(readdirSync(join(cwd, 'node_modules')).filter(name => !name.startsWith('.')), ['@linghao-ai'])
  assert.deepEqual(readdirSync(join(cwd, 'node_modules/@linghao-ai')).sort(), ['ai-gui', 'markdown-browser'])
  const pkg = join(cwd, 'node_modules/@linghao-ai/ai-gui')
  assert.deepEqual(readdirSync(pkg).sort(), ['README.md', 'dist', 'package.json'])
  const examples = readFileSync(join(pkg, 'README.md'), 'utf8').split('```js\n').slice(1).map(s => s.split('```')[0])
  const [example, tree, fields] = examples
  write('core.mjs', example + `
    import assert from 'node:assert/strict'
    assert.equal(result.status, 200)
    assert.match(session.snapshot.markdown, /已点亮/)
    assert.equal((await session.execute('click(1)', 1, '测试')).status, 409)
  `)
  run(process.execPath, ['core.mjs'])
  write('tree.mjs', tree + `
    import assert from 'node:assert/strict'
    assert.equal(session.snapshot.page.kind, 'tree')
    assert.match(session.snapshot.markdown, /当前状态 已点亮/)
  `)
  run(process.execPath, ['tree.mjs'])
  write('fields.mjs', fields + `
    import assert from 'node:assert/strict'
    assert.match(session.snapshot.markdown, /配送日期 = 2028-02-29/)
    const version = session.snapshot.version
    assert.equal((await executeBatch(session, version, [['deliveryDate', '2028-02-30']], '测试')).status, 400)
    assert.equal((await executeBatch(session, version, ['resetDate'], '测试')).status, 200)
    assert.match(session.snapshot.markdown, /配送日期 = 2028-03-01/)
    import { availableControls, visibleControls, controlState } from '@linghao-ai/ai-gui'
    const page = session.snapshot.page
    assert.equal(controlState(visibleControls(page)[1]), 'disabled')
    assert.equal(availableControls(page).length, visibleControls(page).length - 1)
    assert.match(session.snapshot.markdown, /恢复默认日期.*click:2.*（暂不可用 · 已是默认日期）/)
    assert.equal((await executeBatch(session, session.snapshot.version, ['resetDate'], '测试')).status, 400)
  `)
  run(process.execPath, ['fields.mjs'])
  console.log('✓ Core, tree, semantic fields and server run in plain Node without optional dependencies')

  const { devDependencies } = JSON.parse(readFileSync('packages/ai-gui/package.json', 'utf8'))
  install(...Object.entries(devDependencies).filter(([name]) => name !== 'typescript').map(([name, version]) => name + '@' + version))
  write('client.ts', `
    import { defineRoutes, defineComponent } from '@linghao-ai/ai-gui'
    import { createHuman } from '@linghao-ai/ai-gui/react'
    import { AgentView } from '@linghao-ai/ai-gui/devtools'
    import '@linghao-ai/ai-gui/style.css'
    import template from './menu.ai.mdx'
    const field = defineComponent({
      name: 'Code', actions: ['fill'], validate: value => value.length > 0,
      renderAI: props => props.label, renderHuman: props => props.value,
    })
    export const routes = defineRoutes({ '/': { title: '首页', template } }, { components: [field] })
    const Human = createHuman({ components: routes.components, fields: { date: props => props.value } })
    export { Human, AgentView }
  `)
  write('menu.ai.mdx', readFileSync('examples/commerce/pages/menu.ai.mdx', 'utf8'))
  write('check.ts', `
    import { aiGui } from '@linghao-ai/ai-gui/vite'
    import { createHtmlRenderer } from '@linghao-ai/ai-gui/ssr'
    import { createSession, createMiddleware } from '@linghao-ai/ai-gui/server'
    import { defineApp, definePage } from '@linghao-ai/ai-gui'
    import { routes } from './client.js'
    const app = defineApp({ manifest: routes, initialState: () => ({}), pages: {} })
    createSession(app, { html: createHtmlRenderer() })
    definePage({
      path: '/edit', title: '修改', initialState: () => 0,
      onOpen: state => ({ state, message: '' }), onBack: state => ({ state, message: '' }),
      render: (state, { Page, Field, Action }) => Page({ title: '修改', children: [
        Field({ type: 'integer', name: 'count', label: '数量', required: true, value: state, readOnly: '自动计算',
          onChange: count => ({ state: count, message: count.toFixed(0) }) }),
        Action({ name: 'reset', label: '归零', disabled: !state && '已归零', busy: false, onExecute: () => ({ state: 0, message: '' }) }),
      ] }),
    })
    aiGui({ middleware: () => createMiddleware(app) })
  `)
  run(process.execPath, [resolve('node_modules/typescript/bin/tsc'), '--noEmit', '--strict', '--noUncheckedSideEffectImports',
    '--target', 'ES2022', '--module', 'NodeNext', '--types', 'node,react,@linghao-ai/ai-gui/mdx/types', 'check.ts'])
  write('build.mjs', `
    import assert from 'node:assert/strict'
    import { createHtmlRenderer } from '@linghao-ai/ai-gui/ssr'
    import { build } from 'vite'
    import { aiGui } from '@linghao-ai/ai-gui/vite'
    import { compileTemplate } from '@linghao-ai/ai-gui/mdx'
    import { readFile, writeFile } from 'node:fs/promises'
    import { defineRoutes } from '@linghao-ai/ai-gui'
    await writeFile('menu.mjs', await compileTemplate(await readFile('menu.ai.mdx', 'utf8')))
    const { default: template } = await import('./menu.mjs')
    const m = defineRoutes({ '/': { title: '首页', template }, '/lamp': { title: '台灯' } })
    assert.match(m.markdown(m.menuPage(), 1), /台灯/)
    assert.match(createHtmlRenderer()(m.menuPage(), 1), /台灯/)
    await build({ configFile: false, plugins: [aiGui()], build: {
      lib: { entry: 'client.ts', formats: ['es'], fileName: 'client' },
      rollupOptions: { external: ['react', 'react/jsx-runtime', 'lucide-react'] }
    } })
    const { routes, Human, AgentView } = await import('./dist/client.js')
    assert.match(routes.markdown(routes.menuPage(), 1), /首页/)
    assert.equal(typeof Human, 'function')
    assert.equal(typeof AgentView, 'function')
  `)
  run(process.execPath, ['build.mjs'])
  console.log('✓ TypeScript, React, devtools, MDX, CSS and Vite work from the tarball')
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
