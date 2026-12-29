import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { test, type TestContext } from 'node:test'
import { build } from 'vite'
import { MarkdownBrowser } from '@linghao-ai/markdown-browser'
import { defineApp, defineModule, defineRoutes, parseReferences } from '@linghao-ai/mdui'
import { createModuleMiddleware } from '@linghao-ai/mdui/server'
import { mdui } from '@linghao-ai/mdui/vite'
import inventory from '../examples/inventory/src/mdui'
import { client } from './http'

test('挂载前校验运行时，工厂只执行一次，保留宿主配置和请求间隔离', async () => {
  let calls = 0
  const mod = defineModule({
    code: 'shop', name: '店铺', version: '1',
    createApp({ title }: { title: string }) {
      calls++
      const manifest = defineRoutes({ '/': { title } })
      return defineApp({ manifest, initialState: () => 0, pages: {} })
    },
  })
  if (false) {
    // @ts-expect-error A typed factory requires its business context.
    createModuleMiddleware(mod, { basePath: '/shop' })
    // @ts-expect-error The context must match the factory's parameter.
    createModuleMiddleware(mod, { context: { title: 1 } })
  }
  const options = { basePath: '/shop/', context: { title: '文具店' }, redirects: { '/old': '/shop/page' } }
  assert.throws(() => createModuleMiddleware({ ...mod, runtimeVersion: '9' }, options), /runtimeVersion/)
  assert.equal(calls, 0)
  const request = client(createModuleMiddleware(mod, options))
  assert.match(await (await request('/shop/page')).text(), /文具店/)
  assert.equal((await request('/old')).headers.get('location'), '/shop/page')
  assert.equal(calls, 1)
  const standalone = client(createModuleMiddleware(inventory))
  assert.match(await (await standalone('/mdui/page')).text(), /杭州仓/)
  assert.throws(() => createModuleMiddleware(inventory, { basePath: '/stock' }), /接口冲突/)
  assert.throws(() => createModuleMiddleware({ ...inventory, createApp: () => null as never }), /Application/)
})

test('共用密钥时按模块和业务版本区分页面上下文，允许宿主指定作用域', async () => {
  const contextKey = Buffer.alloc(32, 1).toString('base64url')
  function request(code: string, version: string, contextScope?: string) {
    return client(createModuleMiddleware({ ...inventory, code, version }, { contextKey, contextScope }))
  }
  const { view } = parseReferences(await (await request('stock', '1')('/mdui/page')).text())
  const data = { version: 1, command: 'open("/stock")', view }
  assert.equal((await request('stock', '1')('/mdui/action', data)).status, 200)
  assert.equal((await request('other', '1')('/mdui/action', data)).status, 409)
  assert.equal((await request('stock', '2')('/mdui/action', data)).status, 409)
  assert.equal((await request('stock', '1', 'tenant-A')('/mdui/action', data)).status, 409)
})

const cli = resolve('packages/mdui/bin/mdui.mjs')
async function project(t: TestContext) {
  const root = await mkdtemp(join(process.cwd(), '.mdui-preview-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  return root
}

test('纯 AI 构建直接编译 MDX，无 HTML 入口，不复制 public 或清理已有产物', async t => {
  const root = await project(t)
  await mkdir(join(root, 'public'))
  await writeFile(join(root, 'public/other.txt'), 'private')
  await mkdir(join(root, 'modules'))
  await writeFile(join(root, 'modules/keep.txt'), 'keep')
  await cp('examples/crm/src', join(root, 'src'), { recursive: true })
  await build({ root, configFile: false, logLevel: 'error',
    plugins: [mdui({ entry: 'src/mdui.ts', build: { aiOnly: true, outDir: 'modules' } })] })
  assert.deepEqual((await readdir(join(root, 'modules'))).sort(), ['keep.txt', 'mdui.mjs'])
  assert.match(await readFile(join(root, 'modules/mdui.mjs'), 'utf8'), /选择客户登记/)
  assert.ok(!(await readdir(root)).includes('dist'))
})

test('serve 在本机预览纯 AI 产物，CLI、SDK 与示例脚本共用指定路径和 JSON 上下文', { timeout: 20000 }, async t => {
  const root = await project(t)
  for (const file of ['src', 'vite.config.ts', 'context.json'])
    await cp(join('examples/inventory', file), join(root, file), { recursive: true })
  await build({ root, logLevel: 'error' })
  assert.deepEqual(await readdir(join(root, 'dist')), ['ai'])
  assert.deepEqual(await readdir(join(root, 'dist/ai')), ['inventory.mjs'])
  const basePath = '/demo/stock'
  const child = spawn(process.execPath, [cli, 'serve', 'dist/ai/inventory.mjs',
    '--port', '0', '--base-path', basePath + '/', '--context', 'context.json'], {
    cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
  })
  t.after(() => { child.kill() })
  const url = await new Promise<URL>((resolve, reject) => {
    let stderr = '', stdout = ''
    child.stderr.on('data', data => { stderr += data })
    child.once('error', reject)
    child.once('exit', () => reject(Error(stderr)))
    child.stdout.on('data', data => {
      stdout += data
      const match = stdout.match(/GET\s+(http:\/\/[^\s]+)\n/)
      if (match) resolve(new URL(match[1]))
    })
  })
  assert.equal(url.hostname, '127.0.0.1')
  assert.equal(url.pathname, basePath + '/page')
  assert.equal((await fetch(url.origin)).url, url.href)
  assert.equal((await fetch(url.origin + '/mdui/page')).status, 404)
  const browser = new MarkdownBrowser({ url: url.origin, basePath })
  assert.match(await browser.read(), /上海仓/)
  assert.match(await browser.open('/stock'), /剩余 3 件/)
  for (const count of [2, 1, 0]) assert.match((await browser.click(1)).page.markdown, new RegExp('剩余 ' + count + ' 件'))
  assert.match(browser.markdown, /库存不足/)
  const demo = execFileSync(process.execPath, ['examples/inventory/client.mjs'], {
    env: { ...process.env, PORT: url.port, MDUI_BASE_PATH: basePath }, encoding: 'utf8', timeout: 5000,
  })
  assert.match(demo, /上海仓[\s\S]*剩余 3 件[\s\S]*剩余 2 件/)
})

test('serve 提供帮助并拒绝错误命令、端口、路径、上下文及不兼容的模块', async t => {
  const cwd = await project(t)
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], {
    cwd, encoding: 'utf8', timeout: 5000, env: { ...process.env, PORT: '0', MDUI_BASE_PATH: '/mdui' },
  })
  assert.match(run('serve', '--help').stdout, /mdui serve/)
  await writeFile(join(cwd, 'bad.mjs'), `export default {
    code: 'test', name: 'test', version: '1', runtimeVersion: '9', createApp() { throw Error('不应执行') }
  }`)
  await writeFile(join(cwd, 'bad.json'), '[]')
  for (const [args, message] of [
    [[], /mdui serve/], [['serve'], /mdui serve/], [['serve', 'bad.mjs', '--port', '65536'], /port/],
    [['serve', 'bad.mjs', '--base-path', '/a/../b'], /basePath/],
    [['serve', 'bad.mjs', '--context', 'bad.json'], /JSON/],
    [['serve', 'bad.mjs'], /runtimeVersion/], [['serve', 'missing.mjs'], /missing.mjs/],
  ] as const) {
    const result = run(...args)
    assert.equal(result.status, 1, result.stderr)
    assert.match(result.stderr, message)
  }
})
