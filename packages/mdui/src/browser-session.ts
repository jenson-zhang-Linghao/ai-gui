import { prepareAction } from '@linghao-ai/markdown-browser'
import { defaultBasePath, normalizeBasePath, encodeRequest, readAttachment, parseReferences, type PageRequest } from './protocol.js'
import type { LabSnapshot, PageView } from './presentation.js'

export type ClientOptions = { basePath?: string; fetch?: typeof fetch }
export type ClientInput = ClientOptions | typeof fetch
export function clientOptions(input: ClientInput = {}) {
  const options = typeof input === 'function' ? { fetch: input } : input
  return { basePath: normalizeBasePath(options.basePath), fetch: options.fetch ?? globalThis.fetch }
}

// sessionStorage is scoped to this tab and its same-origin iframe. Other tabs can branch independently.
function viewKey(basePath: string) {
  return basePath === defaultBasePath ? 'mdui.view.v1' : 'mdui.view.v1:' + basePath
}
const legacyKey = 'ai-gui.view.v1'
export function currentView(basePath?: string) {
  if (typeof window === 'undefined') return
  const key = viewKey(normalizeBasePath(basePath))
  const storage = window.sessionStorage
  const view = storage.getItem(key)
  if (key !== viewKey(defaultBasePath)) return view ?? undefined
  const legacy = storage.getItem(legacyKey)
  if (legacy === null) return view ?? undefined
  // Migrate once per tab. A later reset must never restore the previous session.
  if (view === null) storage.setItem(key, legacy)
  storage.removeItem(legacyKey)
  return view ?? legacy
}
export function acceptView(value: string, expected: string | undefined, basePath?: string) {
  if (typeof window === 'undefined' || !value || expected === value) return
  if (currentView(basePath) !== expected) throw Error('页面已变化，请重新读取后操作')
  const key = viewKey(normalizeBasePath(basePath))
  window.sessionStorage.setItem(key, value)
  window.dispatchEvent(new Event(key))
}

export function observeView<K extends 'events' | 'view-events'>(path: K,
  receive: (data: K extends 'events' ? LabSnapshot : PageView) => void, offline: () => void, input?: ClientInput) {
  const { fetch: request, basePath } = clientOptions(input)
  const key = viewKey(basePath)
  let pending: AbortController | undefined
  let retry: number | undefined
  async function update() {
    pending?.abort()
    window.clearTimeout(retry)
    const { signal } = pending = new AbortController()
    const view = currentView(basePath)
    try {
      const response = await request(basePath + '/' + path, { method: 'POST', signal,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ view }) })
      if (signal.aborted || currentView(basePath) !== view) return
      if (response.status === 409 && view) {
        window.sessionStorage.removeItem(key)
        window.dispatchEvent(new Event(key))
        return
      }
      if (!response.ok) throw Error()
      const data = await response.json()
      if (signal.aborted || currentView(basePath) !== view) return
      if (!view && path === 'events') {
        const first = parseReferences(data.markdown).view
        if (first) window.sessionStorage.setItem(key, first)
      }
      receive(data)
    } catch {
      if (signal.aborted) return
      offline()
      retry = window.setTimeout(update, 2000)
    }
  }
  const synced = (event: StorageEvent) => { if (event.key === key) void update() }
  window.addEventListener(key, update)
  window.addEventListener('storage', synced)
  void update()
  return () => {
    pending?.abort()
    window.clearTimeout(retry)
    window.removeEventListener(key, update)
    window.removeEventListener('storage', synced)
  }
}

type Reply = { version: number; message: string; continuing: number[] }
type MarkdownReply = Reply & { markdown: string; html?: never }
type DownloadReply = Reply & { download: File; html?: never; markdown?: never }
type HtmlReply = Reply & { html: string; markdown?: never }
type ResponseData = MarkdownReply | HtmlReply | DownloadReply | (Reply & { html?: never; markdown?: never })

export function post(path: 'action', data?: object, input?: ClientInput): Promise<MarkdownReply | DownloadReply>
export function post(path: 'ui-action', data?: object, input?: ClientInput): Promise<HtmlReply | DownloadReply>
export function post(path: string, data?: object, input?: ClientInput): Promise<ResponseData>
export async function post(path: string, data = {}, input?: ClientInput): Promise<ResponseData> {
  const { fetch: request, basePath } = clientOptions(input)
  const accept = path === 'action' ? 'text/markdown' : path === 'ui-action' ? 'text/html' : 'application/json'
  const before = currentView(basePath)
  if ('view' in data && before && data.view !== before) throw Error('页面已变化，请重新读取后操作')
  const bodyData = encodeRequest({ view: before, ...data })
  const response = await request(basePath + '/' + path, {
    method: 'POST', redirect: 'error',
    headers: { ...(typeof bodyData === 'string' && { 'Content-Type': 'application/json' }), Accept: accept },
    body: bodyData,
  })
  const type = response.headers.get('content-type')?.split(';')[0].trim()
  if (!response.ok && type === 'application/json') {
    const result = await response.json()
    throw Error(result.error || result.message || '提交失败')
  }
  const file = await readAttachment(response)
  if (file) {
    const version = Number(response.headers.get('X-Page-Version'))
    if (!('version' in data) || data.version !== version || before !== currentView(basePath)) throw Error('页面已变化，请重新下载')
    const anchor = document.createElement('a')
    anchor.href = URL.createObjectURL(file)
    anchor.download = file.name
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(anchor.href), 30000)
    return { version, message: '已下载 ' + file.name, download: file, continuing: [] }
  }
  if (type !== accept) throw Error('响应格式错误，预期 ' + accept)
  if (type === 'application/json') {
    const result = await response.json()
    if (result.view) acceptView(result.view, before, basePath)
    return { version: Number(result.version), message: '', continuing: [] as number[] }
  }
  const version = Number(response.headers.get('X-Page-Version'))
  const body = await response.text()
  if (type === 'text/markdown') {
    const message = body.split('\n', 1)[0].replace(/^(成功|失败) · /, '')
    if (!response.ok) throw Error(message || '提交失败')
    const next = parseReferences(body.slice(body.indexOf('\n\n') + 2)).view
    if (next) acceptView(next, before, basePath)
    return { version, message, markdown: body, continuing: [] as number[] }
  }
  const message = decodeURIComponent(response.headers.get('X-Action-Message') ?? '')
  if (!response.ok) throw Error(message || '提交失败')
  const view = /name="view" value="([\w-]+)"/.exec(body)?.[1]
  if (view) acceptView(view, before, basePath)
  const continuing = (response.headers.get('X-Continuing-Refs') ?? '').split(',').map(Number).filter(Boolean)
  return { version, message, html: body, continuing }
}

export function createPageActions(input?: ClientInput) {
  const options = clientOptions(input)
  let pending = Promise.resolve()
  let lastEdit: { base: number; version: number; refs: number[] } | undefined
  function send(command: PageRequest, { version, markdown }: { version: number; markdown?: string }, source: string) {
    const result = pending.then(async () => {
      if (typeof command === 'string' && command.trim().startsWith('submit(')) {
        const json = /^submit\((.*)\)$/.exec(command.trim())?.[1]
        if (!json) throw Error('请输入 submit(JSON 对象)')
        const request = JSON.parse(json)
        if (!request?.fields) throw Error('需要 fields 对象')
        command = { fields: request.fields, action: request.action }
      }
      const prior = lastEdit
      lastEdit = undefined
      const queued = typeof command === 'string' && prior && source === '人类' && version >= prior.base && version < prior.version
      if (queued && typeof command === 'string' && !prior.refs.includes(Number(/^(?:fill|click)\((\d+)/.exec(command)?.[1])))
        throw Error('控件已变化，请核对当前页面后重新操作')
      let payload: object = typeof command === 'string' ? { command } : command
      if (source !== '人类' && markdown) {
        const raw = markdown.replace(/^(?:成功|失败) · [^\n]*\n\n/, '')
        payload = prepareAction(raw, version, command)
      }
      const reply = await post(source === '人类' ? 'ui-action' : 'action', { ...payload, version: queued ? prior.version : version, source }, options)
      if (source === '人类' && typeof command === 'string' && command.startsWith('fill(')) {
        const refs = queued ? reply.continuing.filter(ref => prior.refs.includes(ref)) : reply.continuing
        lastEdit = { base: queued ? prior.base : version, version: reply.version, refs }
      }
      return reply
    })
    pending = result.then(() => {}, () => {})
    return result
  }
  return { send, idle: () => pending }
}
