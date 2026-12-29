import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Entry } from '@linghao-ai/mdui'
import { fileError, maxFileBytes } from '@linghao-ai/markdown-browser/protocol'
import { createAgent } from './adapters/pi-agent'

type Controller = ReturnType<typeof createAgent>
type Factory = (origin: string, events: Required<NonNullable<Parameters<typeof createAgent>[1]>>) => Controller

// One trusted business origin per process. A task can never redirect the client.
export function createAgentService(target: string, factory: Factory = createAgent, basePath?: string) {
  const url = new URL(target)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href !== url.origin + '/')
    throw Error('请提供业务服务的 HTTP 或 HTTPS 根地址')
  const origins = new Set([url.origin])
  if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') {
    const alias = new URL(url)
    alias.hostname = url.hostname === 'localhost' ? '127.0.0.1' : 'localhost'
    origins.add(alias.origin)
  }
  const clients = new Set<ServerResponse>()
  const subscribers = new Map<ServerResponse, string>()
  const entries: Entry[] = []
  let id = 0
  let generation = 0
  let controller: Controller | undefined
  function note(command: string, message: string, ok: boolean) {
    // Business log IDs are positive. The browser merges the two streams by time.
    entries.push({ id: --id, time: Date.now(), command, message, ok, source: 'Agent', note: true, ms: 0 })
    if (entries.length > 100) entries.shift()
  }
  const state = () => ({ agent: controller?.status, entries })
  const event = () => 'data: ' + JSON.stringify(state()) + '\n\n'
  function publish() {
    if (!clients.size) return
    const data = event()
    for (const client of clients) client.write(data)
  }
  function init() {
    try { controller = factory(url.origin, { note, publish }) }
    catch { note('Agent 初始化失败', '请检查模型配置后重试', false) }
    publish()
  }
  init()
  async function run(agent: Controller, task: string, version: number, view?: string, clientId?: string, attachment?: File) {
    const runId = ++generation
    try {
      await agent.run(task, { basePath, version, view, files: attachment && new Map([['attachment_1', attachment]]),
        async onDownload(file, info) {
          // Binary data is delivered privately to the requesting tab, never in status/history.
          if (!clientId) return
          const bytes = Buffer.from(await file.arrayBuffer()).toString('base64')
          if (generation !== runId) return
          for (const [client, id] of subscribers) {
            if (id === clientId) client.write('event: download\ndata: ' + JSON.stringify({ ...info, bytes }) + '\n\n')
          }
        },
        onView(next) {
          if (!clientId || generation !== runId) return
          for (const [client, id] of subscribers) {
            if (id === clientId) client.write('event: page\ndata: ' + JSON.stringify({ view: next }) + '\n\n')
          }
        },
      })
    }
    catch {
      if (generation !== runId) return
      agent.stop()
      agent.status.running = false
      agent.status.outcome = 'error'
      note('任务中止', 'Agent 执行异常，请检查模型配置后重试', false)
      publish()
    }
  }
  return async function handle(req: IncomingMessage, res: ServerResponse) {
    const [path, query] = (req.url ?? '').split('?')
    const json = (status: number, body: object) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(body))
    }
    const fail = (status: number, error: string) => json(status, { error })
    const origin = req.headers.origin
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Vary', 'Origin')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '') ||
      (origin !== undefined && !origins.has(origin))) return fail(403, '来源未获允许')
    if (origin) res.setHeader('Access-Control-Allow-Origin', origin)
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type' })
      return res.end()
    }
    if (req.method === 'GET' && path === '/ai/status') return json(200, state())
    if (req.method === 'GET' && path === '/ai/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'keep-alive' })
      clients.add(res)
      const id = new URLSearchParams(query).get('client')
      if (id) subscribers.set(res, id)
      res.on('close', () => { clients.delete(res); subscribers.delete(res) })
      res.write(event())
      return
    }
    if (req.method !== 'POST' || !['/ai/task', '/ai/stop', '/ai/clear'].includes(path ?? ''))
      return fail(404, '未知接口')
    const type = req.headers['content-type']?.split(';')[0]
    let data
    let attachment: File | undefined
    if (type === 'multipart/form-data' && path === '/ai/task') {
      try {
        const parts: Buffer[] = []
        let size = 0
        for await (const part of req) {
          size += part.length
          if (size > maxFileBytes + 1_500_000) return fail(413, '请求过长')
          parts.push(part)
        }
        const form = await new Response(Buffer.concat(parts), { headers: { 'Content-Type': req.headers['content-type']! } }).formData()
        const request = form.get('request'), file = form.get('attachment')
        if ([...form].length !== 2 || typeof request !== 'string' || request.length > 1_500_000 ||
          !(file instanceof File) || fileError(file, {})) return fail(400, '任务附件无效')
        attachment = file
        data = JSON.parse(request)
      } catch { return fail(400, '任务表单格式错误') }
    } else if (type !== 'application/json') return fail(415, '请使用 application/json')
    else try {
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        if (body.length > 1500000) return fail(413, '请求过长')
      }
      data = JSON.parse(body)
    } catch { return fail(400, 'JSON 格式错误') }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return fail(400, '请求需要 JSON 对象')
    if (path === '/ai/task') {
      if (!Number.isSafeInteger(data.version) || data.version < 1) return fail(400, '需要页面版本')
      if (typeof data.task !== 'string' || !data.task.trim() || data.task.length > 400)
        return fail(400, '请输入 1 至 400 字的任务')
      if (!controller) init()
      if (!controller) return fail(503, 'Agent 初始化失败，请检查模型配置')
      if (!controller.status.ready) return fail(503, '未配置模型或密钥')
      if (controller.status.running) return fail(409, '已有任务在执行')
      if (data.view !== undefined && (typeof data.view !== 'string' || !/^[\w-]+$/.test(data.view)))
        return fail(400, '页面上下文无效')
      void run(controller, data.task.trim(), data.version, data.view, data.clientId, attachment)
      return json(202, { accepted: true })
    }
    generation++
    controller?.stop(data.manual ? '已切换为手动操作' : undefined)
    if (path === '/ai/clear') {
      entries.length = 0
      if (controller) Object.assign(controller.status, { calls: 0, tokens: 0, rounds: [], requests: [], outcome: undefined, started: undefined })
      publish()
    }
    json(200, { ok: true })
  }
}
