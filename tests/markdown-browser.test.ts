import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MarkdownBrowser, InvalidSelection, type RequestTrace } from '@linghao-ai/markdown-browser'
import { createMiddleware } from '@linghao-ai/ai-gui/server'
import { commerce } from '../examples/commerce/app'
import { listen } from '../examples/shared/fixture-server'

test('解释器持有当前页，点击和表单走不同引用，公开结果和跟踪不含 view 原文', async t => {
  const api = await listen(createMiddleware(commerce))
  t.after(api.close)
  const traces: RequestTrace[] = []
  const views: string[] = []
  const browser = new MarkdownBrowser({ url: api.origin, trace: r => traces.push(r), onView: v => views.push(v) })
  await assert.rejects(browser.click(5), InvalidSelection)
  assert.match(await browser.open('/'), /用户管理\]\(click:5\)/)
  assert.equal(traces.length, 1)
  const users = browser.click(5)
  await assert.rejects(browser.click(5), /等待当前操作完成/)
  await users
  assert.equal(browser.page.path, '/users')
  await assert.rejects(browser.submit(4, {}), InvalidSelection)
  await assert.rejects(browser.execute({ action: 4, fields: { name: '无效' } }), InvalidSelection)
  assert.equal(traces.length, 2)
  await browser.click(4)
  assert.match(browser.markdown, /保存\]\(submit:3\)/)
  assert.deepEqual(JSON.parse(traces[2].body!), {
    version: 2, view: '[页面上下文]', action: 'user.edit', params: { id: '101' },
  })
  await assert.rejects(browser.click(3), InvalidSelection)
  await assert.rejects(browser.submit({ name: '需一次提交' }), InvalidSelection)
  await assert.rejects(browser.submit(3, { id: 102 }), InvalidSelection)
  await assert.rejects(browser.submit(3, { role: '未知' }), InvalidSelection)
  assert.equal(traces.length, 3)
  const receipt = await browser.submit(3, { name: '张三丰', role: '编辑员' })
  assert(receipt.ok)
  assert.equal(traces.length, 4)
  assert.deepEqual(JSON.parse(traces[3].body!), {
    version: 3, view: '[页面上下文]', action: 'user.save', params: { id: '101' },
    fields: { name: '张三丰', role: '编辑员' },
  })
  assert.equal(receipt.page, browser.page)
  assert.match(browser.markdown, /101 张三丰 编辑员/)
  const visible = JSON.stringify({ browser, receipt, traces })
  assert.doesNotMatch(visible, /view=|action:user\./)
  assert.equal(views.length, 3)
  for (const view of views) assert(!visible.includes(view))
  assert.equal(await browser.read(), receipt.page.markdown)
  assert.equal(views.length, 3)
  assert.equal(JSON.parse(traces.at(-1)!.body!).command, 'read()')
  const resumed = new MarkdownBrowser({ url: api.origin, start: { version: 4, view: views.at(-1) } })
  assert.equal(await resumed.read(), browser.markdown)
  await resumed.back()
  assert.equal(resumed.page.path, '/')
  assert.equal(browser.page.path, '/users')
})

test('同一服务上的两个解释器独立筛选，相同编号分别指向各自当前页的用户', async t => {
  const api = await listen(createMiddleware(commerce))
  t.after(api.close)
  const a = new MarkdownBrowser({ url: api.origin })
  const b = new MarkdownBrowser({ url: api.origin })
  await Promise.all([a.open('/users'), b.open('/users')])
  await Promise.all([a.submit({ query: '张三' }), b.submit({ query: '李四' })])
  await Promise.all([a.click(4), b.click(4)])
  assert.match(a.markdown, /姓名 = "张三"/)
  assert.match(b.markdown, /姓名 = "李四"/)
  assert.equal(a.page.version, b.page.version)
  const failed = await a.submit(3, { name: '' })
  assert.equal(failed.ok, false)
  assert.match(a.markdown, /姓名 = "张三"/)
  assert((await a.submit(3, { name: '新姓名' })).ok)
  assert.match(b.markdown, /姓名 = "李四"/)
})

test('无效响应不能替换上次页面，禁止外部跳转和未声明的返回', async t => {
  let calls = 0
  const api = await listen((_, res) => {
    calls++
    res.writeHead(200, { 'Content-Type': 'text/markdown', 'X-Page-Version': calls })
    res.end(calls === 1 ? '# 首页\n/ · v1\n[详情][2]\n\n[2]: action:detail "click"' :
      '成功 · 已打开\n\n# 详情\n/detail · v2\n[返回][1]')
  })
  t.after(api.close)
  const browser = new MarkdownBrowser({ url: api.origin })
  await assert.rejects(browser.open('https://example.invalid/'), InvalidSelection)
  const before = await browser.read()
  await assert.rejects(browser.back(), InvalidSelection)
  await assert.rejects(browser.click(2), /引用缺失/)
  assert.equal(browser.markdown, before)
  assert.equal(calls, 2)
})
