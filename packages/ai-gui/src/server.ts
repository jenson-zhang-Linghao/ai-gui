import { createRenderChannel, type ClientRenderer } from './client-renderer.js'
export { createRenderChannel, type ClientRenderer }
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Snapshot, Entry, Page, AgentStatus } from './model.js'
import { executeBatch, validateActions, markdownUpdate } from './core/batch.js'
import { parseCommand } from './core/runtime.js'
import type { Application } from './core/router.js'
import { availableControls } from './components/index.js'

export type SessionOptions = {
  metrics?: (page: Page, markdown: string) => Snapshot['tokens']
}

export function createSession<S>(app: Application<S>, options: SessionOptions = {}) {
  const { initial, describe, manifest: { markdown } } = app
  function render(page: Page, version: number) {
    const md = markdown(page, version)
    const tokens = options.metrics?.(page, md) ?? { html: 0, markdown: 0 }
    return { version, page, markdown: md, tokens }
  }
  let seq = 0
  const started = performance.now()
  let state = initial()
  let current = describe(state)
  const snapshot: Snapshot = { ...render(current.page, 1), entries: [], stats: { total: 0, success: 0, ms: 0 } }

  function record(entry: Omit<Entry, 'id' | 'time'>) {
    snapshot.entries.push({ ...entry, id: ++seq, time: Date.now() })
    if (snapshot.entries.length > 100) snapshot.entries.shift()
    if (entry.note) return
    snapshot.stats.total++
    snapshot.stats.success += Number(entry.ok)
    snapshot.stats.ms += entry.ms
  }
  function commit(next: typeof state) {
    const view = describe(next)
    Object.assign(snapshot, render(view.page, snapshot.version + 1))
    state = next
    current = view
  }
  async function execute(command: string, version: number, source: string, signal?: AbortSignal) {
    const start = performance.now()
    let message: string
    let status = 200
    try {
      const cmd = parseCommand(command)
      function checkVersion() {
        if (cmd.action !== 'read' && version !== snapshot.version) {
          status = 409
          throw Error('页面已变化，请重新读取后操作')
        }
      }
      checkVersion()
      const result = await current.apply(cmd)
      // Another client can navigate while an asynchronous handler is running.
      if (signal?.aborted) return { status: 409, message: '任务已停止' }
      checkVersion()
      if (cmd.action !== 'read' && result.state !== state) commit(result.state)
      message = result.message
    } catch (e) {
      if (status === 200) status = signal?.aborted || version !== snapshot.version ? 409 : 400
      message = e instanceof Error ? e.message : '无法执行指令'
    }
    record({ command, message, ok: status === 200, source, ms: performance.now() - start })
    return { status, message }
  }
  function note(command: string, message: string, ok: boolean) {
    record({ command, message, ok, source: snapshot.agent?.runtime ?? 'Agent', ms: 0, note: true })
  }
  function clear() {
    snapshot.entries = []
    snapshot.stats = { total: 0, success: 0, ms: 0 }
  }
  function recordInitial(start: number) {
    record({ command: 'open("/")', message: '已打开' + snapshot.page.pageTitle, source: '系统', ok: true, ms: performance.now() - start })
    record({ command: 'read()', message: '已读取页面 · ' + availableControls(snapshot.page).length + ' 个可用操作', source: '系统', ok: true, ms: 0 })
  }
  function reset() {
    const start = performance.now()
    commit(initial())
    clear()
    recordInitial(start)
  }
  recordInitial(started)
  return { snapshot, execute, clear, reset, note, markdown }
}

export type AppSession = ReturnType<typeof createSession>
export type AgentController = {
  status: AgentStatus
  run: (task: string, renderer?: ClientRenderer) => Promise<void>
  stop: (reason?: string) => void
}
export type Middleware = (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void
export type MiddlewareOptions = SessionOptions & {
  agent?: (session: AppSession, publish: () => void) => AgentController
  redirects?: Record<string, string>
}

export function createMiddleware<S>(app: Application<S>, options: MiddlewareOptions = {}): Middleware {
  const { knownPath, menuMarkdown } = app.manifest
  const channel = createRenderChannel()
  const clients = new Set<ServerResponse>()
  const viewClients = new Set<ServerResponse>()
  const session = createSession(app, options)
  const { snapshot } = session
  const event = (data: unknown) => 'data: ' + JSON.stringify(data) + '\n\n'
  const clientEvent = () => event({ ...snapshot, markdown: undefined })
  const viewEvent = () => event({ page: snapshot.page, version: snapshot.version })
  let lastViewVersion = snapshot.version
  function publish() {
    const data = event(snapshot)
    clients.forEach(client => client.write(data))
    if (channel.clients.size) {
      const local = clientEvent()
      channel.clients.forEach(client => client.write(local))
    }
    if (lastViewVersion === snapshot.version) return
    lastViewVersion = snapshot.version
    if (viewClients.size) {
      const current = viewEvent()
      viewClients.forEach(client => client.write(current))
    }
  }
  const agent = options.agent?.(session, publish)
  if (agent) snapshot.agent = agent.status
  return async (req, res, next) => {
    const path = req.url?.split('?')[0]
    if (req.method === 'GET' && path && options.redirects && Object.hasOwn(options.redirects, path)) {
      res.writeHead(302, { Location: options.redirects[path] })
      res.end()
      return
    }
    if (path === '/frame-view') res.setHeader('Content-Security-Policy', "frame-ancestors 'self'")
    if (!path?.startsWith('/ai/')) return next()
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const json = (data: unknown, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(data))
    }
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '')
      || (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)) {
      return json({ error: '仅允许本机同源访问' }, 403)
    }
    if (req.method === 'GET') {
      if (path === '/ai/events' || path === '/ai/view-events') {
        const viewOnly = path === '/ai/view-events'
        const subscribers = viewOnly ? viewClients : clients
        res.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'keep-alive' })
        if (!viewOnly && new URL(req.url!, 'http://localhost').searchParams.get('render') === 'client')
          return channel.attach(res, clientEvent())
        subscribers.add(res)
        res.write(viewOnly ? viewEvent() : event(snapshot))
        res.on('close', () => subscribers.delete(res))
        return
      }
      if (path === '/ai/menu' || path === '/ai/') {
        res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8', 'X-Page-Version': snapshot.version })
        res.end(menuMarkdown(snapshot.page, snapshot.version))
        return
      }
      if (path === '/ai/page' || path === '/ai' + snapshot.page.path) {
        await session.execute('read()', snapshot.version, 'API')
        publish()
        res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8',
          'X-Page-Version': snapshot.version })
        res.end(snapshot.markdown)
        return
      }
      if (knownPath(path.slice(3))) {
        res.writeHead(409, { 'Content-Type': 'text/markdown; charset=utf-8', 'X-Page-Version': snapshot.version })
        res.end('当前位于 ' + snapshot.page.path + '，请先通过导航跳转。\n\n' + snapshot.markdown)
        return
      }
    }
    if (req.method === 'POST' && ['/ai/render', '/ai/action', '/ai/ui-action', '/ai/reset', '/ai/clear', '/ai/task', '/ai/stop'].includes(path)) {
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') return json({ error: '请使用 application/json' }, 415)
      let data
      try {
        let body = ''
        req.setEncoding('utf8')
        for await (const chunk of req) {
          body += chunk
          if (body.length > (path === '/ai/render' ? 131072 : 4096)) return json({ error: '请求过长' }, 413)
        }
        data = JSON.parse(body)
      } catch { return json({ error: 'JSON 格式错误' }, 400) }
      if (!data || typeof data !== 'object' || Array.isArray(data)) return json({ error: '请求需要 JSON 对象' }, 400)
      if (path === '/ai/render') {
        if (data.version !== snapshot.version || !channel.receive(data.request, data.version, data.markdown))
          return json({ error: '渲染请求已失效' }, 409)
        return json({ version: snapshot.version })
      }
      if (path === '/ai/task') {
        if (!agent?.status.ready) return json({ error: '未配置模型或密钥' }, 503)
        if (agent.status.running) return json({ error: '已有任务在执行' }, 409)
        if (data?.version !== snapshot.version) return json({ error: '页面已更新，请重试' }, 409)
        if (typeof data.task !== 'string' || !data.task.trim() || data.task.length > 400)
          return json({ error: '请输入 1 至 400 字的任务' }, 400)
        const renderer = channel.renderer(data.client)
        if (data.client !== undefined && !renderer) return json({ error: '客户端未连接' }, 409)
        void agent.run(data.task.trim(), renderer)
        return json({ version: snapshot.version }, 202)
      }
      if (path === '/ai/stop') {
        agent?.stop()
        return json({ version: snapshot.version })
      }
      if (path === '/ai/reset' || path === '/ai/clear') {
        agent?.stop()
        if (agent) Object.assign(agent.status, { calls: 0, tokens: 0, rounds: [], outcome: undefined, started: undefined })
        if (path === '/ai/reset') session.reset()
        else session.clear()
        publish()
        return json({ version: snapshot.version })
      }
      const batch = path === '/ai/action' && data?.actions !== undefined
      if (!Number.isSafeInteger(data?.version)) return json({ error: '需要 version 整数' }, 400)
      if (batch) {
        if (data.command !== undefined) return json({ error: '请仅提供 actions 或 command 之一' }, 400)
        try { validateActions(data.actions) }
        catch (error) { return json({ error: (error as Error).message }, 400) }
      } else if (typeof data.command !== 'string' || data.command.length > 256) {
        return json({ error: '需要 command 字符串或 actions 数组' }, 400)
      }
      const base = { markdown: snapshot.markdown, version: snapshot.version }
      const source = ['人类', '控制台', '示例', 'AI 视图'].includes(data.source) ? data.source : 'API'
      const read = !batch && data.command.trim() === 'read()'
      if (!read && data.version === snapshot.version) agent?.stop('已切换为手动操作')
      const result = batch ? await executeBatch(session, data.version, data.actions, source, undefined, publish)
        : await session.execute(data.command, data.version, source)
      const { status, message } = result
      publish()
      if (path === '/ai/action') {
        const completed = 'receipts' in result && Array.isArray(result.receipts) ? result.receipts.length : Number(status === 200)
        const frame = markdownUpdate(base, snapshot, data.delta !== true || read || status !== 200 || snapshot.page.kind === 'confirm')
        res.writeHead(status, { 'Content-Type': 'text/markdown; charset=utf-8', 'X-Page-Version': snapshot.version,
          'X-Base-Version': base.version, 'X-Page-Mode': frame.mode, 'X-Actions-Completed': completed })
        res.end((status === 200 ? '成功' : '失败') + ' · ' + message + '\n\n' + frame.markdown)
      } else json({ ok: status === 200, message, version: snapshot.version, page: snapshot.page }, status)
      return
    }
    json({ error: '未知接口' }, 404)
  }
}
