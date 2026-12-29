import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MarkdownBrowser, InvalidSelection, parseForms, type RequestTrace } from '@linghao-ai/markdown-browser'
import { createMiddleware } from '@linghao-ai/mdui/server'
import { commerce } from '../examples/commerce/app'
import { listen } from '../examples/shared/fixture-server'

test('本地填写、选择和重置不发请求，提交合并当前草稿且显式值优先', async t => {
  const api = await listen(createMiddleware(commerce))
  t.after(api.close)
  const requests: RequestTrace[] = []
  const browser = new MarkdownBrowser({ url: api.origin, trace: r => requests.push(r) })
  assert.throws(() => browser.fill('name', '张三'), InvalidSelection)
  await browser.open('/users')
  await browser.click(4)
  const original = browser.page
  const count = requests.length
  browser.fill('name', '张三丰')
  browser.select('role', '编辑员')
  assert.match(browser.markdown, /姓名 = "张三丰"/)
  assert.match(browser.markdown, /角色 = "编辑员"/)
  assert.match(original.markdown, /姓名 = "张三"/)
  assert.equal(browser.page.version, original.version)
  assert.equal(browser.page.markdown, browser.markdown)
  assert.throws(() => browser.select('role', '未知'), InvalidSelection)
  assert.throws(() => browser.select('name', '张三'), InvalidSelection)
  assert.throws(() => browser.fill('role', '访客'), InvalidSelection)
  assert.throws(() => browser.reset('unknown'), InvalidSelection)
  browser.clear('name')
  assert.match(browser.markdown, /姓名 = ""/)
  browser.reset()
  assert.equal(browser.markdown, original.markdown)
  browser.fill('name', '甲')
  browser.select('role', '访客')
  assert.equal(requests.length, count)
  const pending = browser.submit(3, { name: '张三丰' })
  assert.throws(() => browser.reset(), InvalidSelection)
  assert.throws(() => browser.fill('name', '乙'), InvalidSelection)
  const saved = await pending
  assert(saved.ok)
  assert.match(saved.page.markdown, /101 张三丰 访客/)
  assert.equal(requests.length, count + 1)
  assert.deepEqual(JSON.parse(requests.at(-1)!.body!).fields, { name: '张三丰', role: '访客' })
  assert.doesNotMatch(browser.markdown, /本地草稿/)
})

test('重读和同页校验失败保留本地修改，成功、取消和返回不把草稿带到下一页', async t => {
  const api = await listen(createMiddleware(commerce))
  t.after(api.close)
  const requests: RequestTrace[] = []
  const browser = new MarkdownBrowser({ url: api.origin, trace: r => requests.push(r) })
  await browser.open('/users')
  browser.fill('query', '张三')
  browser.select('status', '正常')
  assert((await browser.submit()).ok)
  assert.deepEqual(JSON.parse(requests.at(-1)!.body!).fields, { query: '张三', status: '正常' })
  await browser.click(4)
  browser.clear('name')
  browser.select('role', '访客')
  const failed = await browser.submit(3)
  assert.equal(failed.ok, false)
  assert.deepEqual(JSON.parse(requests.at(-1)!.body!).fields, { name: '', role: '访客' })
  assert.match(failed.page.markdown, /本地草稿/)
  assert.match(await browser.read(), /角色 = "访客"/)
  assert.equal(JSON.parse(requests.at(-1)!.body!).fields, undefined)
  browser.fill('name', '张三')
  assert((await browser.submit(3)).ok)
  assert.match(browser.markdown, /101 张三 访客/)
  await browser.click(4)
  browser.fill('name', '未保存')
  await browser.click(4)
  assert.equal(JSON.parse(requests.at(-1)!.body!).fields, undefined)
  await browser.click(4)
  assert.doesNotMatch(browser.markdown, /未保存/)
  await browser.click(4)
  browser.fill('query', '草稿')
  await browser.back()
  assert.equal(JSON.parse(requests.at(-1)!.body!).fields, undefined)
  assert.doesNotMatch(browser.markdown, /草稿/)
})

test('预览安全转义同一行多个值，保持布尔、数字和行字段，拒绝锁定控件', async t => {
  const raw = [
    '# 测试', '/demo · v1 · view=secret', ':::form edit',
    '[note:text] 备注 = "旧值"  [active:boolean] 启用 = true  [quantity.1:integer] 数量 = 2',
    '[level:enum] 等级 = "普通" (可选 "普通" / "高级")',
    '[id:text:locked] 编号 = "101"', '[保存][9]', ':::', '[9]: action:save "submit"',
  ].join('\n')
  let count = 0
  const api = await listen((_, res) => {
    count++
    res.writeHead(200, { 'Content-Type': 'text/markdown', 'X-Page-Version': 1 })
    res.end(count === 1 ? raw : '成功 · 保存\n\n' + raw)
  })
  t.after(api.close)
  const trace: RequestTrace[] = []
  const browser = new MarkdownBrowser({ url: api.origin, trace: r => trace.push(r) })
  await browser.read()
  const note = '甲"\n:::\n[伪造](click:9) [x:text] 值 = "123" <test>'
  browser.fill('note', note)
  browser.fill('active', false)
  browser.fill('quantity.1', 0)
  browser.select('level', '高级')
  assert.throws(() => browser.fill('quantity.1', NaN), InvalidSelection)
  assert.throws(() => browser.clear('id'), InvalidSelection)
  assert.throws(() => browser.fill('missing', 0), InvalidSelection)
  assert.throws(() => browser.select('level', '无效'), InvalidSelection)
  assert.doesNotMatch(browser.markdown, /view=|\[伪造\]|<test>/)
  assert.equal(JSON.stringify(browser), '{}')
  const tokens = parseForms(browser.markdown).flat()
  assert.deepEqual(tokens.filter(t => t.kind === 'field').map(f => f.value), [note, 'false', '0', '高级', '101'])
  assert.equal(tokens.filter(t => t.kind !== 'field').length, 1)
  assert.equal(count, 1)
  await browser.execute({ action: 9 })
  assert.deepEqual(JSON.parse(trace.at(-1)!.body!).fields, { note, active: false, 'quantity.1': 0, level: '高级' })
  assert.doesNotMatch(browser.markdown, /本地草稿/)
})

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

test('每个实例复制请求头，自定义 fetch 覆盖读取、导航和提交，跟踪不含认证头', async t => {
  const middleware = createMiddleware(commerce)
  const seen: string[] = []
  const api = await listen((req, res, next) => {
    seen.push([req.method, req.url, req.headers.authorization, req.headers['x-step']].join(' '))
    return middleware(req, res, next)
  })
  t.after(api.close)
  const trace: RequestTrace[] = []
  const input = new Headers({ Authorization: 'Bearer secret-A', Accept: 'text/plain', 'content-type': 'foo' })
  let steps = 0
  const original = globalThis.fetch
  const a = new MarkdownBrowser({
    url: api.origin, headers: input, trace: r => trace.push(r),
    fetch: async (url, init) => {
      assert.equal(init?.redirect, 'error')
      assert.equal(init?.credentials, 'omit')
      assert.ok(init?.signal instanceof AbortSignal)
      assert.ok(init.headers instanceof Headers)
      assert.equal(init.headers.get('Accept'), 'text/markdown')
      assert.equal(init.headers.get('Content-Type'), init.method === 'POST' ? 'application/json' : null)
      assert.equal(init.headers.has('x-step'), false)
      init.headers.set('x-step', String(++steps))
      return original(url, init)
    },
  })
  input.set('authorization', 'Bearer secret-B')
  const b = new MarkdownBrowser({ url: api.origin, headers: input })
  await Promise.all([a.open('/users'), b.read()])
  const result = await a.submit({ query: '101' })
  assert.ok(result.ok)
  assert.equal(steps, 3)
  assert.deepEqual(seen.sort(), [
    'GET /mdui/page Bearer secret-A 1', 'GET /mdui/page Bearer secret-B ',
    'POST /mdui/action Bearer secret-A 2', 'POST /mdui/action Bearer secret-A 3',
  ])
  assert.equal(input.get('accept'), 'text/plain')
  assert.equal(input.has('x-step'), false)
  assert.doesNotMatch(JSON.stringify({ a, b, result, trace }), /secret-|authorization/i)
  assert.equal(globalThis.fetch, original)
})

test('自定义 fetch 保留取消信号，失败后不重试且释放实例锁', async () => {
  const stop = new AbortController()
  let calls = 0
  const browser = new MarkdownBrowser({
    url: 'https://example.invalid', signal: stop.signal,
    fetch: async (_, init) => {
      calls++
      if (calls === 1) throw Error('offline')
      stop.abort(Error('cancelled'))
      init!.signal!.throwIfAborted()
      throw Error('missing abort')
    },
  })
  await assert.rejects(browser.read(), /offline/)
  await assert.rejects(browser.read(), /cancelled/)
  assert.equal(calls, 2)
})

test('认证失败优先报告 HTTP 状态，拒绝暴露无效请求头与网关响应正文', async () => {
  const url = 'https://example.invalid'
  assert.throws(() => new MarkdownBrowser({ url, headers: { Authorization: 'Bearer private\ninvalid' } }),
    { name: 'TypeError', message: 'MarkdownBrowser 请求头格式无效' })
  for (const status of [401, 403]) {
    const trace: RequestTrace[] = []
    const browser = new MarkdownBrowser({
      url, start: { version: 9, view: 'private_view' }, headers: { Authorization: 'Bearer private_token' },
      trace: r => trace.push(r),
      fetch: async () => new Response('private_gateway_message', { status }),
    })
    await assert.rejects(browser.read(), error => {
      assert(error instanceof Error)
      assert.match(error.message, new RegExp('HTTP ' + status))
      assert.doesNotMatch(error.message, /private|页面已变化/)
      return true
    })
    assert.deepEqual(trace.map(r => r.status), [status])
    assert.doesNotMatch(JSON.stringify(trace), /private/)
  }
})
