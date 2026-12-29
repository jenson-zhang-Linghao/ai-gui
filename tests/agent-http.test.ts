import type { JsonObject } from '@earendil-works/pi-ai'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createMiddleware, createSession } from '@linghao-ai/mdui/server'
import { commerce } from '../examples/commerce/app'
import { createAgentService } from '../examples/shared/agent-service'
import { createAgent } from '../examples/shared/adapters/pi-agent'
import { listen } from '../examples/shared/fixture-server'
import { config, scripted, call, click } from './pi-stream'

test('独立进程只凭 URL 和服务返回的 Markdown 选择动态动作及业务字段', async t => {
  const calls: unknown[] = []
  // A tiny unrelated server with no MDUI session or page model.
  const api = await listen(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    calls.push([req.method, req.url, req.headers.accept, body && JSON.parse(body)])
    const pages = [
      '# 通讯录\n/directory · v11\n\n张三 [编辑][83]\n\n[83]: action:entry.edit?id=635 "click"',
      '成功 · 开始编辑\n\n# 名片\n/profile · v12\n\n[displayName:text] 姓名 = "张三"\n[保存][59]\n\n[59]: action:entry.update?id=635 "submit"',
      '成功 · 已保存\n\n# 通讯录\n/directory · v13\n\n张三丰 [编辑][7]\n\n[7]: action:entry.edit?id=635 "click"',
    ]
    res.writeHead(200, { 'Content-Type': 'text/markdown', 'X-Page-Version': calls.length + 10 })
    res.end(pages[calls.length - 1])
  })
  t.after(api.close)
  const { stdout } = await promisify(execFile)(process.execPath, ['--import', 'tsx', 'tests/remote-agent-runner.ts', api.origin],
    { timeout: 15000 })
  assert.equal(JSON.parse(stdout).outcome, 'executed', stdout)
  assert.deepEqual(calls, [
    ['GET', '/mdui/page', 'text/markdown', ''],
    ['POST', '/mdui/action', 'text/markdown', { version: 11, action: 'entry.edit', params: { id: '635' } }],
    ['POST', '/mdui/action', 'text/markdown', { version: 12, action: 'entry.update', params: { id: '635' }, fields: { displayName: '张三丰' } }],
  ])
})

function send(origin: string, path: string, body: object, source?: string) {
  return fetch(origin + '/ai/' + path, { method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(source && { Origin: source }) },
    body: JSON.stringify(body) })
}
async function status(origin: string) {
  return (await fetch(origin + '/ai/status')).json()
}

test('网页的两个 HTTP 服务独立，业务端只收到 Markdown 请求与整表提交', { timeout: 10000 }, async t => {
  const session = createSession(commerce)
  const calls: string[] = []
  const middleware = createMiddleware(commerce, {}, session)
  const api = await listen((req, res, next) => {
    calls.push(req.method + ' ' + req.url)
    return middleware(req, res, next)
  })
  t.after(api.close)
  const service = await listen(createAgentService(api.origin, (origin, events) =>
    createAgent(origin, events, config, scripted([click('用户管理'), click('张三/编辑'),
      call('submit', { fields: { name: '张三丰' }, action: 3, done: true })]))))
  t.after(service.close)
  const headers = { Origin: api.origin }
  const preflight = await fetch(service.origin + '/ai/task', { method: 'OPTIONS', headers })
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), api.origin)
  const input = { version: 1, task: '把张三改名为张三丰' }
  assert.equal((await send(service.origin, 'task', input, 'http://localhost:1234')).status, 403)
  assert.equal((await send(service.origin, 'task', input, api.origin)).status, 202)
  const stream = await fetch(service.origin + '/ai/events', { headers, signal: AbortSignal.timeout(5000) })
  assert.equal(stream.headers.get('Access-Control-Allow-Origin'), api.origin)
  let buffer = ''
  const decoder = new TextDecoder()
  const reader = stream.body!.getReader()
  while (true) {
    const chunk = await reader.read()
    assert(!chunk.done)
    buffer += decoder.decode(chunk.value, { stream: true })
    const frames = buffer.split('\n\n')
    buffer = frames.pop()!
    if (frames.some(frame => JSON.parse(frame.slice(6)).agent.outcome === 'executed')) break
  }
  await reader.cancel()
  const result = await status(service.origin)
  assert.equal(result.agent.outcome, 'executed')
  assert(!JSON.stringify(result).includes(config.apiKey))
  assert.deepEqual(calls, ['GET /mdui/page', 'POST /mdui/action', 'POST /mdui/action', 'POST /mdui/action'])
  const { view, ...saved } = JSON.parse(result.agent.requests.at(-1).body)
  assert(view)
  assert.deepEqual(saved, { version: 3, action: 'user.save', params: { id: '101' }, fields: { name: '张三丰' } })
  assert(!JSON.stringify(result.agent.rounds).includes('action:user.'))
  assert.match(session.snapshot.markdown, /101 张三丰 管理员/)
  assert.equal(session.snapshot.version, 4)
  assert(!('agent' in session.snapshot))
  assert(!JSON.stringify(session.snapshot).includes(input.task))
  assert.equal((await send(api.origin, 'task', input)).status, 404)
  assert.equal((await send(api.origin, 'stop', {})).status, 404)
  assert.equal((await fetch(service.origin + '/mdui/page')).status, 404)
  assert.equal((await send(service.origin, 'clear', {})).status, 200)
  assert.deepEqual((await status(service.origin)).entries, [])
  assert(session.snapshot.entries.length > 0)
})

test('当前 Markdown 没有的字段、链接和跨页批次不会被发给服务', async t => {
  const invalidRequests: JsonObject[] = [{ action: 8 }, { fields: { hidden: 'test' } }, { actions: [1, 2] }, { action: 1, fields: { name: 'test' } }]
  for (const invalid of invalidRequests) {
    const calls: string[] = []
    const api = await listen((req, res) => {
      calls.push(req.method + ' ' + req.url)
      res.writeHead(200, { 'Content-Type': 'text/markdown', 'X-Page-Version': '2' })
      res.end('# 页面\n/p · v2\n[name:text] 姓名 = "张三"\n[编辑][1]\n\n[1]: action:edit "click"')
    })
    t.after(api.close)
    const bad = call('submit', invalid)
    const agent = createAgent(api.origin, {}, config, scripted([bad, bad]))
    await agent.run('检查无效动作')
    assert.equal(agent.status.outcome, 'error')
    assert.deepEqual(calls, ['GET /mdui/page'])
  }
})

test('拒绝 HTML 回退、版本不符和伪造的确认标记，模型不会收到无效页面', async t => {
  for (const [type, body] of [['text/html', '<html>fallback</html>'], ['text/markdown', '# 设置\n/p · v1'],
    ['text/markdown', '# 核对\n/p · v2 · 核对（确认=3，返回=7）\n[返回](click:7)']]) {
    const api = await listen((_, res) => {
      res.writeHead(200, { 'Content-Type': type, 'X-Page-Version': '2' })
      res.end(body)
    })
    t.after(api.close)
    const agent = createAgent(api.origin, {}, config, scripted([]))
    await agent.run('不要执行')
    assert.equal(agent.status.outcome, 'error')
    assert.equal(agent.status.calls, 0)
  }
})

test('两套业务服务的依赖均不包含 Agent 与模型适配器', async () => {
  const { loadConfigFromFile } = await import('vite')
  for (const mode of ['development', 'tasks']) {
    const config = await loadConfigFromFile({ command: 'serve', mode })
    assert(config)
    assert(config.dependencies.some(file => file.endsWith('packages/mdui/dist/server.js')))
    assert(!config.dependencies.some(file => /adapters|agent-service|agent-server/.test(file)))
  }
})

test('旧接口传入会话对象时，Agent 报告地址错误，任务不会抛出未处理异常', async () => {
  const notes: string[] = []
  const agent = createAgent({} as unknown as string, { note: (_, text) => notes.push(text) }, config, scripted([]))
  await agent.run('检查服务')
  assert.equal(agent.status.running, false)
  assert.equal(agent.status.outcome, 'error')
  assert.equal(agent.status.calls, 0)
  assert.match(notes.at(-1)!, /业务服务地址无效/)
})

test('Agent 初始化失败和异步异常不会中断页面服务，修复后可以再次启动任务', { timeout: 10000 }, async t => {
  const session = createSession(commerce)
  let done!: () => void
  const finished = new Promise<void>(resolve => { done = resolve })
  let attempts = 0
  const api = await listen(createMiddleware(commerce, {}, session))
  t.after(api.close)
  const service = await listen(createAgentService(api.origin, (origin, events) => {
    if (++attempts <= 2) throw Error('配置出错')
    const controller = createAgent(origin, events, config, scripted([click('用户管理', true)]))
    const run = controller.run
    let fail = true
    controller.run = async (task, start) => {
      if (fail) {
        fail = false
        throw Error('模拟未处理的异常')
      }
      await run(task, start)
      done()
    }
    return controller
  }))
  t.after(service.close)
  const task = () => send(service.origin, 'task', { version: 1, task: '打开用户管理' })
  const failed = await task()
  assert.equal(failed.status, 503)
  assert.match(await failed.text(), /初始化失败/)
  assert.equal((await task()).status, 202)
  assert.equal((await status(service.origin)).agent.outcome, 'error')
  assert.equal((await status(service.origin)).agent.running, false)
  assert.match(await (await fetch(api.origin + '/mdui/page')).text(), /功能菜单/)
  assert.equal((await task()).status, 202)
  await finished
  assert.equal((await status(service.origin)).agent.outcome, 'executed')
  assert.equal(session.snapshot.page.path, '/users')
})

test('停止独立服务中的任务会中断模型，页面版本过期时不会调用模型', { timeout: 10000 }, async t => {
  const session = createSession(commerce)
  const api = await listen(createMiddleware(commerce, {}, session))
  t.after(api.close)
  let started!: () => void
  const ready = new Promise<void>(resolve => { started = resolve })
  let calls = 0
  const service = await listen(createAgentService(api.origin, (origin, events) =>
    createAgent(origin, events, config, scripted(async (_, signal) => {
      calls++
      started()
      await new Promise(resolve => signal!.addEventListener('abort', resolve, { once: true }))
      return call('submit', { action: 5, done: true })
    }))))
  t.after(service.close)
  const task = (version: number) => send(service.origin, 'task', { version, task: '打开用户管理' })
  assert.equal((await task(1)).status, 202)
  await ready
  assert.equal((await task(1)).status, 409)
  assert.equal((await send(service.origin, 'stop', {})).status, 200)
  assert.equal((await status(service.origin)).agent.running, false)
  assert.equal((await task(9)).status, 202)
  for (let i = 0; i < 100 && (await status(service.origin)).agent.running; i++)
    await new Promise(resolve => setTimeout(resolve, 10))
  assert.match((await status(service.origin)).entries.at(-1).message, /页面已变化/)
  assert.equal(session.snapshot.version, 1)
  assert.equal(calls, 1)
})

test('Pi 按任务注入业务认证，切换用户不复用凭证，模型和任务日志不接收请求头', async t => {
  const middleware = createMiddleware(commerce)
  const seen: string[] = []
  const api = await listen((req, res, next) => {
    seen.push([req.method, req.headers.authorization, req.headers['x-tenant']].join(' '))
    return middleware(req, res, next)
  })
  t.after(api.close)
  const notes: string[] = []
  const prompts: string[] = []
  const agent = createAgent(api.origin, { note: (_, text) => notes.push(text) }, config, scripted(context => {
    prompts.push(JSON.stringify(context))
    return click('用户管理', true)(context)
  }))
  let token = 'private-1'
  await agent.run('打开用户管理', {
    headers: { 'X-Tenant': 'private-crm' },
    fetch: (input, init) => {
      const headers = new Headers(init?.headers)
      headers.set('Authorization', 'Bearer ' + token)
      token = 'private-2'
      return fetch(input, { ...init, headers })
    },
  })
  assert.equal(agent.status.outcome, 'executed')
  assert.doesNotMatch(JSON.stringify(agent.status), /private-/)
  await agent.run('打开用户管理', { version: 1, headers: { Authorization: 'Bearer private-3' } })
  assert.equal(agent.status.outcome, 'executed')
  await agent.run('打开用户管理')
  assert.equal(agent.status.outcome, 'executed')
  assert.deepEqual(seen, [
    'GET Bearer private-1 private-crm', 'POST Bearer private-2 private-crm',
    'GET Bearer private-3 ', 'POST Bearer private-3 ', 'GET  ', 'POST  ',
  ])
  await agent.run('读取页面', { fetch: async () => { throw Error('Bearer private-4') } })
  assert.equal(agent.status.outcome, 'error')
  assert.equal(prompts.length, 3)
  assert.doesNotMatch(JSON.stringify({ prompts, notes, status: agent.status }), /private-/)
})
