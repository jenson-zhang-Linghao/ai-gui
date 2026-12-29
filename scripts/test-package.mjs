import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const cwd = mkdtempSync(join(tmpdir(), 'mdui-consumer-'))
const host = mkdtempSync(join(tmpdir(), 'mdui-host-'))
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
    const browser = new MarkdownBrowser({
      url: 'https://example.invalid',
      headers: { 'X-Client': 'standalone' },
      fetch: async (url, init) => {
        assert.equal(new Headers(init.headers).get('X-Client'), 'standalone')
        return new Response('# Home\\n/ · v1 · view=private\\n[Go][3]\\n\\n[3]: action:go "click"', {
          headers: { 'Content-Type': 'text/markdown', 'X-Page-Version': '1' }
        })
      },
    })
    assert.equal(await browser.read(), '# Home\\n/ · v1\\n[Go](click:3)')
  `)
  run(process.execPath, ['browser.mjs'])
  console.log('✓ Standalone MarkdownBrowser runs without the framework or model SDK')
  install(process.argv[2] ? resolve(process.argv[2]) : pack('mdui'))
  assert.deepEqual(readdirSync(join(cwd, 'node_modules')).filter(name => !name.startsWith('.')), ['@linghao-ai'])
  assert.deepEqual(readdirSync(join(cwd, 'node_modules/@linghao-ai')).sort(), ['markdown-browser', 'mdui'])
  const pkg = join(cwd, 'node_modules/@linghao-ai/mdui')
  assert.deepEqual(readdirSync(pkg).sort(), ['README.md', 'bin', 'dist', 'package.json'])
  const help = execFileSync('npx', ['--offline', 'mdui', 'serve', '--help'], { cwd, encoding: 'utf8' })
  assert.match(help, /mdui serve/)
  write('bridge.mjs', `
    import assert from 'node:assert/strict'
    import { createAppBridge, createHostBridge, connectMarkdownBrowser } from '@linghao-ai/mdui/bridge'
    for (const fn of [createAppBridge, createHostBridge, connectMarkdownBrowser]) assert.equal(typeof fn, 'function')
  `)
  run(process.execPath, ['bridge.mjs'])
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
    import { availableControls, visibleControls, controlState } from '@linghao-ai/mdui'
    const page = session.snapshot.page
    assert.equal(controlState(visibleControls(page)[1]), 'disabled')
    assert.equal(availableControls(page).length, visibleControls(page).length - 1)
    assert.match(session.snapshot.markdown, /恢复默认日期.*click:2.*（暂不可用 · 已是默认日期）/)
    assert.equal((await executeBatch(session, session.snapshot.version, ['resetDate'], '测试')).status, 400)
  `)
  run(process.execPath, ['fields.mjs'])
  console.log('✓ Core, tree, semantic fields and server run in plain Node without optional dependencies')

  // Keep a host with only the two installed runtime packages, outside the build tree.
  cpSync(join(cwd, 'node_modules'), join(host, 'node_modules'), { recursive: true })
  const { devDependencies } = JSON.parse(readFileSync('packages/mdui/package.json', 'utf8'))
  install('vite@' + devDependencies.vite, '@types/node@' + devDependencies['@types/node'])
  for (const file of ['src', 'vite.config.ts', 'tsconfig.json'])
    cpSync(join('examples/inventory', file), join(cwd, 'inventory', file), { recursive: true })
  run(process.execPath, [resolve('node_modules/typescript/bin/tsc'), '--noEmit', '-p', 'inventory'])
  run(process.execPath, ['node_modules/vite/bin/vite.js', 'build', 'inventory'])
  assert.deepEqual(readdirSync(join(cwd, 'inventory/dist/ai')), ['inventory.mjs'])
  cpSync(join(cwd, 'inventory/dist/ai/inventory.mjs'), join(host, 'inventory.mjs'))
  execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { createModuleMiddleware } from '@linghao-ai/mdui/server'
    import inventory from './inventory.mjs'
    createModuleMiddleware(inventory)
  `], { cwd: host, stdio: 'inherit' })
  console.log('✓ npx mdui and AI-only inventory build work without React or the MDX compiler')
  install(...Object.entries(devDependencies).filter(([name]) => !['typescript', 'vite', '@types/node'].includes(name))
    .map(([name, version]) => name + '@' + version))
  write('client.ts', `
    import { defineRoutes, defineComponent } from '@linghao-ai/mdui'
    import { createHuman } from '@linghao-ai/mdui/react'
    import { AgentView } from '@linghao-ai/mdui/devtools'
    import '@linghao-ai/mdui/style.css'
    import template from './menu.mdl.mdx'
    const field = defineComponent({
      name: 'Code', actions: ['fill'], validate: value => value.length > 0,
      renderAI: props => props.label, renderHuman: props => props.value,
    })
    export const routes = defineRoutes({ '/': { title: '首页', template } }, { components: [field] })
    const Human = createHuman({ components: routes.components, fields: { date: props => props.value } })
    export { Human, AgentView }
  `)
  write('menu.mdl.mdx', readFileSync('examples/commerce/pages/menu.mdl.mdx', 'utf8'))
  write('check.ts', `
    import { mdui } from '@linghao-ai/mdui/vite'
    import { createAppBridge, createHostBridge, connectMarkdownBrowser } from '@linghao-ai/mdui/bridge'
    import { MarkdownBrowser } from '@linghao-ai/markdown-browser'
    const origin = 'https://crm.example'
    const bridge = createHostBridge({ iframe: document.createElement('iframe'), origin, appCode: 'crm' })
    const session = connectMarkdownBrowser(bridge, new MarkdownBrowser({ url: origin }), {
      actions: { customers: b => b.open('/customers') }, onError: console.error,
    })
    session.run(b => b.submit(1, { name: 'Alice' }))
    createAppBridge({ appCode: 'crm', origin }).on('sync', page => page.version)
    import { createHtmlRenderer } from '@linghao-ai/mdui/ssr'
    import { createSession, createMiddleware } from '@linghao-ai/mdui/server'
    import { defineApp, definePage } from '@linghao-ai/mdui'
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
    mdui({ middleware: () => createMiddleware(app) })
  `)
  run(process.execPath, [resolve('node_modules/typescript/bin/tsc'), '--noEmit', '--strict', '--noUncheckedSideEffectImports',
    '--target', 'ES2022', '--module', 'NodeNext', '--types', 'node,react,@linghao-ai/mdui/mdx/types', 'check.ts'])
  write('build.mjs', `
    import assert from 'node:assert/strict'
    import { createHtmlRenderer } from '@linghao-ai/mdui/ssr'
    import { build } from 'vite'
    import { mdui } from '@linghao-ai/mdui/vite'
    import { compileTemplate } from '@linghao-ai/mdui/mdx'
    import { readFile, writeFile } from 'node:fs/promises'
    import { defineRoutes } from '@linghao-ai/mdui'
    await writeFile('menu.mjs', await compileTemplate(await readFile('menu.mdl.mdx', 'utf8')))
    const { default: template } = await import('./menu.mjs')
    const m = defineRoutes({ '/': { title: '首页', template }, '/lamp': { title: '台灯' } })
    assert.match(m.markdown(m.menuPage(), 1), /台灯/)
    assert.match(createHtmlRenderer()(m.menuPage(), 1), /台灯/)
    await build({ configFile: false, plugins: [mdui()], build: {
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
  for (const file of ['src', 'vite.config.ts', 'host.mjs', 'index.html', 'tsconfig.json'])
    cpSync(join('examples/crm', file), join(cwd, 'crm', file), { recursive: true })
  run(process.execPath, [resolve('node_modules/typescript/bin/tsc'), '--noEmit', '-p', 'crm'])
  run(process.execPath, ['node_modules/vite/bin/vite.js', 'build', 'crm'])
  cpSync(join(cwd, 'crm/dist/ai/crm.mjs'), join(host, 'crm.mjs'))
  writeFileSync(join(host, 'test.mjs'), `
    import assert from 'node:assert/strict'
    import { createSession } from '@linghao-ai/mdui/server'
    import crm from './crm.mjs'
    assert.equal(crm.code, 'crm')
    assert.equal(crm.runtimeVersion, '1')
    const session = createSession(crm.createApp({ company: '独立宿主', customers: [] }))
    assert.match(session.snapshot.markdown, /独立宿主.*客户管理/)
    assert.match(session.snapshot.markdown, /选择客户登记/)
    assert.equal((await session.execute('open("/customers")', 1, '测试')).status, 200)
  `)
  execFileSync(process.execPath, ['test.mjs'], { cwd: host, stdio: 'inherit' })
  console.log('✓ Packed Vite plugin builds CRM for a Node host without Vite, MDX, React or source files')
} finally {
  rmSync(host, { recursive: true, force: true })
  rmSync(cwd, { recursive: true, force: true })
}
