import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MarkdownBrowser, InvalidSelection, type RequestTrace } from '@linghao-ai/markdown-browser'
import { parseReferences } from '@linghao-ai/mdui'
import { createMiddleware, createSession } from '@linghao-ai/mdui/server'
import { filesApp } from '../examples/files/app'
import { listen } from '../examples/shared/fixture-server'
import { createAgent } from '../examples/shared/adapters/pi-agent'
import { createAgentService } from '../examples/shared/agent-service'
import { config, scripted, click, call } from './pi-stream'

const file = (text: string, name = '订单.txt') => new File([text], name, { type: 'text/plain' })

test('click 下载、fill 本地绑定、submit 上传及参数化下载跨实例运行，文件不进入 view 和日志', async t => {
  const options = { contextKey: Buffer.alloc(32, 1).toString('base64url') }
  const replicas = [createMiddleware(filesApp, options), createMiddleware(filesApp, options)]
  let count = 0
  const api = await listen((req, res, next) => replicas[count++ % 2](req, res, next))
  t.after(api.close)
  const trace: RequestTrace[] = []
  const downloads: File[] = []
  const views: string[] = []
  const browser = new MarkdownBrowser({ url: api.origin, trace: e => trace.push(e), onView: v => views.push(v),
    onDownload: file => downloads.push(file) })
  const page = await browser.open('/files')
  assert.match(page, /\[attachment:file\].*允许 .txt，最多 65536 B，必填/)
  const template = await browser.click(1)
  assert.equal(template.download?.name, '订单模板.txt')
  assert.equal(await browser.getFile(template.download!.ref)?.text(), '1001\n1002\n')
  assert.equal(browser.markdown, page)
  assert.equal(views.length, 1)
  browser.fill('attachment', template.download!.ref)
  assert.match(browser.markdown, /订单模板.txt/)
  assert.equal(count, 3)
  assert.equal((await browser.submit(3)).message, '已校验 2 个订单号')
  assert.equal(count, 4)
  assert.equal(views.length, 2)
  const before = browser.page
  const report = await browser.submit(5, { title: '今日订单' })
  assert.equal(report.download?.name, '校验报告.txt')
  assert.equal(await downloads[1].text(), '今日订单\n已校验 2 个订单号\n')
  assert.equal(browser.page, before)
  assert.equal(views.length, 2)
  assert.equal(JSON.parse(trace[2].body!).fields, undefined)
  assert.deepEqual(JSON.parse(trace[3].body!).fields, { attachment: '[文件]' })
  assert.doesNotMatch(JSON.stringify(trace), /1001|1002|订单模板|view=ctx/)
  assert.match(await browser.read(), /已校验 2 个订单号/)
})

test('文件本地校验、草稿隔离、清空与失败重试。仅接受 File 或宿主授权的引用', async t => {
  const session = createSession(filesApp)
  const api = await listen(createMiddleware(filesApp, {}, session))
  t.after(api.close)
  const requests: RequestTrace[] = []
  const browser = new MarkdownBrowser({ url: api.origin, files: new Map([['invoice', file('3456789')]]),
    trace: r => requests.push(r) })
  await browser.open('/files')
  for (const bad of ['/tmp/a.txt', 'https://x', 'data:,abc', file('1', 'bad.pdf'), file('1'.repeat(65537)), file('1', '../a.txt')])
    assert.throws(() => browser.fill('attachment', bad), InvalidSelection)
  await assert.rejects(browser.submit(3), InvalidSelection)
  await assert.rejects(browser.submit(3, { attachment: 'unknown' }), InvalidSelection)
  await assert.rejects(browser.submit(5, { attachment: file('1') }), InvalidSelection)
  await assert.rejects(browser.submit(5, { title: file('1') }), InvalidSelection)
  browser.fill('attachment', file('sensitive-data', '[x][9].txt'))
  assert.doesNotMatch(browser.markdown, /\[x\]|sensitive-data/)
  browser.clear('attachment')
  await assert.rejects(browser.submit(3), InvalidSelection)
  assert.equal(requests.length, 2)
  browser.fill('attachment', file('sensitive-data'))
  assert.equal((await browser.submit(3)).ok, false)
  assert.match(browser.markdown, /本地草稿/)
  assert.equal((await browser.submit(3, { attachment: 'invoice' })).ok, true)
  assert.doesNotMatch(browser.markdown, /本地草稿/)
  assert.doesNotMatch(JSON.stringify(requests) + session.serialize(), /sensitive-data|3456789|订单.txt/)
})

test('伪造 multipart 和 JSON 不能绕过服务端的类型、必填、大小、点击和表单范围校验', async t => {
  const api = await listen(createMiddleware(filesApp))
  t.after(api.close)
  let view = ''
  const browser = new MarkdownBrowser({ url: api.origin, onView: v => view = v })
  await browser.open('/files')
  const base = { version: 2, view, action: 'orders.check', params: {}, fields: {} }
  const post = (body: FormData | string) => fetch(api.origin + '/mdui/action', {
    method: 'POST', body, headers: typeof body === 'string' ? { 'Content-Type': 'application/json' } : {},
  })
  for (const fields of [{}, { attachment: 'file_1' }, { attachment: {} }])
    assert.equal((await post(JSON.stringify({ ...base, fields }))).status, 400)
  for (const [action, name, value, duplicate] of [
    ['orders.template', 'attachment', file('1')], ['orders.report', 'attachment', file('1')],
    ['orders.check', 'wrong', file('1')], ['orders.check', 'attachment', file('1', 'image.png')],
    ['orders.check', 'attachment', file('1'.repeat(65537))], ['orders.check', 'attachment', file('1'), true],
    ['orders.check', 'attachment', file('1'), 'json'],
  ] as const) {
    const form = new FormData()
    form.set('request', JSON.stringify({ ...base, action, fields: duplicate === 'json' ? { attachment: '' } : {} }))
    form.append('fields.' + name, value)
    if (duplicate === true) form.append('fields.' + name, value)
    assert.equal((await post(form)).status, 400, action)
  }
  const reply = await browser.submit(3, { attachment: file('1\n2\n3') })
  assert.equal(reply.message, '已校验 3 个订单号')
})

test('HTML 原生 multipart 与 MDL 共用提交处理器，下载使用 attachment 响应', async t => {
  const api = await listen(createMiddleware(filesApp))
  t.after(api.close)
  const response = await fetch(api.origin + '/mdui/action', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: 1, command: 'open("/files")' }) })
  const { view } = parseReferences((await response.text()).split('\n').slice(2).join('\n'))
  const html = await (await fetch(api.origin + '/mdui/view', { headers: { 'X-AI-View': view! } })).text()
  assert.match(html, /type="file"/)
  assert.match(html, /id="gui-form-check"[^>]+encType="multipart\/form-data"/i)
  const body = new FormData()
  body.set('view', view!)
  body.set('version', '2')
  body.set('command', 'click(3)')
  body.set('fields.attachment', file('9999'))
  const submit = await fetch(api.origin + '/mdui/ui-action', { method: 'POST', headers: { Origin: api.origin }, body })
  assert.equal(submit.status, 200)
  assert.match(await submit.text(), /已校验 1 个订单号/)
  const download = await fetch(api.origin + '/mdui/ui-action', { method: 'POST', headers: { Origin: api.origin },
    body: new URLSearchParams({ version: '2', view: view!, command: 'click(1)' }) })
  assert.match(download.headers.get('Content-Disposition')!, /^attachment;/)
  assert.equal(await download.text(), '1001\n1002\n')
})

test('Pi 通过既有 submit 工具引用文件，任务与回执不泄漏文件内容', async t => {
  const api = await listen(createMiddleware(filesApp))
  t.after(api.close)
  const downloads: File[] = []
  const agent = createAgent(api.origin, {}, config, scripted([
    click('订单文件'), click('下载模板'),
    context => {
      assert.match(JSON.stringify(context.messages), /file_1/)
      assert.doesNotMatch(JSON.stringify(context.messages), /24681357|1001/)
      return call('submit', { action: 3, fields: { attachment: 'user_file' } })
    },
    call('submit', { action: 5, fields: { title: '汇总' }, done: true }),
  ]))
  await agent.run('下载模板，校验我提供的订单，导出汇总', { version: 1, onDownload: f => downloads.push(f), files: new Map([['user_file', file('24681357')]]) })
  assert.equal(agent.status.outcome, 'executed')
  assert.equal(await downloads[1].text(), '汇总\n已校验 1 个订单号\n')
  assert.doesNotMatch(JSON.stringify(agent.status), /24681357|1001/)
})

test('独立 Agent 通过任务附件授权文件，下载仅传给发起任务的标签页', { timeout: 10000 }, async t => {
  const api = await listen(createMiddleware(filesApp))
  t.after(api.close)
  const agent = await listen(createAgentService(api.origin, (origin, events) =>
    createAgent(origin, events, config, scripted([
      click('订单文件'), call('submit', { action: 3, fields: { attachment: 'attachment_1' } }),
      call('submit', { action: 5, fields: { title: '附件测试' }, done: true }),
    ]))))
  t.after(agent.close)
  const listenTab = async (response: Response) => {
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
    let text = ''
    while (!text.includes('"outcome":"executed"')) {
      const chunk = await reader.read()
      assert(!chunk.done)
      text += chunk.value
    }
    await reader.cancel()
    return text
  }
  // Establish both event streams before starting the task.
  const tabs = await Promise.all(['owner', 'other'].map(id =>
    fetch(agent.origin + '/ai/events?client=' + id, { signal: AbortSignal.timeout(5000) })))
  const streams = tabs.map(listenTab)
  const form = new FormData()
  form.set('request', JSON.stringify({ version: 1, task: '上传附件并导出报告', clientId: 'owner' }))
  form.set('attachment', file('123456789\n987654321'))
  const response = await fetch(agent.origin + '/ai/task', { method: 'POST', body: form })
  assert.equal(response.status, 202)
  const [owner, other] = await Promise.all(streams)
  const download = JSON.parse(owner.match(/event: download\ndata: (.+)/)![1])
  assert.equal(Buffer.from(download.bytes, 'base64').toString(), '附件测试\n已校验 2 个订单号\n')
  assert.doesNotMatch(other, /event: download|123456789|"bytes":"/)
  const status = await (await fetch(agent.origin + '/ai/status')).text()
  assert(!status.includes(download.bytes))
  assert(!status.includes('123456789'))
})

test('解释器拒绝无表单文件、路径型文件名和错误版本附件，保留页面与草稿', async t => {
  const { parseForms } = await import('@linghao-ai/markdown-browser')
  assert.throws(() => parseForms('[attachment:file] 附件 = ""'), /表单/)
  let count = 0
  const api = await listen((req, res) => {
    req.resume()
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/markdown', 'X-Page-Version': 1 })
      res.end('# 文件\n/files · v1\n[title:text] 名称 = ""\n[下载][2]\n\n[2]: action:export "click"')
      return
    }
    count++
    res.writeHead(200, { 'Content-Type': 'text/markdown', 'X-Page-Version': count === 1 ? 2 : 1,
      'Content-Disposition': "attachment; filename*=UTF-8''..%2Funsafe.txt" })
    res.end('not a page')
  })
  t.after(api.close)
  const browser = new MarkdownBrowser({ url: api.origin })
  await browser.read()
  browser.fill('title', '保留')
  const draft = browser.page
  await assert.rejects(browser.click(2), /版本/)
  await assert.rejects(browser.click(2), /文件名/)
  assert.equal(browser.getFile('file_1'), undefined)
  assert.equal(browser.page, draft)
})

test('自定义请求头和 fetch 支持文件下载及 multipart 上传，自动生成边界', async t => {
  const middleware = createMiddleware(filesApp)
  const requests: { authorization?: string; type?: string }[] = []
  const api = await listen((req, res, next) => {
    requests.push({ authorization: req.headers.authorization, type: req.headers['content-type'] })
    return middleware(req, res, next)
  })
  t.after(api.close)
  let calls = 0
  const browser = new MarkdownBrowser({
    url: api.origin, headers: [['Authorization', 'Bearer private'], ['Content-Type', 'text/plain']],
    fetch: (input, init) => {
      calls++
      if (init?.body instanceof FormData) assert.equal(new Headers(init.headers).has('Content-Type'), false)
      return fetch(input, init)
    },
  })
  await browser.open('/files')
  const download = await browser.click(1)
  assert.ok(download.download)
  const result = await browser.submit(3, { attachment: download.download.ref })
  assert.equal(result.message, '已校验 2 个订单号')
  assert.equal(calls, 4)
  assert.equal(requests.length, calls)
  assert.ok(requests.every(req => req.authorization === 'Bearer private'))
  assert.match(requests.at(-1)!.type!, /^multipart\/form-data; boundary=/)
})
