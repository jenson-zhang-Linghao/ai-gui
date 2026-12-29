import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MarkdownBrowser } from '@linghao-ai/markdown-browser'
import { defineApp, definePage, defineRoutes } from '@linghao-ai/mdui'
import { createPageActions, post } from '@linghao-ai/mdui/react'
import { createMiddleware } from '@linghao-ai/mdui/server'
import { createHtmlRenderer } from '@linghao-ai/mdui/ssr'
import { commerce } from '../examples/commerce/app'
import { listen } from '../examples/shared/fixture-server'
import { client } from './http'

const page = definePage({
  path: '/ai/customers', title: '客户', initialState: () => 0,
  onOpen: state => ({ state, message: '打开' }),
  onBack: state => ({ state, message: '返回' }),
  render: (_, { Page }) => Page({ title: '客户', children: [] }),
})
const app = defineApp({
  manifest: defineRoutes({
    '/': { title: '首页' }, '/ai/customers': { title: '客户' }, '/page': { title: '页面' },
    '/menu': { title: '菜单' }, '/mdui-tools': { title: '工具' },
  }),
  initialState: page.initialState,
  pages: { '/ai/customers': page.describe, '/page': page.describe, '/menu': page.describe, '/mdui-tools': page.describe },
})

test('保留范围在挂载时确定，旧路径和相似前缀交给宿主，业务路径可直接导航', async t => {
  assert.throws(() => createMiddleware(app, { basePath: '/ai' }), /接口冲突.*ai\/customers/)
  assert.throws(() => createMiddleware(app, { basePath: '/menu/' }), /接口冲突.*menu/)
  const handler = createMiddleware(app)
  const api = await listen((req, res) => handler(req, res, () => { res.end('host') }))
  t.after(api.close)
  for (const path of ['/ai/customers', '/ai/page', '/menu', '/page', '/mdui-tools', '/mdui2/page'])
    assert.equal(await (await fetch(api.origin + path)).text(), 'host')
  const browser = new MarkdownBrowser({ url: api.origin })
  for (const path of ['/ai/customers', '/menu', '/page', '/mdui-tools']) {
    await browser.open(path)
    assert.equal(browser.page.path, path)
  }
  const request = client(handler)
  await request('/mdui/action', { command: 'open("/ai/customers")', version: 1 })
  assert.match(await (await request('/mdui/ai/customers')).text(), /\/ai\/customers · v2/)
  assert.equal((await request('/mdui/unknown')).status, 404)
})

test('嵌套挂载及旧 /ai 配置共用同一套解释器，点击与整表提交保留自定义前缀', async t => {
  for (const basePath of ['/crm/v2', '/ai']) {
    const api = await listen(createMiddleware(commerce, { basePath: basePath + '/' }))
    t.after(api.close)
    const trace: string[] = []
    const browser = new MarkdownBrowser({ url: api.origin, basePath, trace: r => trace.push(r.path) })
    await browser.open('/users')
    await browser.click(4)
    assert.match((await browser.submit(3, { name: '张三丰' })).page.markdown, /101 张三丰/)
    assert.deepEqual(trace, ['/page', '/action', '/action', '/action'].map(path => basePath + path))
    assert.equal((await fetch(api.origin + '/mdui/page')).status, 404)
  }
})

test('HTML 表单、CSS、快照和 React 操作统一使用自定义前缀', async () => {
  for (const html of [undefined, createHtmlRenderer()]) {
    const request = client(createMiddleware(commerce, { basePath: '/crm/api/', html }))
    const native = await (await request('/crm/api/view')).text()
    assert.match(native, /href="\/crm\/api\/view.css"/)
    assert.match(native, /action="\/crm\/api\/ui-action"/)
    assert.equal((await request('/crm/api/view.css')).status, 200)
    await request('/crm/api/ui-action', 'version=1&command=open(%22%2Fusers%22)')
    const edited = await (await request('/crm/api/ui-action', 'version=2&command=click(4)')).text()
    assert.match(edited, /编辑用户/)
    assert.doesNotMatch(edited, /\/mdui\/|\/ai\//)
    const snapshot = await (await request('/crm/api/view-events', {})).json()
    assert.match(snapshot.html, /action="\/crm\/api\/ui-action"/)
    const options = { basePath: '/crm/api/', fetch: async (input: RequestInfo | URL, init?: RequestInit) =>
      request(String(input), JSON.parse(String(init?.body))) }
    const result = await createPageActions(options).send('click(4)', { version: 3 }, '人类')
    assert.match(result.html!, /张三/)
    assert.match((await post('action', { version: 4, command: 'read()' }, options)).markdown!, /101 张三/)
  }
})

test('前缀只能是站内路径，拒绝外部地址、空段、路径穿越、查询串和片段', () => {
  for (const basePath of ['', '/', 'crm', '//host', 'https://other', '/a//b', '/./api', '/a/../b', '/%2f', '/a?b', '/a#b']) {
    assert.throws(() => createMiddleware(commerce, { basePath }), /basePath/)
    assert.throws(() => new MarkdownBrowser({ url: 'http://localhost', basePath }), /basePath/)
    assert.throws(() => createPageActions({ basePath }), /basePath/)
  }
})
