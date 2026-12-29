import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { build, createServer, preview } from 'vite'
import { MarkdownBrowser } from '@linghao-ai/markdown-browser'
import { assertModule, defineApp, defineModule, defineRoutes, moduleRuntimeVersion } from '@linghao-ai/mdui'
import { createSession, type Middleware } from '@linghao-ai/mdui/server'
import { mdui } from '@linghao-ai/mdui/vite'
import { listen } from '../examples/shared/fixture-server'

test('模块独立声明业务版本，校验接口和元数据不调用工厂，实例隔离', () => {
  let calls = 0
  const mod = defineModule({
    code: 'crm-2', name: 'CRM', version: '4.2.1',
    createApp({ title }: { title: string }) {
      calls++
      const manifest = defineRoutes({ '/': { title } })
      return defineApp({ manifest, initialState: () => 1, pages: {} })
    },
  })
  assert.equal(mod.runtimeVersion, moduleRuntimeVersion)
  assert.equal(mod.version, '4.2.1')
  assertModule(mod)
  for (const value of [null, undefined, 'crm', {}, { ...mod, code: '../crm' }, { ...mod, name: ' ' },
    { ...mod, version: 1 }, { ...mod, createApp: null }]) assert.throws(() => assertModule(value), /MDUI/)
  assert.throws(() => assertModule({ ...mod, runtimeVersion: '2' }), /runtimeVersion.*2.*1/)
  assert.throws(() => defineModule({ ...mod, code: '' }), /code/)
  assert.equal(calls, 0)
  const a = mod.createApp({ title: '甲' })
  const b = mod.createApp({ title: '乙' })
  assert.equal(a.initial().data, 1)
  assert.match(createSession(a).snapshot.markdown, /甲/)
  assert.match(createSession(b).snapshot.markdown, /乙/)
})

async function project(t: TestContext) {
  const root = await mkdtemp(join(process.cwd(), '.mdui-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  return root
}

async function checkCRM(url: string) {
  const browser = new MarkdownBrowser({ url, basePath: '/ai/crm' })
  assert.match(await browser.read(), /星河商贸.*客户管理[\s\S]*选择客户登记/)
  assert.match(await browser.open('/customers'), /林晓、周宁/)
  const saved = await browser.submit(2, { name: '李艾' })
  assert.equal(saved.message, '已登记 李艾')
  assert.match(saved.page.markdown, /林晓、周宁、李艾/)
  assert.equal((await browser.submit(2, { name: '李艾' })).ok, false)
  assert.match(await (await fetch(url + '/ai/crm/view')).text(), /action="\/ai\/crm\/ui-action"/)
}

async function copyCRM(root: string) {
  for (const file of ['src', 'host.mjs', 'vite.config.ts', 'index.html'])
    await cp(join('examples/crm', file), join(root, file), { recursive: true })
}

test('未配置 entry 时仍以零参数创建中间件，保留业务参数默认值', async t => {
  const root = await project(t)
  const vite = await createServer({ root, configFile: false, cacheDir: join(root, '.vite'), server: { middlewareMode: true, ws: false },
    plugins: [mdui({ middleware(basePath = '/original'): Middleware {
      assert.equal(basePath, '/original')
      return (_req, _res, next) => next()
    } })],
  })
  await vite.close()
})

test('开发服务器直接加载 TS 和 MDX，不依赖构建产物', async t => {
  const root = await project(t)
  await copyCRM(root)
  const vite = await createServer({ root, cacheDir: join(root, '.vite'), server: { middlewareMode: true, ws: false }, logLevel: 'error' })
  t.after(() => vite.close())
  const api = await listen(vite.middlewares)
  t.after(api.close)
  await checkCRM(api.origin)
})

test('CRM 双端构建后只交付一个 mjs，普通 Node 宿主可独立运行', { timeout: 30000 }, async t => {
  const root = await project(t)
  const producer = join(root, 'producer')
  const host = join(root, 'host')
  await copyCRM(producer)
  await build({ root: producer, logLevel: 'error' })
  assert.deepEqual(await readdir(join(producer, 'dist/ai')), ['crm.mjs'])
  const html = await readFile(join(producer, 'dist/web/index.html'), 'utf8')
  assert.match(html, /\/ai\/crm\/view/)
  assert.doesNotMatch(html, /customer\.add|林晓/)
  const web = await preview({ root: producer, logLevel: 'error', preview: { host: '127.0.0.1', port: 0 } })
  try {
    const address = web.httpServer.address()
    assert.ok(address && typeof address !== 'string')
    await checkCRM('http://127.0.0.1:' + address.port)
  } finally {
    await web.close()
  }
  await cp(join(producer, 'dist/ai'), join(host, 'dist/ai'), { recursive: true })
  for (const file of ['server.mjs', 'host.mjs']) await cp(join('examples/crm', file), join(host, file))
  await rm(producer, { recursive: true })
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: host, env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'],
  })
  t.after(() => { child.kill() })
  const output = await new Promise<string>((resolve, reject) => {
    let stderr = ''
    child.stderr.on('data', data => { stderr += data })
    child.once('error', reject)
    child.once('exit', () => reject(Error(stderr)))
    child.stdout.once('data', data => resolve(String(data)))
  })
  const { origin, port } = new URL(output.trim())
  const demo = execFileSync(process.execPath, ['examples/crm/client.mjs'], {
    encoding: 'utf8', env: { ...process.env, PORT: port }, timeout: 10000,
  })
  assert.match(demo, /已登记 李艾/)
  await checkCRM(origin)
  assert.equal((await fetch(origin + '/mdui/page')).status, 404)
})

test('Node 构建内联动态导入和普通包，保留内置模块、框架和宿主依赖，锁定构建版本', async t => {
  const root = await project(t)
  await writeFile(join(root, 'index.html'), '<h1>Web</h1>')
  await writeFile(join(root, 'data.ts'), "export const label = 'title = \"客户\"'")
  await writeFile(join(root, 'entry.ts'), `
    import { defineModule, defineRoutes, defineApp } from '@linghao-ai/mdui'
    import { basename } from 'node:path'
    import { parse } from 'smol-toml'
    import { host } from 'crm-host/services'
    const { label } = await import('./data')
    export default defineModule({
      code: 'crm', version: '1', name: basename(host) + parse(label).title,
      createApp: () => defineApp({ manifest: defineRoutes({ '/': { title: 'Home' } }), initialState: () => 0, pages: {} })
    })
  `)
  await build({ root, configFile: false, logLevel: 'error', plugins: [mdui({
    entry: 'entry.ts', build: { external: ['crm-host'] },
  })] })
  const file = join(root, 'dist/ai/mdui.mjs')
  const js = await readFile(file, 'utf8')
  assert.doesNotMatch(js, /from ["']smol-toml|import\(["'].\/data/)
  assert.match(js, /from "node:path"/)
  assert.match(js, /from "crm-host\/services"/)
  assert.match(js, /from "@linghao-ai\/mdui"/)
  await mkdir(join(root, 'node_modules/crm-host'), { recursive: true })
  await writeFile(join(root, 'node_modules/crm-host/package.json'), '{"exports":{"./services":"./services.mjs"}}')
  await writeFile(join(root, 'node_modules/crm-host/services.mjs'), 'export const host = "/服务/上海"')
  execFileSync(process.execPath, ['--input-type=module', '-e', `
    import mod from './dist/ai/mdui.mjs'
    import assert from 'node:assert/strict'
    assert.equal(mod.name, '上海客户')
  `], { cwd: root })
  // Simulate a host whose defineModule stamps its own new runtime version.
  const runtime = join(root, 'node_modules/@linghao-ai/mdui')
  await mkdir(runtime, { recursive: true })
  await writeFile(join(runtime, 'package.json'), '{"exports":"./index.mjs"}')
  await writeFile(join(runtime, 'index.mjs'), `
    export const defineModule = mod => ({ ...mod, runtimeVersion: '2' })
    export function assertModule() {}
    export function defineRoutes() {}
    export function defineApp() {}
  `)
  execFileSync(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict'
    await assert.rejects(import('./dist/ai/mdui.mjs'), /runtimeVersion.*1.*2/)
  `], { cwd: root })
})

test('拒绝未配置入口、越界文件名、缺少默认导出和多文件产物', async t => {
  const root = await project(t)
  await writeFile(join(root, 'index.html'), '<h1>Web</h1>')
  const run = (entry: string, fileName?: string) => build({ root, configFile: false, logLevel: 'silent',
    plugins: [mdui({ entry, build: { fileName } })] })
  // @ts-expect-error JavaScript consumers can omit the required entry.
  const invalid = mdui({ build: {} })
  await assert.rejects(build({ root, configFile: false, plugins: [invalid] }), /entry/)
  await assert.rejects(run('app.ts', '../bad.mjs'), /fileName/)
  await writeFile(join(root, 'app.ts'), 'export const name = "bad"')
  await assert.rejects(run('app.ts'), /default/)
  await writeFile(join(root, 'style.css'), 'h1 { color: red }')
  await writeFile(join(root, 'app.ts'), "import './style.css'; export default {}")
  await assert.rejects(run('app.ts'), /单文件/)
  await writeFile(join(root, 'app.ts'), 'export default await import(process.env.MODULE_PATH)')
  await assert.rejects(run('app.ts'), /动态导入路径/)
})
