import { checkOrigin, commands, events, id, json, valid, type BridgeCommands, type BridgeData,
  type BridgeEvents, type BridgeMessage, type BridgePage, type BridgeResult, type BridgeValue,
  type Kind, type Payloads } from './bridge-protocol.js'

export type { BridgeCommands, BridgeData, BridgeEvents, BridgeMessage, BridgePage, BridgeResult, BridgeValue }
export type BridgeOptions = { origin: string; appCode: string }
export type HostBridgeOptions = BridgeOptions & { iframe: HTMLIFrameElement; timeoutMs?: number }
type Lifecycle = Pick<Payloads, 'ready' | 'destroy'>
type Handler<T> = (payload: T) => BridgeValue | void | Promise<BridgeValue | void>

function transport(target: Window, options: BridgeOptions, receive: (message: BridgeMessage) => void) {
  const origin = checkOrigin(options.origin)
  const { appCode } = options
  if (typeof appCode !== 'string' || !/^[a-zA-Z0-9][\w-]*$/.test(appCode)) throw Error('无效的 Bridge appCode')
  const local = window
  const listen = (event: MessageEvent) => {
    if (event.source !== target || event.origin !== origin || !valid(event.data, appCode)) return
    receive(event.data)
  }
  local.addEventListener('message', listen)
  return {
    send<K extends Kind>(kind: K, payload: Payloads[K], sessionId: string, requestId = id()) {
      const message = {
        protocol: 'mdui-bridge', version: '1', appCode, requestId, sessionId, type: `mdui:${kind}`, payload,
      }
      if (!valid(message, appCode)) throw Error('无效的 Bridge 消息 ' + kind)
      target.postMessage(message, origin)
    },
    close: () => local.removeEventListener('message', listen),
  }
}

// Bound replay history per document. In-flight commands are tracked separately.
function remember<T>(map: Map<string, T>, key: string, value: T) {
  map.set(key, value)
  if (map.size > 128) map.delete(map.keys().next().value!)
}

export function createHostBridge(options: HostBridgeOptions) {
  const target = options.iframe.contentWindow
  if (!target || target === window) throw Error('请先把 iframe 挂载到页面')
  const timeout = options.timeoutMs ?? 5000
  if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 2147483647) throw Error('无效的 timeoutMs')
  const listeners = new Map<string, Set<(payload: unknown) => void>>()
  const seen = new Map<string, true>()
  const pending = new Map<string, (result: BridgeResult) => void>()
  let session = '', challenge = '', announced = '', closed = false
  let handshake: Promise<void> | undefined

  function notify(kind: string, payload: unknown) {
    for (const fn of listeners.get(kind) ?? []) fn(payload)
  }
  function rejectAll(error: string) {
    for (const settle of pending.values()) settle({ ok: false, error })
  }
  function close(remote: boolean) {
    if (closed) return
    closed = true
    wire.close()
    rejectAll('Bridge 已销毁')
    if (!remote && session) wire.send('destroy', {}, session)
    notify('destroy', {})
    listeners.clear()
  }
  function probe(instance = '') {
    announced = instance
    challenge = id()
    wire.send('hello', {}, '', challenge)
  }
  const wire = transport(target, options, message => {
    const { requestId, sessionId: next, payload } = message
    if (message.type === 'mdui:ready') {
      // An unsolicited announcement only prompts a challenge. Only the live
      // document can answer it, even when a reload reuses the WindowProxy.
      if (requestId === next) {
        if (session !== next) probe(next)
        return
      }
      if (requestId !== challenge || (announced && announced !== next)) return
      challenge = ''
      if (next === session) return
      if (session) rejectAll('iframe 已重新加载')
      session = next
      seen.clear()
      pending.get('ready')?.({ ok: true, value: null })
      notify('ready', {})
      return
    }
    if (!session || session !== next) return
    if (message.type === 'mdui:result') return pending.get(requestId)?.(message.payload)
    if (message.type === 'mdui:destroy') return close(true)
    const kind = message.type.slice(5)
    if (!Object.hasOwn(events, kind) || seen.has(requestId)) return
    remember(seen, requestId, true)
    notify(kind, payload)
  })

  function wait(key: string, kind: string, send: () => void) {
    return new Promise<BridgeValue>((resolve, reject) => {
      const timer = setTimeout(() => settle({ ok: false, error: 'Bridge 超时 ' + kind }), timeout)
      function settle(result: BridgeResult) {
        clearTimeout(timer)
        pending.delete(key)
        if (result.ok) resolve(result.value)
        else reject(Error(result.error))
      }
      pending.set(key, settle)
      try { send() } catch (error) {
        clearTimeout(timer)
        pending.delete(key)
        reject(error)
      }
    })
  }
  function ready(): Promise<void> {
    if (closed) return Promise.reject(Error('Bridge 已销毁'))
    if (session) return Promise.resolve()
    return handshake ??= wait('ready', 'ready', probe).then(() => {}).finally(() => { handshake = undefined })
  }
  async function request<K extends keyof BridgeCommands>(kind: K, payload: Payloads[K]) {
    if (!session) await ready()
    if (closed) throw Error('Bridge 已销毁')
    const key = id()
    return wait(key, kind, () => wire.send(kind, payload, session, key))
  }

  return {
    ready,
    on<K extends keyof (BridgeEvents & Lifecycle)>(kind: K, handler: (event: (BridgeEvents & Lifecycle)[K]) => void) {
      if (closed) throw Error('Bridge 已销毁')
      let group = listeners.get(kind)
      if (!group) listeners.set(kind, group = new Set())
      const listener = (payload: unknown) => handler(payload as (BridgeEvents & Lifecycle)[K])
      group.add(listener)
      return () => { group.delete(listener) }
    },
    init: (context: BridgeData = {}) => request('init', context),
    open: (path: string) => request('open', { path }),
    back: () => request('back', {}),
    refresh: () => request('refresh', {}),
    sync: (page: BridgePage) => request('sync', page),
    highlight: (ref: number | null = null) => request('highlight', { ref }),
    focus: (ref: number) => request('focus', { ref }),
    destroy: () => close(false),
  }
}

export function createAppBridge(options: BridgeOptions) {
  if (window.parent === window) throw Error('应用 Bridge 需要在 iframe 中运行')
  const session = id()
  const handlers = new Map<string, Handler<unknown>>()
  const running = new Set<string>()
  const replies = new Map<string, BridgeResult>()
  let started = false, closed = false

  function close(remote: boolean) {
    if (closed) return
    closed = true
    wire.close()
    if (started && !remote) wire.send('destroy', {}, session)
    const cleanup = handlers.get('destroy')
    handlers.clear()
    running.clear()
    replies.clear()
    cleanup?.({})
  }
  async function execute(kind: string, payload: unknown, key: string) {
    const cached = replies.get(key)
    if (cached) return wire.send('result', cached, session, key)
    if (running.has(key)) return
    running.add(key)
    let result: BridgeResult
    try {
      const handler = handlers.get(kind)
      if (!handler) throw Error('应用未注册 Bridge 指令 ' + kind)
      const value = (await handler(payload)) ?? null
      if (!json({ ok: true, value })) throw Error('无效的 Bridge 返回值')
      // Freeze the response in time for duplicate deliveries.
      result = { ok: true, value: structuredClone(value) }
    } catch (error) {
      result = { ok: false, error: error instanceof Error && error.message.trim()
        ? error.message.trim().slice(0, 1024) : '应用操作失败' }
    } finally {
      running.delete(key)
    }
    if (closed) return
    remember(replies, key, result)
    wire.send('result', result, session, key)
  }
  const wire = transport(window.parent, options, message => {
    if (!started) return
    if (message.type === 'mdui:hello') return wire.send('ready', {}, session, message.requestId)
    if (message.sessionId !== session) return
    if (message.type === 'mdui:destroy') return close(true)
    const kind = message.type.slice(5)
    if (Object.hasOwn(commands, kind)) void execute(kind, message.payload, message.requestId)
  })
  return {
    on<K extends keyof BridgeCommands | 'destroy'>(kind: K, handler: Handler<Payloads[K]>) {
      if (closed || handlers.has(kind)) throw Error('Bridge 已销毁或指令已注册 ' + kind)
      const run = (payload: unknown) => handler(payload as Payloads[K])
      handlers.set(kind, run)
      return () => { if (handlers.get(kind) === run) handlers.delete(kind) }
    },
    ready() {
      if (closed) throw Error('Bridge 已销毁')
      started = true
      wire.send('ready', {}, session, session)
    },
    emit<K extends keyof BridgeEvents>(kind: K, payload: Payloads[K]) {
      if (!started || closed) throw Error('应用 Bridge 未就绪或已销毁')
      wire.send(kind, payload, session)
    },
    destroy: () => close(false),
  }
}

export type HostBridge = ReturnType<typeof createHostBridge>
export type AppBridge = ReturnType<typeof createAppBridge>
export { connectMarkdownBrowser, type MarkdownBridgeOptions } from './markdown-bridge.js'
