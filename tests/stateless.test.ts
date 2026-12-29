import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { test, type TestContext } from 'node:test'
import { createMiddleware } from '@linghao-ai/mdui/server'
import { parseReferences, resolveReference } from '@linghao-ai/mdui/protocol'
import { commerce } from '../examples/commerce/app'
import { tasks } from '../examples/tasks/app'
import { listen } from '../examples/shared/fixture-server'
import { createAgent } from '../examples/shared/adapters/pi-agent'
import { createAgentService } from '../examples/shared/agent-service'
import { config, scripted, click, call } from './pi-stream'
import { client } from './http'

async function worker(t: TestContext, key: string, legacy = false) {
  const env = { ...process.env }
  if (legacy) {
    delete env.MDUI_VIEW_KEY
    env.AI_GUI_VIEW_KEY = key
  } else {
    env.MDUI_VIEW_KEY = key
    env.AI_GUI_VIEW_KEY = 'ignored'
  }
  const child = fork('tests/stateless-worker.ts', {
    env, execArgv: ['--import', 'tsx'],
  })
  t.after(() => { if (child.connected) child.disconnect() })
  const [origin] = await once(child, 'message', { signal: AbortSignal.timeout(8000) })
  return String(origin)
}

test('无存储轮询两个独立业务进程，模型只收短编号，页面回传到发起任务的客户端', { timeout: 20000 }, async t => {
  const key = randomBytes(32).toString('base64url')
  // Replicas configured with the old and new variable names must share views.
  const origins = await Promise.all([worker(t, key), worker(t, key, true)])
  const requests: Record<string, unknown>[] = []
  let count = 0
  const proxy = await listen(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    if (body) requests.push(JSON.parse(body))
    const response = await fetch(origins[count++ % 2] + req.url, {
      method: req.method, body: body || undefined, headers: { 'Content-Type': 'application/json' },
    })
    res.writeHead(response.status, { 'Content-Type': response.headers.get('content-type')!,
      'X-Page-Version': response.headers.get('x-page-version')! })
    res.end(await response.text())
  })
  t.after(proxy.close)
  const initial = parseReferences(await (await fetch(proxy.origin + '/mdui/page')).text())
  assert(initial.view)
  const prompts: string[] = []
  const service = await listen(createAgentService(proxy.origin, (origin, events) =>
    createAgent(origin, events, config, scripted(context => {
      prompts.push(JSON.stringify(context))
      if (prompts.length === 1) return click('用户管理')(context)
      if (prompts.length === 2) return click('张三/编辑')(context)
      return call('submit', { fields: { name: '张三丰' }, action: 3, done: true })
    }))))
  t.after(service.close)
  const stream = await fetch(service.origin + '/ai/events?client=tab1', { signal: AbortSignal.timeout(9000) })
  const started = await fetch(service.origin + '/ai/task', { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: 1, task: '把张三改名为张三丰', view: initial.view, clientId: 'tab1' }) })
  assert.equal(started.status, 202)
  const reader = stream.body!.getReader()
  const decoder = new TextDecoder()
  let text = ''
  while (!text.includes('"outcome":"executed"')) {
    const chunk = await reader.read()
    assert(!chunk.done)
    text += decoder.decode(chunk.value, { stream: true })
    assert(!text.includes('"outcome":"error"'))
  }
  await reader.cancel()
  const pages = text.split('\n\n').filter(s => s.startsWith('event: page')).map(s => JSON.parse(s.split('data: ')[1]).view)
  assert.equal(pages.length, 3)
  assert.equal(prompts.length, 3)
  assert.match(prompts[1], /编辑\]\(click:4\)/)
  assert.match(prompts[2], /保存\]\(submit:3\)/)
  const logs = await (await fetch(service.origin + '/ai/status')).text()
  const traces = JSON.parse(logs).agent.requests
  assert.equal(traces.length, requests.length)
  for (const [index, request] of requests.entries()) {
    assert.equal(typeof request.view, 'string')
    assert.equal(traces[index].bytes, Buffer.byteLength(JSON.stringify(request)))
    assert.equal(traces[index].viewBytes, Buffer.byteLength(String(request.view)))
    assert(!prompts.join('').includes(String(request.view)))
    assert(!logs.includes(String(request.view)))
  }
  assert.doesNotMatch(prompts.join(''), /view=|action:user\.|action:navigate/)
  assert.deepEqual(requests.slice(1).map(({ view, ...rest }) => rest), [
    { version: 1, action: 'navigate', params: { path: '/users' } },
    { version: 2, action: 'user.edit', params: { id: '101' } },
    { version: 3, action: 'user.save', params: { id: '101' }, fields: { name: '张三丰' } },
  ])
  // A newly started replica can render this client's result, without any prior requests.
  const fresh = await worker(t, key)
  const result = await fetch(fresh + '/mdui/page', { headers: { 'X-AI-View': pages.at(-1) } })
  assert.match(await result.text(), /101 张三丰 管理员/)
  for (const origin of origins) {
    assert.match(await (await fetch(origin + '/mdui/page')).text(), /^# 功能菜单/)
  }
})

test('两个相同版本的筛选页不会按位置串行，错配、篡改、旧数字和跨应用请求失败', async () => {
  const contextKey = randomBytes(32).toString('base64url')
  const run = () => client(createMiddleware(commerce, { contextKey }))
  async function users(name: string) {
    const r = await run()('/mdui/action', { version: 1, actions: ['用户管理', ['搜索姓名或 ID', name]] })
    assert.equal(r.status, 200)
    return parseReferences((await r.text()).split('\n\n').slice(1).join('\n\n'))
  }
  const a = await users('张三'), b = await users('李四')
  const edit = resolveReference(a, 4, 'click')
  assert.equal(edit.params.id, '101')
  assert.equal(resolveReference(b, 4, 'click').params.id, '102')
  const data = { version: 3, view: a.view, ...edit }
  const path = '/mdui/action'
  assert.match(await (await run()(path, data)).text(), /正在编辑 张三/)
  assert.equal((await run()(path, { ...data, view: b.view })).status, 409)
  assert.equal((await run()(path, { ...data, view: 'bad' + data.view })).status, 409)
  assert.equal((await run()(path, { version: 3, view: a.view, command: 'click(4)' })).status, 400)
  assert.equal((await run()(path, { version: 3, view: a.view, action: 4 })).status, 400)
  assert.equal((await client(createMiddleware(tasks, { contextKey }))(path, data)).status, 409)
  assert.equal((await client(createMiddleware(commerce))(path, data)).status, 409)
})

test('引用严格匹配，拒绝缺失、重复、未使用和错误种类的目标', () => {
  const body = '[编辑][7]\n\n[7]: action:user.edit?id=101 "click"'
  assert.throws(() => parseReferences('[编辑][7]'))
  assert.throws(() => parseReferences(body + '\n[7]: action:user.remove "click"'))
  assert.throws(() => parseReferences(body + '\n[8]: action:user.save "submit"'))
  assert.throws(() => parseReferences(body.replace('101', '101&id=102')))
  assert.throws(() => resolveReference(parseReferences(body), 7, 'submit'))
})
