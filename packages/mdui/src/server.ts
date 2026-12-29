import { normalizeBasePath, fileError, isFile } from './protocol.js'
import { multipart, TooLarge } from './multipart.js'
import { randomUUID } from 'node:crypto'
import { referenceMarkdown, resolveDestination } from './references.js'
import { changes, contextCodec, rebuild } from './context.js'
import { escapeData } from './mdx/components.js'
import { readFile } from 'node:fs/promises'
import { documentHtml, labSnapshot } from './presentation.js'
import { continuingRefs, formActions, nativeSubmission, validateFiles, type Submission } from './submission.js'
export { labSnapshot } from './presentation.js'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Snapshot, Entry, Page } from './model.js'
import { executeBatch, validateActions, markdownUpdate } from './core/batch.js'
import { bindings, sameAction } from './core/identity.js'
import { parseCommand } from './core/runtime.js'
import { assertModule, type MduiModule } from './module.js'
import type { Application } from './core/router.js'
import { availableControls, isSubmit, visibleControls } from './components/index.js'

export type SessionOptions = {
  basePath?: string
  html?: (page: Page, version: number, basePath: string) => string
  metrics?: (page: Page, markdown: string, html: string) => Snapshot['tokens']
}

type StoredState<S> = Pick<Snapshot, 'version' | 'entries' | 'stats'> & { state: S; seq: number }

export function createSession<S>(app: Application<S>, options: SessionOptions = {}, saved?: StoredState<S>) {
  const { initial, describe, manifest: { markdown } } = app
  const basePath = normalizeBasePath(options.basePath)
  let html = ''
  function render(page: Page, version: number) {
    const md = markdown(page, version)
    const markup = options.html?.(page, version, basePath) ?? ''
    const tokens = options.metrics?.(page, md, markup) ?? { html: 0, markdown: 0 }
    html = markup
    return { version, page, markdown: md, tokens }
  }
  let seq = saved?.seq ?? 0
  let viewId: string = randomUUID()
  const started = performance.now()
  let state = saved ? saved.state : initial()
  let current = describe(state)
  const snapshot: Snapshot = { ...render(current.page, saved?.version ?? 1), entries: saved?.entries ?? [], stats: saved?.stats ?? { total: 0, success: 0, ms: 0 } }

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
    viewId = randomUUID()
  }
  async function execute(input: string | Submission, version: number, source: string, signal?: AbortSignal) {
    const start = performance.now()
    const command = typeof input === 'string' ? input : 'submit(' + JSON.stringify(input, (_, v) => isFile(v) ? '[文件]' : v) + ')'
    let message = ''
    let status = 200
    try {
      const checkVersion = () => {
        if (version !== snapshot.version) throw Error('页面已变化，请重新读取后操作')
      }
      if (typeof input !== 'string') checkVersion()
      const commands = typeof input === 'string' ? [parseCommand(input)] : formActions(current.page, input)
      const initial = commands.length > 1 ? bindings(current.page) : undefined
      // Form edits use a private draft. Publish one new version only after the final handler succeeds.
      let draft = state
      for (const cmd of commands) {
        if (cmd.action !== 'read') checkVersion()
        const view = draft === state ? current : describe(draft)
        if (initial && view !== current && 'ref' in cmd && !sameAction(initial, bindings(view.page), cmd.ref))
          throw Error('控件已变化，请核对当前页面后重新操作')
        if (cmd.action === 'click') validateFiles(view.page, cmd.ref, cmd.files)
        if (typeof input !== 'string' && cmd.action === 'click') {
          const controls = visibleControls(view.page)
          const button = controls.find(c => c.ref === cmd.ref)
          if (button && isSubmit(view.page, button) && !button.disabled && !button.busy) {
            const missing = controls.find(c => c.form === button.form && c.field?.type !== 'file' && (c.required || c.field?.required) && !c.value?.trim() && !c.disabled && !c.busy)
            if (missing) throw Error(missing.label + '为必填项')
          }
        }
        const result = await view.apply(cmd)
        if (signal?.aborted) return { status: 409, message: '任务已停止' }
        if (result.download) {
          checkVersion()
          if (cmd.action !== 'click' || !isFile(result.download)) throw Error('无效的文件响应')
          const error = fileError(result.download, {})
          if (error) throw Error(error)
          // A download is a read-only response. Export filters stay in the request draft.
          return { status, message: result.message, download: result.download }
        }
        if (cmd.action !== 'read') {
          checkVersion()
          draft = result.state
        }
        message = result.message
      }
      if (commands[0].action !== 'read' && draft !== state) commit(draft)
    } catch (e) {
      status = signal?.aborted || version !== snapshot.version ? 409 : 400
      message = e instanceof Error ? e.message : '无法执行指令'
    }
    record({ command, message, ok: status === 200, source, ms: performance.now() - start })
    return { status, message }
  }
  function note(command: string, message: string, ok: boolean) {
    record({ command, message, ok, source: '系统', ms: 0, note: true })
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
  if (!saved) recordInitial(started)
  function serialize() {
    const { version, entries, stats } = snapshot
    const edits = changes(initial(), state)
    return JSON.stringify({ edits, version, entries: entries.slice(-2), stats, seq })
  }
  return { snapshot, execute, clear, reset, note, markdown, serialize,
    get viewId() { return viewId },
    get html() { return html } }
}

export type AppSession = ReturnType<typeof createSession>
export type Middleware = (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void
export type MiddlewareOptions = SessionOptions & {
  redirects?: Record<string, string>
  contextKey?: string
  contextScope?: string
}

export type ModuleMiddlewareOptions<C> = MiddlewareOptions &
  (undefined extends C ? { context?: C } : { context: C })

/** Mount one module instance. Each request still restores its own page state. */
export function createModuleMiddleware<C, S>(mod: MduiModule<C, S>,
  ...[options]: undefined extends C ? [options?: ModuleMiddlewareOptions<C>] : [options: ModuleMiddlewareOptions<C>]
): Middleware {
  assertModule(mod)
  const { context, contextScope = mod.code + '@' + mod.version, ...middleware } = options ?? {}
  const app = mod.createApp(context as C)
  if (!app?.manifest || typeof app.initial !== 'function' || typeof app.describe !== 'function')
    throw Error('MDUI 模块 ' + mod.code + ' 的 createApp 必须同步返回 Application')
  return createMiddleware(app, { ...middleware, contextScope })
}

export function createMiddleware<S>(app: Application<S>, options: MiddlewareOptions = {}, local?: AppSession): Middleware {
  const { knownPath, menuMarkdown, routes } = app.manifest
  const basePath = normalizeBasePath(options.basePath)
  const mounted = (path: string) => path === basePath || path.startsWith(basePath + '/')
  for (const route of Object.keys(routes)) {
    if (mounted(route)) throw Error('页面路径与框架接口冲突 ' + route + '，请修改 basePath')
  }
  const codec = contextCodec(options.contextScope ?? JSON.stringify(routes), options.contextKey)
  let fallback: SessionOptions['html']
  const handle: Middleware = async (req, res, next) => {
    const pathname = req.url?.split('?')[0]
    if (req.method === 'GET' && pathname && options.redirects && Object.hasOwn(options.redirects, pathname)) {
      res.writeHead(302, { Location: options.redirects[pathname] })
      res.end()
      return
    }
    if (pathname === '/frame-view' && !knownPath(pathname)) res.setHeader('Content-Security-Policy', "frame-ancestors 'self'")
    if (!pathname || !mounted(pathname)) return next()
    const path = pathname.slice(basePath.length) || '/'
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
    if (!options.html && !fallback && ['/view', '/view-events', '/ui-action'].includes(path)) {
      try {
        const { createHtmlRenderer, createHuman } = await import('./ssr.js')
        fallback = createHtmlRenderer(createHuman({ components: app.manifest.components }))
      }
      catch (error) { return next(error) }
    }
    let data
    let native = false
    if (req.method === 'POST') {
      if (!['/action', '/ui-action', '/reset', '/clear', '/events', '/view-events'].includes(path))
        return json({ error: '未知接口' }, 404)
      const type = req.headers['content-type']?.split(';')[0]
      native = path === '/ui-action' && type === 'application/x-www-form-urlencoded'
      if (native && req.headers.origin !== 'http://' + req.headers.host) return json({ error: '需要同源表单' }, 403)
      if (type === 'multipart/form-data' && (path === '/action' || path === '/ui-action')) {
        try {
          const parsed = await multipart(req, path === '/ui-action' && req.headers.origin === 'http://' + req.headers.host)
          data = parsed.data
          native = parsed.native
        } catch (error) {
          return error instanceof TooLarge ? json({ error: '请求过长' }, 413) : json({ error: '文件表单格式错误' }, 400)
        }
      } else if (!native && type !== 'application/json') return json({ error: '请使用 application/json' }, 415)
      else try {
        let body = ''
        req.setEncoding('utf8')
        for await (const chunk of req) {
          body += chunk
          if (body.length > 1500000) return json({ error: '请求过长' }, 413)
        }
        data = native ? nativeSubmission(body) : JSON.parse(body)
      } catch { return json({ error: native ? '表单格式错误' : 'JSON 格式错误' }, 400) }
      if (!data || typeof data !== 'object' || Array.isArray(data)) return json({ error: '请求需要 JSON 对象' }, 400)
    }
    // Explicitly supplied sessions are for in-process test harnesses. HTTP deployments
    // reconstruct and discard the entire application instance with each request.
    const input = data?.view ?? req.headers['x-ai-view']
    let session: AppSession
    try {
      if (input !== undefined && typeof input !== 'string') throw Error()
      const saved = input === undefined || local ? undefined : JSON.parse(codec.decode(input))
      session = local ?? createSession(app, options, saved && { ...saved, state: rebuild(app.initial(), saved.edits) })
    } catch {
      return json({ error: '页面上下文无效，请重新打开页面' }, 409)
    }
    const { snapshot } = session
    let token: string | undefined = local?.viewId ?? input
    const view = () => token ??= codec.encode(session.serialize())
    const document = () => referenceMarkdown(snapshot.page, snapshot.markdown, view())
    function html() {
      const rendered = options.html && !local ? session.html
        : (options.html ?? fallback!)(snapshot.page, snapshot.version, basePath)
      return rendered.replace(/<form\b[^>]*>/g, form => form + '<input type="hidden" name="view" value="' + view() + '"/>')
    }
    const sendHtml = (status = 200, message = '', native = false) => {
      const body = native ? documentHtml(snapshot.page, html(), message, basePath) : html()
      res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'X-Page-Version': snapshot.version,
        'Content-Security-Policy': "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'self'",
        'X-Action-Message': encodeURIComponent(Array.from(message).slice(0, 512).join('').replace(/[\uD800-\uDFFF]/gu, '�')) })
      res.end(body)
    }
    if (path === '/events' || path === '/view-events') {
      const payload = path === '/view-events'
        ? { html: html(), path: snapshot.page.path, version: snapshot.version }
        : { ...labSnapshot(snapshot, routes), markdown: document() }
      if (req.method === 'POST') return json(payload)
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      res.end('data: ' + JSON.stringify(payload) + '\n\n')
      return
    }
    if (req.method === 'GET') {
      if (path === '/view') return sendHtml(200, '', true)
      if (path === '/view.css') {
        try {
          const css = await readFile(new URL('./style.css', import.meta.url))
          res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' })
          res.end(css)
        } catch (error) { next(error) }
        return
      }
      if (path === '/menu' || path === '/') {
        res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8', 'X-Page-Version': snapshot.version })
        res.end(snapshot.page.kind === 'menu' ? document() : menuMarkdown(snapshot.page, snapshot.version))
        return
      }
      if (path === '/page' || path === snapshot.page.path) {
        res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8', 'X-Page-Version': snapshot.version })
        res.end(document())
        return
      }
      if (knownPath(path)) {
        res.writeHead(409, { 'Content-Type': 'text/markdown; charset=utf-8', 'X-Page-Version': snapshot.version })
        res.end('当前位于 ' + snapshot.page.path + '，请先通过导航跳转。\n\n' + document())
        return
      }
    }
    if (req.method === 'POST') {
      if (path === '/reset' || path === '/clear') {
        if (path === '/reset') session.reset()
        else session.clear()
        token = local?.viewId
        return json({ version: snapshot.version, view: view() })
      }
      if (!Number.isSafeInteger(data.version)) return json({ error: '需要 version 整数' }, 400)
      if (path === '/action') {
        const stale = () => {
          res.writeHead(409, { 'Content-Type': 'text/markdown; charset=utf-8', 'X-Page-Version': snapshot.version })
          res.end('失败 · 页面已变化，请重新读取后操作\n\n' + document())
        }
        if (data.version !== snapshot.version || (data.view !== undefined && data.view !== view())) return stale()
        if (data.form !== undefined) return json({ error: '表单范围由提交操作决定，请勿传入 form' }, 400)
        if (data.action !== undefined) {
          if (data.command !== undefined || data.actions !== undefined || typeof data.action !== 'string')
            return json({ error: '请按 Markdown 引用提交业务动作' }, 400)
          if (data.view !== view()) return stale()
          const link = resolveDestination(snapshot.page, data.action, data.params)
          if (!link) return stale()
          if (link.kind === 'click') {
            if (data.fields !== undefined) return json({ error: 'click 不能附带表单字段' }, 400)
            data = { version: data.version, command: 'click(' + link.ref + ')', source: data.source }
          } else data.action = link.ref
        } else {
          if (data.params !== undefined || (typeof data.command === 'string' && /^\s*(click|fill)\(/.test(data.command)))
            return json({ error: '数字编号只在客户端有效，请先解析 Markdown 引用' }, 400)
          if (!input && data.version !== 1 && data.command !== 'read()') return stale()
        }
      }
      const form = data.fields !== undefined || data.action !== undefined
      if (form && (data.command !== undefined || data.actions !== undefined))
        return json({ error: '表单与指令不能混用' }, 400)
      const batch = data.actions !== undefined
      if (batch) {
        if (data.command !== undefined) return json({ error: '请仅提供 actions 或 command 之一' }, 400)
        try {
          validateActions(data.actions)
          if (path === '/action' && data.actions.some((step: unknown) => {
            const value = Array.isArray(step) ? step[0] : step
            return typeof value === 'number' || /^(?:\d+$|\[\d+\])/.test(String(value))
          })) throw Error('批量操作请使用业务名称')
        }
        catch (error) { return json({ error: (error as Error).message }, 400) }
      } else if (!form && (typeof data.command !== 'string' || data.command.length > 256)) {
        return json({ error: '需要 command 字符串或 actions 数组' }, 400)
      }
      const before = snapshot.page
      const base = { markdown: document(), version: snapshot.version }
      const source = ['人类', '控制台', '示例', 'AI 视图'].includes(data.source) ? data.source : 'API'
      const read = !form && !batch && data.command.trim() === 'read()'
      // A disconnected HTTP client must not commit an unfinished asynchronous form.
      const request = new AbortController()
      res.once('close', () => request.abort())
      if (res.destroyed) request.abort()
      const result = batch ? await executeBatch({
        snapshot, execute: session.execute, requireFormSubmission: path === '/action',
      }, data.version, data.actions, source, request.signal)
        : await session.execute(form ? { fields: data.fields === undefined ? {} : data.fields, action: data.action } : data.command,
          data.version, source, request.signal)
      const { status, message } = result
      if ('download' in result && result.download) {
        const file = result.download
        const type = /^[\w.+-]+\/[\w.+-]+$/.test(file.type) ? file.type : 'application/octet-stream'
        res.writeHead(200, { 'Content-Type': type, 'X-Page-Version': snapshot.version,
          'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(file.name).replaceAll("'", '%27'),
          'Content-Length': file.size })
        res.end(Buffer.from(await file.arrayBuffer()))
        return
      }
      token = local?.viewId
      if (path === '/action') {
        const completed = 'receipts' in result && Array.isArray(result.receipts) ? result.receipts.length : Number(status === 200)
        const frame = markdownUpdate(base, { markdown: document(), version: snapshot.version }, data.delta !== true || read || status !== 200 || snapshot.page.kind === 'confirm')
        res.writeHead(status, { 'Content-Type': 'text/markdown; charset=utf-8', 'X-Page-Version': snapshot.version,
          'X-Base-Version': base.version, 'X-Page-Mode': frame.mode, 'X-Actions-Completed': completed })
        res.end((status === 200 ? '成功' : '失败') + ' · ' + escapeData(message) + '\n\n' + frame.markdown)
      } else {
        if (status === 200 && !batch && !form && data.command.startsWith('fill(') && snapshot.version === data.version + 1)
          res.setHeader('X-Continuing-Refs', continuingRefs(before, snapshot.page).join(','))
        sendHtml(status, message, native)
      }
      return
    }
    json({ error: '未知接口' }, 404)
  }
  return (req, res, next) => Promise.resolve(handle(req, res, next)).catch(next)
}
